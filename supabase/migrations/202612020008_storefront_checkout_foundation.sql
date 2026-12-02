-- L7: base transacional para checkout da Loja Virtual, DESABILITADO por padrão.
-- PED-01..07, PAG-01..06, SEG-04..06. Não interage com a cobrança SaaS Asaas.
create table public.storefront_checkout_runtime (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  environment text not null default 'sandbox' check(environment in ('sandbox','production'))
);
insert into public.storefront_checkout_runtime(singleton,enabled,environment)
values(true,false,'sandbox');
alter table public.storefront_checkout_runtime enable row level security;
revoke all on public.storefront_checkout_runtime from anon,authenticated;
grant all on public.storefront_checkout_runtime to service_role;

create table public.storefront_shipping_products (
  store_id uuid not null,
  product_id uuid not null,
  width_cm numeric(7,2) not null check(width_cm between 1 and 1000),
  height_cm numeric(7,2) not null check(height_cm between 1 and 1000),
  length_cm numeric(7,2) not null check(length_cm between 1 and 1000),
  weight_kg numeric(9,3) not null check(weight_kg between 0.001 and 1000),
  primary key(store_id,product_id),
  foreign key (store_id,product_id) references public.products(store_id,id) on delete cascade
);
alter table public.storefront_shipping_products enable row level security;
create policy shipping_product_owner on public.storefront_shipping_products
 for all to authenticated using(public.owns_store(store_id))
 with check(public.owns_store(store_id));
grant select,insert,update,delete on public.storefront_shipping_products to authenticated;
grant all on public.storefront_shipping_products to service_role;

create table public.storefront_shipping_quotes (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id),
 request_key uuid not null,
 destination_cep text not null check(destination_cep ~ '^[0-9]{8}$'),
 basket jsonb not null check(jsonb_typeof(basket)='array'),
 product_total_cents bigint not null check(product_total_cents>=0),
 service_id text not null check(length(service_id) between 1 and 60),
 service_name text not null check(length(service_name) between 1 and 160),
 kind text not null check(kind in ('melhorenvio','pickup')),
 shipping_cents integer not null check(shipping_cents>=0),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null check(expires_at>created_at),
 unique(store_id,request_key,service_id),
 unique(store_id,id)
);
create index storefront_quotes_expiry_idx on public.storefront_shipping_quotes(expires_at);
alter table public.storefront_shipping_quotes enable row level security;
revoke all on public.storefront_shipping_quotes from anon,authenticated;
grant all on public.storefront_shipping_quotes to service_role;

alter table public.orders
 add column buyer_email text,
 add column shipping_quote_id uuid references public.storefront_shipping_quotes(id),
 add column shipping_cents integer not null default 0 check(shipping_cents>=0),
 add column payment_status text not null default 'pending' check(payment_status in ('pending','paid','failed','refunded')),
 add column paid_at timestamptz,
 add column stock_debited_at timestamptz,
 add column payment_reference text,
 add column checkout_preference_id text,
 add column fulfillment_status text not null default 'pending'
   check(fulfillment_status in ('pending','blocked','ready','shipped','delivered')),
 add constraint orders_store_id_id_key unique(store_id,id);
create index orders_store_payment_status_idx on public.orders(store_id,payment_status,created_at desc);

create table public.storefront_stock_reservations (
  store_id uuid not null,
  order_id uuid not null,
  variant_id uuid not null,
  quantity integer not null check(quantity between 1 and 999),
  held_until timestamptz not null,
  consumed_at timestamptz,
  released_at timestamptz,
  primary key(store_id,order_id,variant_id),
  foreign key(store_id,order_id) references public.orders(store_id,id) on delete cascade,
  foreign key(store_id,variant_id) references public.variants(store_id,id)
);
create index storefront_reservations_available_idx
 on public.storefront_stock_reservations(store_id,variant_id,held_until)
 where released_at is null and consumed_at is null;
alter table public.storefront_stock_reservations enable row level security;
revoke all on public.storefront_stock_reservations from anon,authenticated;
grant all on public.storefront_stock_reservations to service_role;

create table public.storefront_payment_attempts (
  order_id uuid primary key references public.orders(id) on delete cascade,
  store_id uuid not null references public.stores(id),
  preference_id text unique,
  checkout_url text,
  creation_started_at timestamptz,
  created_at timestamptz not null default now(),
  check((preference_id is null)=(checkout_url is null))
);
alter table public.storefront_payment_attempts enable row level security;
revoke all on public.storefront_payment_attempts from anon,authenticated;
grant all on public.storefront_payment_attempts to service_role;

create table public.storefront_payment_events (
  event_id text primary key check(length(event_id) between 8 and 150),
  store_id uuid not null references public.stores(id),
  order_id uuid not null references public.orders(id),
  payment_id text not null,
  outcome text not null check(outcome in ('pending','paid','failed','refunded')),
  observed_at timestamptz not null default now()
);
create index storefront_payment_events_order_idx on public.storefront_payment_events(order_id,observed_at desc);
alter table public.storefront_payment_events enable row level security;
revoke all on public.storefront_payment_events from anon,authenticated;
grant all on public.storefront_payment_events to service_role;

