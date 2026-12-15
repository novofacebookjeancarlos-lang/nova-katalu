-- Separate checkout preference from the commercial plan; validate on isolated PG17 before production.
ALTER TABLE public.stores DROP CONSTRAINT stores_checkout_delivery_mode_check;
ALTER TABLE public.stores ADD CONSTRAINT stores_checkout_delivery_mode_check CHECK (checkout_delivery_mode IN ('payment_only','payment_and_shipping','whatsapp'));

CREATE OR REPLACE FUNCTION public.save_checkout_delivery_mode(shop uuid, mode text, expected_mode text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target public.stores%rowtype;
begin
  if mode is null or mode not in ('payment_only','payment_and_shipping','whatsapp')
    then raise exception 'Modo de checkout inválido'; end if;
  if not coalesce(public.owns_store(shop),false) or not exists (
    select 1 from auth.sessions s
    where s.id::text = ((select auth.jwt())->>'session_id') and s.user_id=(select auth.uid())
  ) then raise exception 'Loja indisponível' using errcode='42501'; end if;

  select * into target from public.stores where id=shop for update;
  if not found or target.owner_id is distinct from (select auth.uid())
    or target.suspended_at is not null or target.sales_mode<>'storefront'
    then raise exception 'Loja indisponível' using errcode='42501'; end if;
  if mode='whatsapp' and (target.published is null or regexp_replace(coalesce(target.published->>'whatsapp',''),'[^0-9]','','g') !~ '^[0-9]{10,15}
    then raise exception 'STORE_CONCURRENT_EDIT'; end if;
  update public.stores set checkout_delivery_mode=mode where id=shop;
  return mode;
end $function$;

CREATE OR REPLACE FUNCTION public.public_catalog(shop_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rights jsonb;
  v_theme jsonb;
  v_show_price boolean;
BEGIN
  SELECT commercial_private.rights(s.id) INTO v_rights
  FROM public.stores s WHERE s.slug = shop_slug;
  IF v_rights IS NULL OR (v_rights->>'allowed')::boolean IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;
  SELECT public.normalize_storefront_theme(s.published,s.sales_mode)
    INTO v_theme FROM public.stores s WHERE s.slug=shop_slug;
  v_show_price := v_theme#>'{settings,showPrice}' = 'true'::jsonb;
  RETURN (
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'checkout_delivery_mode',s.checkout_delivery_mode,'theme',cfg.theme,
 'google_site_verification',s.google_site_verification,
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'featured_launch',p.featured_launch,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int) urls) media
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select v_rights state) rights
 cross join lateral (select v_theme as theme) cfg
 cross join lateral (select v_show_price as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.public_catalog_window(shop_slug text, page_offset integer DEFAULT 0, category_name text DEFAULT NULL::text, phrase text DEFAULT NULL::text, product_ref uuid DEFAULT NULL::uuid, variant_refs uuid[] DEFAULT NULL::uuid[], product_refs uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rights jsonb;
  v_theme jsonb;
  v_show_price boolean;
  v_available_only boolean;
  v_query text := pg_catalog.lower(pg_catalog.translate(pg_catalog.left(coalesce(phrase,''),100),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'));
  v_offset integer := greatest(0,coalesce(page_offset,0));
BEGIN
  IF v_offset > 100000 OR coalesce(cardinality(variant_refs),0) > 50
    OR coalesce(cardinality(product_refs),0) > 50 THEN RETURN NULL; END IF;
  SELECT commercial_private.rights(s.id) INTO v_rights
  FROM public.stores s WHERE s.slug = shop_slug;
  IF v_rights IS NULL OR (v_rights->>'allowed')::boolean IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;
  SELECT public.normalize_storefront_theme(s.published,s.sales_mode)
    INTO v_theme FROM public.stores s WHERE s.slug=shop_slug;
  v_show_price := v_theme#>'{settings,showPrice}' = 'true'::jsonb;
  v_available_only := coalesce(v_theme#>'{settings,showSoldOut}' = 'false'::jsonb,false);
  RETURN (
 with eligible as materialized (
   select p.id, p.store_id, p.name, p.category_id, c.name as category
   from public.products p
   join public.stores st on st.id=p.store_id and st.slug=shop_slug
   left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
   where p.visible
   and (not v_available_only or exists(select 1 from public.variants v where v.store_id=p.store_id and v.product_id=p.id and v.stock>0))
 ), candidates as materialized (
   select e.id,e.name
   from eligible e
   where case
     when product_ref is not null then e.id=product_ref or e.category_id=(select target.category_id from eligible target where target.id=product_ref)
     when variant_refs is not null then exists(select 1 from public.variants v where v.store_id=e.store_id and v.product_id=e.id and v.id=any(variant_refs))
     when product_refs is not null then e.id=any(product_refs)
     else (coalesce(category_name,'')='' or e.category=category_name)
       and strpos(lower(translate(e.name||' '||coalesce(e.category,''),
         'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),v_query)>0
   end
   order by coalesce(e.id=product_ref,false) desc,e.name,e.id
   limit case when product_ref is not null then 7 when variant_refs is not null or product_refs is not null then 50 else 49 end
   offset v_offset
 ), selected as (
   select id from candidates
   order by coalesce(id=product_ref,false) desc,name,id
   limit case when variant_refs is null and product_refs is null then 48 else 50 end
 )
 , launch_ids as materialized (
   select e.id from eligible e join public.products p on p.id=e.id and p.store_id=e.store_id
   where v_theme->>'layoutId'='vitrine2' and p.featured_launch
     and v_offset=0 and v_query='' and coalesce(category_name,'')=''
     and product_ref is null and variant_refs is null and product_refs is null
   order by e.name,e.id limit 16
 ), projected as materialized (
   select p.id,p.name, jsonb_build_object('id',p.id,'name',p.name,'featured_launch',p.featured_launch,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when v_show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=p.store_id and v.product_id=p.id),'[]'::jsonb))
   || case when v_show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end as entry
   from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(p.store_id,p.id,(v_rights->'limits'->>'photos_per_product')::int) urls) media

   where p.id in (select id from selected union select id from launch_ids)
 )
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'checkout_delivery_mode',s.checkout_delivery_mode,'theme',cfg.theme,
  'google_site_verification',s.google_site_verification,
 'categories',(select coalesce(jsonb_agg(category order by category),'[]'::jsonb) from (select distinct category from eligible where category is not null) names),
 'hasMore',(product_ref is null and variant_refs is null and product_refs is null and (select count(*) from candidates)>48),
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(entry order by name,id) from projected where id in (select id from selected)),'[]'::jsonb),
 'launchProducts',coalesce((select jsonb_agg(entry order by name,id) from projected where id in (select id from launch_ids)),'[]'::jsonb))
 from public.stores s
 cross join lateral (select v_rights state) rights
 cross join lateral (select v_theme as theme) cfg
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_order(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists (
   select 1 from public.stores s where s.id=shop and (s.sales_mode='catalog' or (s.sales_mode='storefront' and s.checkout_delivery_mode='whatsapp'))
    and public.normalize_storefront_theme(s.published,s.sales_mode)#>>'{settings,purchaseMode}' in ('bag','both')
 ) then raise exception 'Sacola indisponível'; end if;
 return public.submit_catalog_order_internal(shop,request_key,mode,customer_name,basket);
end
$function$;

CREATE OR REPLACE FUNCTION public.submit_catalog_order_internal(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare existing uuid; existing_channel text; item record; selected record; sum_cents bigint:=0; snapshot jsonb:='[]';
begin
 if not public.shop_available(shop) then raise exception 'Loja indisponível'; end if;
 if request_key is null or mode not in ('online','whatsapp') or coalesce(length(trim(customer_name)),0) not between 2 and 120
 or coalesce(jsonb_typeof(basket),'null') <> 'array' or jsonb_array_length(basket) not between 1 and 30
 then raise exception 'Pedido inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(shop::text||request_key::text,0));
 select id,channel into existing,existing_channel from public.orders where store_id=shop and request_id=request_key;
 if existing is not null then
   if existing_channel is distinct from 'whatsapp' then raise exception 'Canal de pedido divergente'; end if;
   return existing;
 end if;
 if mode is distinct from 'whatsapp' then raise exception 'Canal de pedido indisponível'; end if;
 perform 1 from public.stores where id=shop and (sales_mode='catalog' or (sales_mode='storefront' and checkout_delivery_mode='whatsapp')) for share;
 if not found then raise exception 'Canal de pedido indisponível'; end if;
 for item in select variant_id,sum(quantity)::bigint as quantity
 from jsonb_to_recordset(basket) as entry(variant_id uuid,quantity integer) group by variant_id order by variant_id
 loop
  select v.id,v.label,v.stock,p.name,coalesce(v.price_cents,p.sale_price_cents,p.price_cents) as price into selected
  from public.variants v join public.products p on p.store_id=v.store_id and p.id=v.product_id
  where v.store_id=shop and v.id=item.variant_id and p.visible;
  if not found or item.quantity is null or item.quantity not between 1 and least(99,selected.stock)
  then raise exception 'Verifique os itens e o estoque'; end if;
  sum_cents:=sum_cents+selected.price*item.quantity;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant',selected.id,'name',selected.name,'label',selected.label,'price_cents',selected.price,'quantity',item.quantity));
 end loop;
 insert into public.orders(store_id,request_id,channel,status,buyer,total_cents,items)
 values(shop,request_key,'whatsapp','requested',trim(customer_name),sum_cents,snapshot)
 returning id into existing;
 return existing;
end $function$;

CREATE OR REPLACE FUNCTION public.submit_catalog_order_v2(shop uuid, request_key uuid, customer_name text, customer_phone text, basket jsonb, checkout jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg jsonb; oid uuid; existing jsonb; total bigint; method text; fulfillment text; address jsonb; tender bigint; needs boolean; normalized jsonb; visible_price boolean; delivery_fee integer:=0;
begin
 select o.id,o.catalog_checkout into oid,existing from public.orders o where o.store_id=shop and o.request_id=request_key and o.channel='whatsapp';
 if oid is not null and existing is not null then return oid; end if;
 select public.normalize_storefront_theme(s.published,s.sales_mode) into cfg from public.stores s where s.id=shop and (s.sales_mode='catalog' or (s.sales_mode='storefront' and s.checkout_delivery_mode='whatsapp'));
 if cfg is null then raise exception 'Catálogo indisponível'; end if;
 visible_price:=coalesce((cfg#>>'{settings,showPrice}')::boolean,true);
 cfg:=coalesce(cfg#>'{settings,footer}','{}'::jsonb);
 method:=checkout->>'payment'; fulfillment:=checkout->>'fulfillment';
 if method is null or not coalesce((
 (method='pix' and (not cfg?'payments' or cfg->'payments'?'pix')) or
 (method='card' and (not cfg?'payments' or exists(select 1 from jsonb_array_elements_text(cfg->'payments') x where x<>'pix'))) or
 (method='cash' and cfg->'cashPayment'='true'::jsonb)
 ),false) then raise exception 'Selecione uma forma de pagamento disponível'; end if;
 if fulfillment is null or fulfillment not in ('delivery','pickup') or cfg->fulfillment='false'::jsonb then raise exception 'Selecione uma forma de entrega disponível'; end if;
 if fulfillment='delivery' then
 address:=jsonb_build_object('street',left(trim(coalesce(checkout#>>'{address,street}','')),160),'number',left(trim(coalesce(checkout#>>'{address,number}','')),25),'district',left(trim(coalesce(checkout#>>'{address,district}','')),100),'city',left(trim(coalesce(checkout#>>'{address,city}','')),100),'state',upper(left(trim(coalesce(checkout#>>'{address,state}','')),2)),'zip',regexp_replace(coalesce(checkout#>>'{address,zip}',''),'[^0-9]','','g'),'complement',left(trim(coalesce(checkout#>>'{address,complement}','')),160));
 if address->>'street'='' or address->>'number'='' or address->>'district'='' or address->>'city'='' or address->>'state' !~ '^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$' or (address->>'zip'<>'' and address->>'zip' !~ '^[0-9]{8}$') then raise exception 'Preencha o endereço de entrega corretamente'; end if;
 end if;
 needs:=method='cash' and coalesce(checkout->'needs_change'='true'::jsonb,false);
 if needs then
 if coalesce(checkout->>'tender_cents','') !~ '^[0-9]{1,10}$' then raise exception 'Informe o valor em dinheiro'; end if;
 tender:=(checkout->>'tender_cents')::bigint;
 if tender<=0 then raise exception 'Informe um valor válido para troco'; end if;
 end if;
 oid:=public.submit_catalog_order(shop,request_key,customer_name,customer_phone,basket);
 select o.total_cents,o.catalog_checkout into total,existing from public.orders o where o.id=oid and o.store_id=shop and o.request_id=request_key for update;
 if existing is not null then return oid; end if;
 if fulfillment='delivery' and cfg->'chargeDelivery'='true'::jsonb then
 delivery_fee:=coalesce((cfg->>'deliveryFeeCents')::integer,0);
 end if;
 total:=total+delivery_fee;
 if needs and tender<total then raise exception 'O valor em dinheiro não pode ser menor que o pedido'; end if;
 normalized:=jsonb_strip_nulls(jsonb_build_object('delivery_fee_cents',delivery_fee,'payment',method,'fulfillment',fulfillment,'address',address,'pickup_address',case when fulfillment='pickup' then coalesce(nullif(cfg->>'pickupAddress',''),cfg->>'address') end,'needs_change',case when method='cash' then needs end,'tender_cents',tender,'change_cents',case when needs then tender-total end));
 update public.orders o set catalog_checkout=normalized, shipping_cents=delivery_fee, total_cents=total where o.id=oid and o.store_id=shop;
 return oid;
end $function$;

CREATE OR REPLACE FUNCTION public.start_storefront_checkout(shop uuid, request_key uuid, customer_name text, customer_email text, basket jsonb, selected_quote uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Serialize new online orders against the merchant's mode change.
  perform 1 from public.stores s where s.id=shop and s.sales_mode='storefront'
    and s.checkout_delivery_mode is distinct from 'whatsapp' for share;
  if not found then raise exception 'Loja recebe pedidos pelo WhatsApp'; end if;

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
) then
    raise exception 'WHATSAPP_CONTACT_REQUIRED'; end if;
  if target.checkout_delivery_mode is distinct from expected_mode
    then raise exception 'STORE_CONCURRENT_EDIT'; end if;
  update public.stores set checkout_delivery_mode=mode where id=shop;
  return mode;
end $function$;

CREATE OR REPLACE FUNCTION public.public_catalog(shop_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rights jsonb;
  v_theme jsonb;
  v_show_price boolean;
BEGIN
  SELECT commercial_private.rights(s.id) INTO v_rights
  FROM public.stores s WHERE s.slug = shop_slug;
  IF v_rights IS NULL OR (v_rights->>'allowed')::boolean IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;
  SELECT public.normalize_storefront_theme(s.published,s.sales_mode)
    INTO v_theme FROM public.stores s WHERE s.slug=shop_slug;
  v_show_price := v_theme#>'{settings,showPrice}' = 'true'::jsonb;
  RETURN (
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'checkout_delivery_mode',s.checkout_delivery_mode,'theme',cfg.theme,
 'google_site_verification',s.google_site_verification,
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'featured_launch',p.featured_launch,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int) urls) media
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select v_rights state) rights
 cross join lateral (select v_theme as theme) cfg
 cross join lateral (select v_show_price as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.public_catalog_window(shop_slug text, page_offset integer DEFAULT 0, category_name text DEFAULT NULL::text, phrase text DEFAULT NULL::text, product_ref uuid DEFAULT NULL::uuid, variant_refs uuid[] DEFAULT NULL::uuid[], product_refs uuid[] DEFAULT NULL::uuid[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_rights jsonb;
  v_theme jsonb;
  v_show_price boolean;
  v_available_only boolean;
  v_query text := pg_catalog.lower(pg_catalog.translate(pg_catalog.left(coalesce(phrase,''),100),
    'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'));
  v_offset integer := greatest(0,coalesce(page_offset,0));
BEGIN
  IF v_offset > 100000 OR coalesce(cardinality(variant_refs),0) > 50
    OR coalesce(cardinality(product_refs),0) > 50 THEN RETURN NULL; END IF;
  SELECT commercial_private.rights(s.id) INTO v_rights
  FROM public.stores s WHERE s.slug = shop_slug;
  IF v_rights IS NULL OR (v_rights->>'allowed')::boolean IS DISTINCT FROM TRUE THEN
    RETURN NULL;
  END IF;
  SELECT public.normalize_storefront_theme(s.published,s.sales_mode)
    INTO v_theme FROM public.stores s WHERE s.slug=shop_slug;
  v_show_price := v_theme#>'{settings,showPrice}' = 'true'::jsonb;
  v_available_only := coalesce(v_theme#>'{settings,showSoldOut}' = 'false'::jsonb,false);
  RETURN (
 with eligible as materialized (
   select p.id, p.store_id, p.name, p.category_id, c.name as category
   from public.products p
   join public.stores st on st.id=p.store_id and st.slug=shop_slug
   left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
   where p.visible
   and (not v_available_only or exists(select 1 from public.variants v where v.store_id=p.store_id and v.product_id=p.id and v.stock>0))
 ), candidates as materialized (
   select e.id,e.name
   from eligible e
   where case
     when product_ref is not null then e.id=product_ref or e.category_id=(select target.category_id from eligible target where target.id=product_ref)
     when variant_refs is not null then exists(select 1 from public.variants v where v.store_id=e.store_id and v.product_id=e.id and v.id=any(variant_refs))
     when product_refs is not null then e.id=any(product_refs)
     else (coalesce(category_name,'')='' or e.category=category_name)
       and strpos(lower(translate(e.name||' '||coalesce(e.category,''),
         'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ','aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC')),v_query)>0
   end
   order by coalesce(e.id=product_ref,false) desc,e.name,e.id
   limit case when product_ref is not null then 7 when variant_refs is not null or product_refs is not null then 50 else 49 end
   offset v_offset
 ), selected as (
   select id from candidates
   order by coalesce(id=product_ref,false) desc,name,id
   limit case when variant_refs is null and product_refs is null then 48 else 50 end
 )
 , launch_ids as materialized (
   select e.id from eligible e join public.products p on p.id=e.id and p.store_id=e.store_id
   where v_theme->>'layoutId'='vitrine2' and p.featured_launch
     and v_offset=0 and v_query='' and coalesce(category_name,'')=''
     and product_ref is null and variant_refs is null and product_refs is null
   order by e.name,e.id limit 16
 ), projected as materialized (
   select p.id,p.name, jsonb_build_object('id',p.id,'name',p.name,'featured_launch',p.featured_launch,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when v_show_price then jsonb_build_object('price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=p.store_id and v.product_id=p.id),'[]'::jsonb))
   || case when v_show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end as entry
   from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(p.store_id,p.id,(v_rights->'limits'->>'photos_per_product')::int) urls) media

   where p.id in (select id from selected union select id from launch_ids)
 )
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'checkout_delivery_mode',s.checkout_delivery_mode,'theme',cfg.theme,
  'google_site_verification',s.google_site_verification,
 'categories',(select coalesce(jsonb_agg(category order by category),'[]'::jsonb) from (select distinct category from eligible where category is not null) names),
 'hasMore',(product_ref is null and variant_refs is null and product_refs is null and (select count(*) from candidates)>48),
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(entry order by name,id) from projected where id in (select id from selected)),'[]'::jsonb),
 'launchProducts',coalesce((select jsonb_agg(entry order by name,id) from projected where id in (select id from launch_ids)),'[]'::jsonb))
 from public.stores s
 cross join lateral (select v_rights state) rights
 cross join lateral (select v_theme as theme) cfg
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.submit_order(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not exists (
   select 1 from public.stores s where s.id=shop and (s.sales_mode='catalog' or (s.sales_mode='storefront' and s.checkout_delivery_mode='whatsapp'))
    and public.normalize_storefront_theme(s.published,s.sales_mode)#>>'{settings,purchaseMode}' in ('bag','both')
 ) then raise exception 'Sacola indisponível'; end if;
 return public.submit_catalog_order_internal(shop,request_key,mode,customer_name,basket);
end
$function$;

CREATE OR REPLACE FUNCTION public.submit_catalog_order_internal(shop uuid, request_key uuid, mode text, customer_name text, basket jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare existing uuid; item record; selected record; sum_cents bigint:=0; snapshot jsonb:='[]';
begin
 if not public.shop_available(shop) then raise exception 'Loja indisponível'; end if;
 if request_key is null or mode not in ('online','whatsapp') or coalesce(length(trim(customer_name)),0) not between 2 and 120
 or coalesce(jsonb_typeof(basket),'null') <> 'array' or jsonb_array_length(basket) not between 1 and 30
 then raise exception 'Pedido inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(shop::text||request_key::text,0));
 select id into existing from public.orders where store_id=shop and request_id=request_key;
 if existing is not null then return existing; end if;
 if mode is distinct from 'whatsapp' or not exists (
   select 1 from public.stores where id=shop and (sales_mode='catalog' or (sales_mode='storefront' and checkout_delivery_mode='whatsapp'))
 ) then raise exception 'Canal de pedido indisponível'; end if;
 for item in select variant_id,sum(quantity)::bigint as quantity
 from jsonb_to_recordset(basket) as entry(variant_id uuid,quantity integer) group by variant_id order by variant_id
 loop
  select v.id,v.label,v.stock,p.name,coalesce(v.price_cents,p.sale_price_cents,p.price_cents) as price into selected
  from public.variants v join public.products p on p.store_id=v.store_id and p.id=v.product_id
  where v.store_id=shop and v.id=item.variant_id and p.visible;
  if not found or item.quantity is null or item.quantity not between 1 and least(99,selected.stock)
  then raise exception 'Verifique os itens e o estoque'; end if;
  sum_cents:=sum_cents+selected.price*item.quantity;
  snapshot:=snapshot||jsonb_build_array(jsonb_build_object('variant',selected.id,'name',selected.name,'label',selected.label,'price_cents',selected.price,'quantity',item.quantity));
 end loop;
 insert into public.orders(store_id,request_id,channel,status,buyer,total_cents,items)
 values(shop,request_key,'whatsapp','requested',trim(customer_name),sum_cents,snapshot)
 returning id into existing;
 return existing;
end $function$;

CREATE OR REPLACE FUNCTION public.submit_catalog_order_v2(shop uuid, request_key uuid, customer_name text, customer_phone text, basket jsonb, checkout jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg jsonb; oid uuid; existing jsonb; total bigint; method text; fulfillment text; address jsonb; tender bigint; needs boolean; normalized jsonb; visible_price boolean; delivery_fee integer:=0;
begin
 select o.id,o.catalog_checkout into oid,existing from public.orders o where o.store_id=shop and o.request_id=request_key and o.channel='whatsapp';
 if oid is not null and existing is not null then return oid; end if;
 select public.normalize_storefront_theme(s.published,s.sales_mode) into cfg from public.stores s where s.id=shop and (s.sales_mode='catalog' or (s.sales_mode='storefront' and s.checkout_delivery_mode='whatsapp'));
 if cfg is null then raise exception 'Catálogo indisponível'; end if;
 visible_price:=coalesce((cfg#>>'{settings,showPrice}')::boolean,true);
 cfg:=coalesce(cfg#>'{settings,footer}','{}'::jsonb);
 method:=checkout->>'payment'; fulfillment:=checkout->>'fulfillment';
 if method is null or not coalesce((
 (method='pix' and (not cfg?'payments' or cfg->'payments'?'pix')) or
 (method='card' and (not cfg?'payments' or exists(select 1 from jsonb_array_elements_text(cfg->'payments') x where x<>'pix'))) or
 (method='cash' and cfg->'cashPayment'='true'::jsonb)
 ),false) then raise exception 'Selecione uma forma de pagamento disponível'; end if;
 if fulfillment is null or fulfillment not in ('delivery','pickup') or cfg->fulfillment='false'::jsonb then raise exception 'Selecione uma forma de entrega disponível'; end if;
 if fulfillment='delivery' then
 address:=jsonb_build_object('street',left(trim(coalesce(checkout#>>'{address,street}','')),160),'number',left(trim(coalesce(checkout#>>'{address,number}','')),25),'district',left(trim(coalesce(checkout#>>'{address,district}','')),100),'city',left(trim(coalesce(checkout#>>'{address,city}','')),100),'state',upper(left(trim(coalesce(checkout#>>'{address,state}','')),2)),'zip',regexp_replace(coalesce(checkout#>>'{address,zip}',''),'[^0-9]','','g'),'complement',left(trim(coalesce(checkout#>>'{address,complement}','')),160));
 if address->>'street'='' or address->>'number'='' or address->>'district'='' or address->>'city'='' or address->>'state' !~ '^(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)$' or (address->>'zip'<>'' and address->>'zip' !~ '^[0-9]{8}$') then raise exception 'Preencha o endereço de entrega corretamente'; end if;
 end if;
 needs:=method='cash' and coalesce(checkout->'needs_change'='true'::jsonb,false);
 if needs then
 if coalesce(checkout->>'tender_cents','') !~ '^[0-9]{1,10}$' then raise exception 'Informe o valor em dinheiro'; end if;
 tender:=(checkout->>'tender_cents')::bigint;
 if tender<=0 then raise exception 'Informe um valor válido para troco'; end if;
 end if;
 oid:=public.submit_catalog_order(shop,request_key,customer_name,customer_phone,basket);
 select o.total_cents,o.catalog_checkout into total,existing from public.orders o where o.id=oid and o.store_id=shop and o.request_id=request_key for update;
 if existing is not null then return oid; end if;
 if fulfillment='delivery' and cfg->'chargeDelivery'='true'::jsonb then
 delivery_fee:=coalesce((cfg->>'deliveryFeeCents')::integer,0);
 end if;
 total:=total+delivery_fee;
 if needs and tender<total then raise exception 'O valor em dinheiro não pode ser menor que o pedido'; end if;
 normalized:=jsonb_strip_nulls(jsonb_build_object('delivery_fee_cents',delivery_fee,'payment',method,'fulfillment',fulfillment,'address',address,'pickup_address',case when fulfillment='pickup' then coalesce(nullif(cfg->>'pickupAddress',''),cfg->>'address') end,'needs_change',case when method='cash' then needs end,'tender_cents',tender,'change_cents',case when needs then tender-total end));
 update public.orders o set catalog_checkout=normalized, shipping_cents=delivery_fee, total_cents=total where o.id=oid and o.store_id=shop;
 return oid;
end $function$;

CREATE OR REPLACE FUNCTION public.start_storefront_checkout(shop uuid, request_key uuid, customer_name text, customer_email text, basket jsonb, selected_quote uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  -- Serialize new online orders against the merchant's mode change.
  perform 1 from public.stores s where s.id=shop and s.sales_mode='storefront'
    and s.checkout_delivery_mode is distinct from 'whatsapp' for share;
  if not found then raise exception 'Loja recebe pedidos pelo WhatsApp'; end if;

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
