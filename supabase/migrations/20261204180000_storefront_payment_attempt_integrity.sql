-- SEG-04, PAG-02 and PAG-03: retryable attempts and chargeback fulfillment protection.
set local lock_timeout = '5s';

alter table public.orders drop constraint orders_payment_status_check;
alter table public.orders add constraint orders_payment_status_check
 check(payment_status in ('pending','paid','failed','refunded','disputed'));

alter table public.storefront_payment_events drop constraint storefront_payment_events_outcome_check;
alter table public.storefront_payment_events add constraint storefront_payment_events_outcome_check
 check(outcome in ('pending','paid','failed','refunded','disputed'));

create unique index orders_settled_payment_reference_key on public.orders(payment_reference)
 where channel='online' and payment_status in ('paid','refunded','disputed') and payment_reference is not null;

-- L7: confirmação financeira transacional, serviço com comprovante consultado no MP.
-- Nunca concede pedido pago por status ou total vindo do navegador.
create or replace function public.record_storefront_payment(
  shop uuid, order_ref uuid, payment_key text, amount integer,
  outcome text, event_key text
) returns text language plpgsql security definer set search_path=''
as $function$
declare
  selected public.orders%rowtype;
  item record;
  variant_row public.variants%rowtype;
  other_holds bigint;
  fulfillable boolean := true;
  stock_after integer;
begin
  if not exists(select 1 from public.storefront_checkout_runtime
     where singleton=true and enabled) then raise exception 'Checkout virtual não homologado'; end if;
  if payment_key is null or length(payment_key) not between 1 and 130
     or event_key is null or length(event_key) not between 8 and 150
     or outcome is null or outcome not in ('pending','paid','failed','refunded','disputed')
     or amount is null or amount<=0 then raise exception 'Pagamento inválido'; end if;
  select * into selected from public.orders
    where id=order_ref and store_id=shop and channel='online' for update;
  if not found or selected.total_cents<>amount then
     raise exception 'Valor ou referência de pagamento divergente'; end if;
  if selected.payment_status in ('paid','refunded','disputed')
     and selected.payment_reference is distinct from payment_key then
    if outcome in ('pending','failed') then return selected.payment_status;end if;
    raise exception 'Pagamento diferente de uma tentativa já vinculada';
  end if;

  insert into public.storefront_payment_events(event_id,store_id,order_id,payment_id,outcome)
    values(event_key,shop,order_ref,payment_key,outcome) on conflict do nothing;
  if not found then return selected.payment_status; end if;

  -- Only a financial outcome binds the order. Pending and failed attempts can
  -- be followed by a different approved payment in the same checkout.
  if outcome in ('paid','refunded','disputed') and selected.payment_reference is distinct from payment_key then
    update public.orders set payment_reference=payment_key where id=order_ref;
  end if;

  if outcome='pending' then return selected.payment_status; end if;

  if outcome='failed' then
    if selected.payment_status in ('paid','refunded','disputed') then return selected.payment_status; end if;
    update public.orders set payment_status='failed',status='canceled'
      where id=order_ref;
    update public.storefront_stock_reservations set released_at=now()
      where store_id=shop and order_id=order_ref and released_at is null
        and consumed_at is null;
    return 'failed';
  end if;

  if outcome='disputed' then
    if selected.payment_status='refunded' then return 'refunded';end if;
    update public.orders set payment_status='disputed',
      fulfillment_status=case when fulfillment_status in ('shipped','delivered') then fulfillment_status else 'blocked' end
    where id=order_ref;
    update public.storefront_stock_reservations set released_at=now()
      where store_id=shop and order_id=order_ref and released_at is null and consumed_at is null;
    return 'disputed';
  end if;

  if outcome='refunded' then
    if selected.payment_status='refunded' then return 'refunded'; end if;
    if selected.stock_debited_at is not null then
      for item in select * from jsonb_to_recordset(selected.items)
         as line(variant uuid,quantity integer) order by variant
      loop
        update public.variants set stock=stock+item.quantity
          where store_id=shop and id=item.variant
            and stock::bigint+item.quantity<=2147483647
        returning stock into stock_after;
        if not found then raise exception 'Reposição de estoque indisponível'; end if;
        insert into public.stock_adjustments(store_id,variant_id,delta,balance,reason)
        values(shop,item.variant,item.quantity,stock_after,'Estorno online '||order_ref::text);
      end loop;
    end if;
    update public.orders set payment_status='refunded',status='canceled',
      fulfillment_status='pending',stock_debited_at=null where id=order_ref;
    update public.storefront_stock_reservations set released_at=now()
      where store_id=shop and order_id=order_ref and consumed_at is null
        and released_at is null;
    return 'refunded';
  end if;

  -- outcome='paid': pagamento confirmado. Nenhum evento fora de ordem reverte
  -- estado; reserva é verificada sob lock de cada variante.
  if selected.payment_status in ('refunded','disputed') then return selected.payment_status; end if;
  if selected.stock_debited_at is not null then return 'paid'; end if;

  for item in select * from jsonb_to_recordset(selected.items)
     as line(variant uuid,quantity integer) order by variant
  loop
    select * into variant_row from public.variants
      where store_id=shop and id=item.variant for update;
    if not found or variant_row.stock<item.quantity then
      fulfillable := false;
    else
      select coalesce(sum(r.quantity),0) into other_holds
        from public.storefront_stock_reservations r
        where r.store_id=shop and r.variant_id=item.variant
          and r.order_id<>order_ref and r.held_until>now()
          and r.consumed_at is null and r.released_at is null;
      if variant_row.stock - other_holds < item.quantity then
        fulfillable := false;
      end if;
    end if;
  end loop;

  if not fulfillable then
    -- Dinheiro recebido, mas estoque não disponível: NÃO fingir que
    -- fulfillment aconteceu. O Control precisa resolver/estornar.
    update public.orders set payment_status='paid',fulfillment_status='blocked',
      paid_at=coalesce(paid_at,now()) where id=order_ref;
    update public.storefront_stock_reservations set released_at=now()
      where store_id=shop and order_id=order_ref
        and consumed_at is null and released_at is null;
    return 'paid_needs_review';
  end if;

  for item in select * from jsonb_to_recordset(selected.items)
      as line(variant uuid,quantity integer) order by variant
  loop
    update public.variants set stock=stock-item.quantity
      where store_id=shop and id=item.variant and stock>=item.quantity
    returning stock into stock_after;
    if not found then raise exception 'Saldo mudou durante a confirmação'; end if;
    insert into public.stock_adjustments(store_id,variant_id,delta,balance,reason)
    values(shop,item.variant,-item.quantity,stock_after,
      'Compra online '||order_ref::text);
  end loop;
  update public.orders set status='paid',payment_status='paid',
    paid_at=coalesce(paid_at,now()),stock_debited_at=now(),
    fulfillment_status='ready' where id=order_ref;
  update public.storefront_stock_reservations set consumed_at=now()
    where store_id=shop and order_id=order_ref and consumed_at is null;
  return 'paid';
end $function$;
revoke all on function public.record_storefront_payment(uuid,uuid,text,integer,text,text)
 from public;
grant execute on function public.record_storefront_payment(uuid,uuid,text,integer,text,text)
 to service_role;
