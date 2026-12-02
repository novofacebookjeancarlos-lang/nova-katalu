-- L7: dados mínimos de contato/entrega em pedidos físicos.
-- Sem armazenar dados pessoais no evento de pagamento ou na cotação pública.
alter table public.orders
  add column buyer_phone text,
  add column shipping_address jsonb;

create function public.start_storefront_checkout_delivery(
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

  if selected.kind='melhorenvio' then
    if jsonb_typeof(delivery_address)<>'object'
      or delivery_address->>'postalCode' is distinct from selected.destination_cep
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
revoke all on function public.start_storefront_checkout_delivery(
  uuid,uuid,text,text,text,jsonb,uuid,jsonb) from public;
grant execute on function public.start_storefront_checkout_delivery(
  uuid,uuid,text,text,text,jsonb,uuid,jsonb) to service_role;
