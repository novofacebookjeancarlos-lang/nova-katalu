-- NULL preserves the current checkout policy for existing stores.
alter table public.stores add column checkout_delivery_mode text
  check (checkout_delivery_mode in ('payment_only','payment_and_shipping'));

alter table public.storefront_shipping_quotes drop constraint storefront_shipping_quotes_kind_check;
alter table public.storefront_shipping_quotes add constraint storefront_shipping_quotes_kind_check
  check (kind in ('melhorenvio','pickup') or (kind='manual_delivery' and shipping_cents=0));

create function public.save_checkout_delivery_mode(shop uuid, mode text, expected_mode text)
returns text language plpgsql security definer set search_path='' as $$
declare target public.stores%rowtype;
begin
  if mode is null or mode not in ('payment_only','payment_and_shipping')
    then raise exception 'Modo de checkout inválido'; end if;
  if not coalesce(public.owns_store(shop),false) or not exists (
    select 1 from auth.sessions s
    where s.id::text = ((select auth.jwt())->>'session_id') and s.user_id=(select auth.uid())
  ) then raise exception 'Loja indisponível' using errcode='42501'; end if;

  select * into target from public.stores where id=shop for update;
  if not found or target.owner_id is distinct from (select auth.uid())
    or target.suspended_at is not null or target.sales_mode<>'storefront'
    then raise exception 'Loja indisponível' using errcode='42501'; end if;
  if target.checkout_delivery_mode is distinct from expected_mode
    then raise exception 'STORE_CONCURRENT_EDIT'; end if;
  update public.stores set checkout_delivery_mode=mode where id=shop;
  return mode;
end $$;
revoke all on function public.save_checkout_delivery_mode(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.save_checkout_delivery_mode(uuid,text,text) to authenticated;

-- Preserve the existing order creation path, including immutable basket and coupon checks.
create or replace function public.start_storefront_checkout_delivery(
  shop uuid, request_key uuid, customer_name text, customer_email text,
  customer_phone text, basket jsonb, selected_quote uuid, delivery_address jsonb
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare
  selected public.storefront_shipping_quotes%rowtype;
  order_id uuid;
  saved public.orders%rowtype;
begin
  if customer_phone is null or customer_phone !~ '^[0-9]{10,13}$' then
    raise exception 'Telefone do comprador inválido';
  end if;
  select * into selected from public.storefront_shipping_quotes q
    where q.id=selected_quote and q.store_id=shop and q.request_key=$2
      and q.expires_at>now() for share;
  if not found then raise exception 'Cotação indisponível'; end if;

  if selected.kind in ('melhorenvio','manual_delivery') then
    if jsonb_typeof(delivery_address)<>'object'
      or coalesce(delivery_address->>'postalCode','') !~ '^[0-9]{8}$'
      or (selected.kind='melhorenvio' and delivery_address->>'postalCode' is distinct from selected.destination_cep)
      or (selected.kind='manual_delivery' and (selected.shipping_cents<>0 or not exists (
        select 1 from public.stores s where s.id=shop and s.checkout_delivery_mode='payment_only'
      )))
      or coalesce(length(btrim(delivery_address->>'street')),0) not between 3 and 160
      or coalesce(length(btrim(delivery_address->>'number')),0) not between 1 and 20
      or coalesce(length(btrim(delivery_address->>'district')),0) not between 2 and 100
      or coalesce(length(btrim(delivery_address->>'city')),0) not between 2 and 100
      or coalesce(delivery_address->>'state','') !~ '^[A-Z]{2}$'
    then raise exception 'Endereço de entrega incompleto'; end if;
  elsif selected.kind='pickup' then
    if jsonb_typeof(delivery_address)<>'object' or delivery_address<>'{}'::jsonb
      then raise exception 'A retirada não deve conter endereço de entrega'; end if;
  else
    raise exception 'Modalidade de entrega indisponível';
  end if;
  order_id := public.start_storefront_checkout(
    shop,request_key,customer_name,customer_email,basket,selected_quote
  );
  select * into saved from public.orders where id=order_id and store_id=shop for update;
  if saved.buyer_phone is not null and (
      saved.buyer_phone<>customer_phone
      or saved.shipping_address is distinct from delivery_address
    ) then raise exception 'Dados divergentes de uma solicitação anterior'; end if;
  update public.orders
    set buyer_phone=customer_phone,shipping_address=delivery_address
    where id=order_id and store_id=shop and buyer_phone is null;
  return order_id;
end $function$;
