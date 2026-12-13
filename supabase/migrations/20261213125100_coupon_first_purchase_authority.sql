-- Fase 2A: one coupon authority for quote and final checkout.
-- Additive metadata: existing coupons remain available; opt-in first purchase only.
alter table public.merchant_coupons
  add column if not exists first_purchase_only boolean not null default false;
create index if not exists orders_first_purchase_buyer
  on public.orders (store_id, lower(btrim(buyer_email)))
  where buyer_email is not null and status<>'canceled';

-- The 4-argument function is the ONLY implementation of discount rules.
create or replace function public.storefront_coupon_discount(shop uuid, coupon text, subtotal bigint, buyer_email text)
returns integer language plpgsql security invoker set search_path='' as $$
declare c public.merchant_coupons%rowtype; discount bigint; normalized_email text:=lower(btrim(coalesce(buyer_email,'')));
begin
  if coalesce(coupon,'')='' then return 0; end if;
  select * into c from public.merchant_coupons where store_id=shop and code=upper(btrim(coupon)) and active
    and starts_at<=now() and (ends_at is null or ends_at>now()) for update;
  if not found or subtotal<c.minimum_cents or subtotal<=0 then raise exception 'Cupom indisponível'; end if;
  if c.campaign_id is not null and not exists(select 1 from public.merchant_campaigns m where m.id=c.campaign_id and m.store_id=shop and m.active and m.starts_at<=now() and (m.ends_at is null or m.ends_at>now())) then raise exception 'Campanha indisponível'; end if;
  if c.max_uses is not null and (select count(*) from public.orders where merchant_coupon_id=c.id)>=c.max_uses then raise exception 'Limite do cupom atingido'; end if;
  -- Same canonical calculation for every caller; quote is provisional, order is final.
  -- A pending order using any coupon reserves the first-purchase offer.
  if c.first_purchase_only then
    if normalized_email='' or length(normalized_email)>254 then
      raise exception 'Informe um e-mail válido para o cupom de primeira compra';
    end if;
    if exists (
      select 1 from public.orders o
      where o.store_id=shop and lower(btrim(o.buyer_email))=normalized_email
        and o.status<>'canceled'
        and (o.payment_status in ('paid','refunded') or (o.payment_status='pending' and o.merchant_coupon_id is not null))
    ) then raise exception 'Cupom válido apenas na primeira compra'; end if;
  end if;
  discount:=case when c.kind='percent' then subtotal*c.value/100 else c.value end;
  return greatest(0,least(subtotal-1,discount))::integer;
end $$;

revoke all on function public.storefront_coupon_discount(uuid,text,bigint,text)
  from public,anon,authenticated;
grant execute on function public.storefront_coupon_discount(uuid,text,bigint,text)
  to service_role;

-- Compatibility shim for already-open checkouts until clients refresh; delegates,
-- never maintains a competing discount calculation. First-purchase discounts fail
-- closed without an identity.
create or replace function public.storefront_coupon_discount(shop uuid, coupon text, subtotal bigint)
returns integer language sql security invoker set search_path='' as $$
  select public.storefront_coupon_discount(shop,coupon,subtotal,'');
$$;
revoke all on function public.storefront_coupon_discount(uuid,text,bigint)
  from public,anon,authenticated;
grant execute on function public.storefront_coupon_discount(uuid,text,bigint)
  to service_role;

-- Existing idempotency and stock authority stay intact; recheck eligibility at
-- final order creation regardless of what the browser displayed at quote time.
create or replace function public.start_storefront_checkout_coupon(shop uuid,request_key uuid,customer_name text,customer_email text,customer_phone text,basket jsonb,selected_quote uuid,delivery_address jsonb,coupon text)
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
  -- Serialize first-purchase attempts across different codes for the same store and buyer.
  if normalized<>'' then
    perform pg_advisory_xact_lock(hashtextextended(shop::text||':firstpurchase:'||lower(btrim(customer_email)),0));
  end if;
  reduction:=public.storefront_coupon_discount(shop,normalized,q.product_total_cents,customer_email);
  if reduction<>q.discount_cents then raise exception 'Desconto alterado'; end if;
  if normalized<>'' then select id into coupon_id from public.merchant_coupons where store_id=shop and code=normalized; end if;
  new_id:=public.start_storefront_checkout_delivery(shop,request_key,customer_name,customer_email,customer_phone,basket,selected_quote,delivery_address);
  update public.orders set merchant_coupon_id=coupon_id,coupon_code=nullif(normalized,''),discount_cents=reduction,total_cents=total_cents-reduction where id=new_id and store_id=shop;
  return new_id;
end $$;
revoke all on function public.start_storefront_checkout_coupon(uuid,uuid,text,text,text,jsonb,uuid,jsonb,text)
  from public,anon,authenticated;
grant execute on function public.start_storefront_checkout_coupon(uuid,uuid,text,text,text,jsonb,uuid,jsonb,text)
  to service_role;
