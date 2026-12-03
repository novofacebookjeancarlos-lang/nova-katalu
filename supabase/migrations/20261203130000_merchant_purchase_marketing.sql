-- DAD-01, DAD-04, PED-01. Purchase documents are immutable after receipt.
create table public.merchant_suppliers (
  id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check(length(btrim(name)) between 2 and 150),
  document text not null default '' check(length(document)<=30), email text not null default '' check(length(email)<=254),
  phone text not null default '' check(length(phone)<=40), notes text not null default '' check(length(notes)<=1000),
  active boolean not null default true, created_at timestamptz not null default now(), unique(store_id,id)
);
create index merchant_suppliers_shop on public.merchant_suppliers(store_id,name);
create table public.merchant_purchases (
  id uuid primary key, store_id uuid not null references public.stores(id) on delete cascade,
  supplier_id uuid not null, supplier_name text not null, reference text not null default '' check(length(reference)<=100),
  ordered_on date not null, due_on date not null, lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 100),
  total_cents bigint not null check(total_cents between 0 and 2147483647),
  status text not null default 'draft' check(status in ('draft','received','cancelled')),
  created_at timestamptz not null default now(), received_at timestamptz,
  expense_id uuid references public.catalog_expenses(id),
  foreign key(store_id,supplier_id) references public.merchant_suppliers(store_id,id)
);
create index merchant_purchases_shop on public.merchant_purchases(store_id,created_at desc);
create index merchant_purchases_supplier on public.merchant_purchases(store_id,supplier_id);
alter table public.merchant_suppliers enable row level security;
alter table public.merchant_purchases enable row level security;
revoke all on public.merchant_suppliers,public.merchant_purchases from public,anon,authenticated;
grant select,insert,update on public.merchant_suppliers to authenticated;
grant select on public.merchant_purchases to authenticated;
grant all on public.merchant_suppliers,public.merchant_purchases to service_role;
create policy merchant_suppliers_owner on public.merchant_suppliers for all to authenticated
  using(public.merchant_paid_access(store_id)) with check(public.merchant_paid_access(store_id));
create policy merchant_purchases_owner on public.merchant_purchases for select to authenticated using(public.merchant_paid_access(store_id));

