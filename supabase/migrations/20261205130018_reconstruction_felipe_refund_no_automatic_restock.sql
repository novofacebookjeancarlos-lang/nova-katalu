-- FELIPE / EVA REVIEW ONLY: never rewrite the historical 20261204200011 migration.
-- Install only in PG17 after canonical inventory and MP inbox candidates.
-- Any refund is financial fact only; stock returns require explicit accepted
-- and inspected storefront_return_items with the unique return stock writer.
-- Test before/after under paid, shipped, unshipped, disputed and repeated refund.
-- PROPOSTA DO AGENTE FELIPE (NÃO APLICADA). Validar com coordenador.
-- Origem: definição de public.record_storefront_payment inspecionada em 04/12/2026.
-- Alterações: processar pagamento com vendas fechadas; agregar variante; separar reembolso financeiro e retorno físico.
-- Isto não habilita novas vendas: start_storefront_checkout_* conserva suas travas.
-- Não elimina validação de tenant/valor, locks, nem idempotência da função original.
-- A função deve permanecer inacessível diretamente a anon/authenticated.
-- Revisar ambiente/sandbox, conexão OAuth revogada e DLQ antes de aprovação.
-- TESTE: criar pedido/tentativa em ambiente isolado; desabilitar runtime;
-- registrar evento 'paid' e verificar baixa e estado; repetir evento; estornar.
-- TESTE: criar novo pedido com runtime desligado: deve continuar bloqueado.
-- TESTE: erro de valor, loja ou pagamento: falha e nenhuma baixa.
-- Avaliar versão do banco antes de aplicar; comparar com pg_get_functiondef.

CREATE OR REPLACE FUNCTION public.record_storefront_payment(shop uuid, order_ref uuid, payment_key text, amount integer, outcome text, event_key text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  selected public.orders%rowtype;
  item record;
  variant_row public.variants%rowtype;
  other_holds bigint;
  fulfillable boolean := true;
  stock_after integer;
  stock_result text;
  normalized_lines jsonb;
begin
  if payment_key is null or length(payment_key) not between 1 and 130
     or event_key is null or length(event_key) not between 8 and 150
     or outcome is null or outcome not in ('pending','paid','failed','refunded','disputed')
     or amount is null or amount<=0 then raise exception 'Pagamento inválido'; end if;
  select * into selected from public.orders
    where id=order_ref and store_id=shop and channel='online' for update;
  if not found or selected.total_cents<>amount then
     raise exception 'Valor ou referência de pagamento divergente'; end if;
  if selected.payment_status in ('paid','partially_refunded','refunded','disputed')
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

  -- Normalize historical order lines into one central stock-authority contract.
  select coalesce(jsonb_agg(jsonb_build_object('variant_id',line.variant,
      'quantity',line.quantity)), '[]'::jsonb) into normalized_lines
  from jsonb_to_recordset(selected.items)
     as line(variant uuid,quantity integer);
  if jsonb_array_length(normalized_lines)=0 then
    raise exception 'Pedido histórico sem variantes'; end if;

  if outcome='pending' then return selected.payment_status; end if;

  if outcome='failed' then
    if selected.payment_status in ('paid','refunded','disputed') then return selected.payment_status; end if;
    update public.orders set payment_status='failed',status='canceled'
      where id=order_ref;
    perform public.commerce_apply_stock_operation(shop,'online',
      'mp:release-failed:'||order_ref::text,'release',normalized_lines,order_ref);
    return 'failed';
  end if;

  if outcome='disputed' then
    if selected.payment_status='refunded' then return 'refunded';end if;
    update public.orders set payment_status='disputed',
      fulfillment_status=case when fulfillment_status in ('shipped','delivered') then fulfillment_status else 'blocked' end
    where id=order_ref;
    perform public.commerce_apply_stock_operation(shop,'online',
      'mp:release-dispute:'||order_ref::text,'release',normalized_lines,order_ref);
    return 'disputed';
  end if;

  if outcome='refunded' then
    if selected.payment_status='refunded' then return 'refunded'; end if;
    -- A verified financial refund does NOT prove physical custody of ANY unit.
    -- No receive/restock and no clearing stock_debited_at, even if a merchant
    -- forgot to mark an order shipped. A separate inspected return is required.
    update public.orders set payment_status='refunded',status='canceled',
      fulfillment_status=CASE WHEN fulfillment_status in ('shipped','delivered')
        THEN fulfillment_status ELSE 'blocked' END
      where id=order_ref AND store_id=shop;
    -- Releasing an unresolved reservation is separate from returning stock.
    perform public.commerce_apply_stock_operation(shop,'online',
      'mp:release-refund:'||order_ref::text,'release',normalized_lines,order_ref);
    return 'refunded';
  end if;

  -- The one transactional stock authority aggregates variants and takes stable
  -- locks. Insufficient inventory NEVER erases verified money: dispatch blocked.
  if selected.payment_status in ('refunded','disputed') then return selected.payment_status; end if;
  if selected.stock_debited_at is not null then return 'paid'; end if;
  stock_result:=public.commerce_apply_stock_operation(shop,'online',
    'mp:checkout-sale:'||order_ref::text,'sale',normalized_lines,order_ref);
  if stock_result='insufficient' then
    update public.orders set payment_status='paid',fulfillment_status='blocked',
      paid_at=coalesce(paid_at,clock_timestamp())
    where id=order_ref AND store_id=shop;
    perform public.commerce_apply_stock_operation(shop,'online',
      'mp:release-no-stock:'||order_ref::text,'release',normalized_lines,order_ref);
    return 'paid_needs_review';
  end if;
  if stock_result not in ('applied') then
    raise exception 'Movimentação de estoque não confirmada';
  end if;
  update public.orders set status='paid',payment_status='paid',
    paid_at=coalesce(paid_at,now()),stock_debited_at=now(),
    fulfillment_status='ready' where id=order_ref;
  return 'paid';
end $function$
;