-- Criação de pedido sempre em uma única transação. Não aceita valores,
-- totais, preço, preço de frete, estoque ou status informados pelo comprador.
create function public.start_storefront_checkout(
  shop uuid, request_key uuid, customer_name text, customer_email text,
  basket jsonb, selected_quote uuid
) returns uuid language plpgsql security definer set search_path=''
as $function$
declare
  previous public.orders%rowtype;
  quote public.storefront_shipping_quotes%rowtype;
  item record;
  selected record;
  available_units bigint;
  item_price integer;
  total bigint := 0;
  snapshot jsonb := '[]'::jsonb;
  new_order uuid;
begin
  if not exists(select 1 from public.storefront_checkout_runtime where singleton=true and enabled)
    then raise exception 'Checkout virtual não homologado'; end if;
  if request_key is null or shop is null then raise exception 'Pedido inválido'; end if;
  if not exists(select 1 from public.stores where id=shop and sales_mode='storefront'
       and published is not null and suspended_at is null)
    or not public.shop_available(shop) then raise exception 'Loja virtual indisponível'; end if;
  if customer_name is null or length(btrim(customer_name)) not between 2 and 120
    or customer_email is null or length(btrim(customer_email)) not between 5 and 254
    or customer_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    then raise exception 'Confira os dados do comprador'; end if;
  if jsonb_typeof(basket)<>'array' or jsonb_array_length(basket) not between 1 and 50
    then raise exception 'Carrinho inválido'; end if;
  if exists(select 1 from jsonb_to_recordset(basket) x(variant_id uuid,quantity integer)
      where x.variant_id is null or x.quantity is null or x.quantity not between 1 and 999)
    or (select count(distinct x.variant_id) from jsonb_to_recordset(basket) x(variant_id uuid,quantity integer))
       <> jsonb_array_length(basket) then raise exception 'Itens inválidos ou duplicados'; end if;
  -- A chave idempotente é específica da loja.
  perform pg_advisory_xact_lock(hashtextextended(shop::text||':'||request_key::text,0));
  select * into previous from public.orders
    where store_id=shop and request_id=request_key for update;
  if found then
    if previous.channel<>'online' or previous.shipping_quote_id is distinct from selected_quote
      or (select jsonb_object_agg(entry->>'variant',entry->>'quantity')
          from jsonb_array_elements(previous.items) entry) is distinct from
         (select jsonb_object_agg(entry->>'variant_id',entry->>'quantity')
          from jsonb_array_elements(basket) entry)
      then raise exception 'Solicitação duplicada com dados divergentes'; end if;
    return previous.id;
  end if;

  select * into quote from public.storefront_shipping_quotes q
    where q.id=selected_quote and q.store_id=shop and q.request_key=$2
      and q.expires_at>now() for share;
  if not found then raise exception 'Cotação de frete expirada ou inválida'; end if;
  if quote.basket <> basket then raise exception 'Carrinho foi alterado após o cálculo de frete'; end if;

  for item in select * from jsonb_to_recordset(basket)
    as line(variant_id uuid,quantity integer) order by variant_id
  loop
    select v.id,p.id product_id,p.name, v.label,
           coalesce(v.price_cents,p.sale_price_cents,p.price_cents) as unit,
           p.cost_cents,v.stock into selected
    from public.variants v join public.products p
      on p.id=v.product_id and p.store_id=v.store_id
    where v.id=item.variant_id and v.store_id=shop and p.visible
    for update of v;
    if not found or selected.unit is null or selected.unit<0
      then raise exception 'Produto indisponível'; end if;
    select selected.stock - coalesce(sum(r.quantity),0) into available_units
      from public.storefront_stock_reservations r
      where r.store_id=shop and r.variant_id=item.variant_id
        and r.held_until>now() and r.released_at is null and r.consumed_at is null;
    if available_units < item.quantity then raise exception 'Estoque insuficiente'; end if;
    item_price := selected.unit;
    total := total + item_price::bigint * item.quantity;
    snapshot := snapshot || jsonb_build_array(jsonb_build_object(
      'variant',item.variant_id,'product',selected.product_id,
      'name',selected.name,'label',selected.label,'quantity',item.quantity,
      'price_cents',item_price,'cost_cents',selected.cost_cents
    ));
  end loop;
  if total <> quote.product_total_cents or total<=0 or total+quote.shipping_cents>2147483647
    then raise exception 'Valor da cotação está desatualizado'; end if;

  insert into public.orders(store_id,request_id,channel,status,buyer,buyer_email,
    total_cents,shipping_quote_id,shipping_cents,items,payment_status)
  values(shop,request_key,'online','pending',btrim(customer_name),
    lower(btrim(customer_email)),total+quote.shipping_cents,quote.id,
    quote.shipping_cents,snapshot,'pending')
  returning id into new_order;

  insert into public.storefront_stock_reservations(store_id,order_id,variant_id,quantity,held_until)
   select shop,new_order,x.variant_id,x.quantity,now()+interval '30 minutes'
   from jsonb_to_recordset(basket) x(variant_id uuid,quantity integer);
  return new_order;
end $function$;
revoke all on function public.start_storefront_checkout(uuid,uuid,text,text,jsonb,uuid) from public;
grant execute on function public.start_storefront_checkout(uuid,uuid,text,text,jsonb,uuid) to service_role;