create function public.save_merchant_purchase(shop uuid, purchase uuid, supplier uuid, invoice text, ordered date, due date, entries jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare supplier_label text; entry record; item record; snapshot jsonb:='[]'; total bigint:=0; previous public.merchant_purchases%rowtype;
begin
  if auth.uid() is null or not coalesce(public.merchant_paid_access(shop),false) then raise exception 'Loja indisponível'; end if;
  if purchase is null or ordered is null or due is null or due<ordered or invoice is null or length(invoice)>100
    or coalesce(jsonb_typeof(entries),'')<>'array' or jsonb_array_length(entries) not between 1 and 100
    then raise exception 'Confira os dados da compra'; end if;
  perform pg_advisory_xact_lock(hashtextextended(shop::text||':purchase:'||purchase::text,0));
  select * into previous from public.merchant_purchases where id=purchase and store_id=shop for update;
  if found and previous.status<>'draft' then raise exception 'Compra já encerrada'; end if;
  select name into supplier_label from public.merchant_suppliers where id=supplier and store_id=shop and active;
  if not found then raise exception 'Fornecedor indisponível'; end if;
  if (select count(distinct x.variant_id) from jsonb_to_recordset(entries) x(variant_id uuid))<>jsonb_array_length(entries)
    then raise exception 'Não repita variações na compra'; end if;
  for entry in select * from jsonb_to_recordset(entries) x(variant_id uuid,quantity integer,unit_cost_cents integer) order by variant_id loop
    if entry.quantity is null or entry.quantity not between 1 and 100000 or entry.unit_cost_cents is null or entry.unit_cost_cents not between 0 and 100000000
      then raise exception 'Confira quantidade e custo'; end if;
    select p.name,v.label into item from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id
      where v.id=entry.variant_id and v.store_id=shop;
    if not found then raise exception 'Variação indisponível'; end if;
    total:=total+entry.quantity::bigint*entry.unit_cost_cents;
    if total>2147483647 then raise exception 'Valor da compra excede o limite'; end if;
    snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant_id',entry.variant_id,'name',item.name,'label',item.label,'quantity',entry.quantity,'unit_cost_cents',entry.unit_cost_cents));
  end loop;
  insert into public.merchant_purchases(id,store_id,supplier_id,supplier_name,reference,ordered_on,due_on,lines,total_cents)
  values(purchase,shop,supplier,supplier_label,btrim(invoice),ordered,due,snapshot,total)
  on conflict(id) do update set supplier_id=excluded.supplier_id,supplier_name=excluded.supplier_name,reference=excluded.reference,
    ordered_on=excluded.ordered_on,due_on=excluded.due_on,lines=excluded.lines,total_cents=excluded.total_cents
    where merchant_purchases.store_id=shop and merchant_purchases.status='draft';
  if not found then raise exception 'Compra indisponível'; end if;
  return purchase;
end $$;
create function public.finish_merchant_purchase(shop uuid,purchase uuid,action text)
returns text language plpgsql security definer set search_path='' as $$
declare current_purchase public.merchant_purchases%rowtype; line record; expense uuid;
begin
  if auth.uid() is null or not coalesce(public.merchant_paid_access(shop),false) then raise exception 'Loja indisponível'; end if;
  if action not in ('receive','cancel') or action is null then raise exception 'Ação inválida'; end if;
  select * into current_purchase from public.merchant_purchases where id=purchase and store_id=shop for update;
  if not found then raise exception 'Compra indisponível'; end if;
  if current_purchase.status=(case when action='receive' then 'received' else 'cancelled' end) then return current_purchase.status; end if;
  if current_purchase.status<>'draft' then raise exception 'Compra já encerrada'; end if;
  if action='cancel' then
    update public.merchant_purchases set status='cancelled' where id=purchase and store_id=shop;
    return 'cancelled';
  end if;
  for line in select * from jsonb_to_recordset(current_purchase.lines) x(variant_id uuid,quantity integer) order by variant_id loop
    perform public.adjust_catalog_stock(shop,line.variant_id,line.quantity,'Recebimento compra '||purchase::text);
  end loop;
  if current_purchase.total_cents>0 then
    insert into public.catalog_expenses(store_id,description,amount_cents,due_date)
    values(shop,left('Compra: '||current_purchase.supplier_name||' '||current_purchase.reference,160),current_purchase.total_cents,current_purchase.due_on) returning id into expense;
  end if;
  update public.merchant_purchases set status='received',received_at=now(),expense_id=expense where id=purchase and store_id=shop;
  return 'received';
end $$;
revoke all on function public.save_merchant_purchase(uuid,uuid,uuid,text,date,date,jsonb),public.finish_merchant_purchase(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.save_merchant_purchase(uuid,uuid,uuid,text,date,date,jsonb),public.finish_merchant_purchase(uuid,uuid,text) to authenticated;

create table public.merchant_campaigns (
  id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
  name text not null check(length(btrim(name)) between 2 and 120), message text not null default '' check(length(message)<=1500),
  starts_at timestamptz not null default now(), ends_at timestamptz, active boolean not null default false,
  created_at timestamptz not null default now(), unique(store_id,id), check(ends_at is null or ends_at>starts_at)
);
create index merchant_campaigns_shop on public.merchant_campaigns(store_id,created_at desc);
create table public.merchant_coupons (
  id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
  campaign_id uuid, code text not null check(code ~ '^[A-Z0-9_-]{3,32}$'), kind text not null check(kind in ('percent','fixed')),
  value integer not null check(value>0 and ((kind='percent' and value<=100) or (kind='fixed' and value<=100000000))),
  minimum_cents bigint not null default 0 check(minimum_cents>=0 and minimum_cents<=2147483647),
  max_uses integer check(max_uses between 1 and 1000000), starts_at timestamptz not null default now(), ends_at timestamptz,
  active boolean not null default true, created_at timestamptz not null default now(),
  unique(store_id,code), unique(store_id,id), foreign key(store_id,campaign_id) references public.merchant_campaigns(store_id,id),
  check(ends_at is null or ends_at>starts_at)
);
create index merchant_coupons_campaign on public.merchant_coupons(store_id,campaign_id);
alter table public.merchant_campaigns enable row level security;
alter table public.merchant_coupons enable row level security;
revoke all on public.merchant_campaigns,public.merchant_coupons from public,anon,authenticated;
grant select,insert,update on public.merchant_campaigns,public.merchant_coupons to authenticated;
grant all on public.merchant_campaigns,public.merchant_coupons to service_role;
create policy merchant_campaigns_owner on public.merchant_campaigns for all to authenticated using(public.merchant_paid_access(store_id)) with check(public.merchant_paid_access(store_id));
create policy merchant_coupons_owner on public.merchant_coupons for all to authenticated using(public.merchant_paid_access(store_id)) with check(public.merchant_paid_access(store_id));

alter table public.orders add column merchant_coupon_id uuid references public.merchant_coupons(id),
  add column coupon_code text, add column discount_cents integer not null default 0 check(discount_cents>=0);
create index orders_coupon_usage on public.orders(merchant_coupon_id) where merchant_coupon_id is not null;
alter table public.storefront_shipping_quotes add column coupon_code text not null default '',add column discount_cents integer not null default 0 check(discount_cents>=0);
-- Service-only: pending orders consume the limit conservatively until a deliberate
-- reconciliation policy is introduced. This prevents races and overselling coupons.
create function public.storefront_coupon_discount(shop uuid, coupon text, subtotal bigint)
returns integer language plpgsql security invoker set search_path='' as $$
declare c public.merchant_coupons%rowtype; discount bigint;
begin
  if coalesce(coupon,'')='' then return 0; end if;
  select * into c from public.merchant_coupons where store_id=shop and code=upper(btrim(coupon)) and active
    and starts_at<=now() and (ends_at is null or ends_at>now()) for update;
  if not found or subtotal<c.minimum_cents or subtotal<=0 then raise exception 'Cupom indisponível'; end if;
  if c.campaign_id is not null and not exists(select 1 from public.merchant_campaigns m where m.id=c.campaign_id and m.store_id=shop and m.active and m.starts_at<=now() and (m.ends_at is null or m.ends_at>now())) then raise exception 'Campanha indisponível'; end if;
  if c.max_uses is not null and (select count(*) from public.orders where merchant_coupon_id=c.id)>=c.max_uses then raise exception 'Limite do cupom atingido'; end if;
  discount:=case when c.kind='percent' then subtotal*c.value/100 else c.value end;
  return greatest(0,least(subtotal-1,discount))::integer;
end $$;
revoke all on function public.storefront_coupon_discount(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.storefront_coupon_discount(uuid,text,bigint) to service_role;

create function public.start_storefront_checkout_coupon(shop uuid,request_key uuid,customer_name text,customer_email text,customer_phone text,basket jsonb,selected_quote uuid,delivery_address jsonb,coupon text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare q public.storefront_shipping_quotes%rowtype; saved public.orders%rowtype; new_id uuid; reduction integer; coupon_id uuid; normalized text:=upper(btrim(coalesce(coupon,'')));
begin
  perform pg_advisory_xact_lock(hashtextextended(shop::text||':'||request_key::text,0));
  select * into q from public.storefront_shipping_quotes where id=selected_quote and store_id=shop and storefront_shipping_quotes.request_key=$2 and expires_at>now() for share;
  if not found or q.coupon_code<>normalized then raise exception 'Cotação alterada'; end if;
  select * into saved from public.orders where store_id=shop and request_id=request_key for update;
  if found then
    if coalesce(saved.coupon_code,'')<>normalized or saved.discount_cents<>q.discount_cents then raise exception 'Cupom divergente'; end if;
    return public.start_storefront_checkout_delivery(shop,request_key,customer_name,customer_email,customer_phone,basket,selected_quote,delivery_address);
  end if;
  reduction:=public.storefront_coupon_discount(shop,normalized,q.product_total_cents);
  if reduction<>q.discount_cents then raise exception 'Desconto alterado'; end if;
  if normalized<>'' then select id into coupon_id from public.merchant_coupons where store_id=shop and code=normalized; end if;
  new_id:=public.start_storefront_checkout_delivery(shop,request_key,customer_name,customer_email,customer_phone,basket,selected_quote,delivery_address);
  update public.orders set merchant_coupon_id=coupon_id,coupon_code=nullif(normalized,''),discount_cents=reduction,total_cents=total_cents-reduction where id=new_id and store_id=shop;
  return new_id;
end $$;
revoke all on function public.start_storefront_checkout_coupon(uuid,uuid,text,text,text,jsonb,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.start_storefront_checkout_coupon(uuid,uuid,text,text,text,jsonb,uuid,jsonb,text) to service_role;
