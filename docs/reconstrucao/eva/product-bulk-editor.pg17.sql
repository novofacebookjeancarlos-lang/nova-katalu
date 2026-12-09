BEGIN;
-- A variation can have its own normal price. Keep it intact when a sale is
-- applied in bulk. Existing catalog and checkout price precedence is retained.
ALTER TABLE public.variants ADD COLUMN sale_price_cents integer;
ALTER TABLE public.variants ADD CONSTRAINT variants_sale_price_valid
 CHECK(sale_price_cents IS NULL OR (price_cents IS NOT NULL AND sale_price_cents>=0 AND sale_price_cents<price_cents));
CREATE FUNCTION commercial_private.reset_variant_sale_on_reprice()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
 IF NEW.price_cents IS DISTINCT FROM OLD.price_cents AND NEW.sale_price_cents IS NOT DISTINCT FROM OLD.sale_price_cents
 THEN NEW.sale_price_cents:=NULL;END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION commercial_private.reset_variant_sale_on_reprice() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER variant_reset_sale_on_reprice BEFORE UPDATE OF price_cents ON public.variants
 FOR EACH ROW EXECUTE FUNCTION commercial_private.reset_variant_sale_on_reprice();

CREATE OR REPLACE FUNCTION public.erp_export_snapshot(shop uuid, actor uuid, kind text, start_on date, end_on date, include_people boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare from_at timestamptz;to_at timestamptz; result jsonb; n bigint;
begin
 if not public.upgrade_entitlement_allowed(shop,'erp_export') or not exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null)
   then raise exception 'ERP_ACCESS'; end if;
 if kind not in ('orders','items','products','customers','finance') or start_on is null or end_on is null
   or end_on<start_on or end_on-start_on>365 or include_people is null then raise exception 'ERP_PERIOD'; end if;
 if kind='customers' and not include_people then raise exception 'ERP_CONSENT'; end if;
 from_at:=start_on::timestamp at time zone 'America/Sao_Paulo';
 to_at:=(end_on+1)::timestamp at time zone 'America/Sao_Paulo';
 if kind='orders' or kind='items' then
  select count(*) into n from public.orders where store_id=shop and created_at>=from_at and created_at<to_at;
  if n>5000 then raise exception 'ERP_LIMIT'; end if;
  if kind='orders' then
   select coalesce(jsonb_agg(jsonb_build_object('id',o.id,'code',o.order_code,'date',o.created_at,'channel',o.channel,'status',o.status,
    'confirmed',o.confirmed_at,'paid',o.paid_at,'payment_status',case when o.channel='online' then o.payment_status else null end,
    'payment',case when o.channel='whatsapp' then o.catalog_checkout->>'payment' else 'mercadopago' end,
    'subtotal',o.total_cents-o.shipping_cents+o.discount_cents,'shipping',o.shipping_cents,'discount',o.discount_cents,'total',o.total_cents,
    'buyer',case when include_people then o.buyer else null end,'phone',case when include_people then o.buyer_phone else null end,
    'email',case when include_people then o.buyer_email else null end) order by o.created_at,o.id),'[]') into result
   from public.orders o where o.store_id=shop and o.created_at>=from_at and o.created_at<to_at;
  else
   select coalesce(sum(jsonb_array_length(items)),0) into n from public.orders where store_id=shop and created_at>=from_at and created_at<to_at;
   if n>20000 then raise exception 'ERP_LIMIT'; end if;
   select coalesce(jsonb_agg(jsonb_build_object('order_id',o.id,'code',o.order_code,'date',o.created_at,'variant',line.value->>'variant',
    'name',line.value->>'name','label',line.value->>'label','quantity',(line.value->>'quantity')::integer,
    'unit_cents',(line.value->>'price_cents')::bigint,'total_cents',(line.value->>'price_cents')::bigint*(line.value->>'quantity')::integer)
    order by o.created_at,o.id,line.ordinality),'[]') into result
   from public.orders o cross join lateral jsonb_array_elements(o.items) with ordinality line(value,ordinality)
   where o.store_id=shop and o.created_at>=from_at and o.created_at<to_at;
  end if;
 elsif kind='products' then
  select count(*) into n from public.variants where store_id=shop;
  if n>20000 then raise exception 'ERP_LIMIT'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'variant_id',v.id,'name',p.name,'category',c.name,
   'label',v.label,'sku',coalesce(v.sku,p.sku),'barcode',p.barcode,'stock',v.stock,
   'price',coalesce(v.sale_price_cents,v.price_cents,p.sale_price_cents,p.price_cents),'visible',p.visible)
   order by p.name,p.id,v.label,v.id),'[]') into result
  from public.products p left join public.categories c on c.id=p.category_id and c.store_id=p.store_id
  join public.variants v on v.product_id=p.id and v.store_id=p.store_id where p.store_id=shop;
 elsif kind='customers' then
  select count(*) into n from public.customers where store_id=shop and created_at>=from_at and created_at<to_at;
  if n>10000 then raise exception 'ERP_LIMIT'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'phone',c.phone,'email',c.email,'date',c.created_at) order by c.created_at,c.id),'[]') into result
  from public.customers c where c.store_id=shop and c.created_at>=from_at and c.created_at<to_at;
 else
  -- Paid storefront sales and currently confirmed catalog sales. Refund observation date is
  -- the time recorded by our webhook, not an asserted bank settlement date.
  with entries as (
    select o.id::text as ref,o.confirmed_at as at,'venda_whatsapp'::text as kind,o.total_cents as amount
    from public.orders o where o.store_id=shop and o.channel='whatsapp' and o.status='requested'
      and o.confirmed_at>=from_at and o.confirmed_at<to_at
    union all
    select o.id::text,o.paid_at,'venda_online',o.total_cents
    from public.orders o where o.store_id=shop and o.channel='online' and o.payment_status in ('paid','refunded') and o.paid_at>=from_at and o.paid_at<to_at
    union all
    select o.id::text,r.at,'estorno_online',-o.total_cents
    from public.orders o join lateral(select min(e.observed_at) as at from public.storefront_payment_events e
       where e.store_id=shop and e.order_id=o.id and e.outcome='refunded') r on true
    where o.store_id=shop and o.channel='online' and o.payment_status='refunded' and r.at>=from_at and r.at<to_at
    union all
    select e.id::text,e.paid_date::timestamp at time zone 'America/Sao_Paulo','despesa_paga',-e.amount_cents
    from public.catalog_expenses e where e.store_id=shop and e.paid_date between start_on and end_on
  ), bounded as (select * from entries e order by e.at,e.ref,e.kind limit 20001)
  select coalesce(jsonb_agg(jsonb_build_object('ref',b.ref,'date',b.at,'kind',b.kind,'amount',b.amount) order by b.at,b.ref,b.kind),'[]') into result from bounded b;
  if jsonb_array_length(result)>20000 then raise exception 'ERP_LIMIT'; end if;
 end if;
 return jsonb_build_object('kind',kind,'from',start_on,'to',end_on,'rows',result,'count',jsonb_array_length(result));
end $function$;

CREATE OR REPLACE FUNCTION public.google_feed_source(shop uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare config jsonb; result jsonb; n integer; p_count integer; photo_limit integer;
begin
 config:=public.google_feed_access(shop);
 if config is null or not coalesce((config->>'allowed')::boolean,false) then raise exception 'FEED_ACCESS'; end if;
 if config->>'host' is distinct from config->>'verifiedHost' then raise exception 'FEED_HOST'; end if;
 photo_limit:=(commercial_private.rights(shop)->'limits'->>'photos_per_product')::int;
 select count(*) into p_count from public.products where store_id=shop and visible;
 select count(*) into n from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id where v.store_id=shop and p.visible;
 if p_count>500 or n>5000 then raise exception 'FEED_LIMIT'; end if;
 select jsonb_build_object('access',config,'slug',s.slug,'name',coalesce(s.published->>'name',s.slug),
  'settings',coalesce(s.published->'settings','{}'::jsonb),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'photos',array(select a.url from unnest(media.urls) with ordinality a(url,pos) where a.url=any(p.photos) order by a.pos),
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'stock',v.stock,'price_cents',coalesce(v.sale_price_cents,v.price_cents),'regular_price_cents',v.price_cents,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'meta',
    case when m.variant_id is not null then to_jsonb(m)-'store_id'-'variant_id' else null end) order by v.id)
    from public.variants v left join public.google_feed_variant_meta m on m.variant_id=v.id and m.store_id=v.store_id
    where v.store_id=shop and v.product_id=p.id),'[]'::jsonb)) order by p.id)
    from public.products p cross join lateral (select commercial_private.public_product_photo_urls(shop,p.id,photo_limit) urls) media where p.store_id=shop and p.visible),'[]'::jsonb))
 into result from public.stores s where s.id=shop;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION public.marketplace_publication_payload(p_job uuid, p_lease uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE j public.marketplace_jobs%rowtype; result jsonb;
BEGIN
 SELECT * INTO j FROM public.marketplace_jobs WHERE id=p_job AND lease_id=p_lease AND state='processing'
 AND lease_until>clock_timestamp() AND kind='publish';
 IF NOT FOUND THEN RAISE EXCEPTION 'MARKETPLACE_LEASE_LOST'; END IF;
 IF public.marketplace_resolve_account(j.channel,j.environment,j.channel_account_id) IS DISTINCT FROM j.store_id
 THEN RAISE EXCEPTION 'MARKETPLACE_CONNECTION_DENIED'; END IF;
 IF j.resource_key !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
 THEN RAISE EXCEPTION 'MARKETPLACE_INVALID_PROVIDER_DATA'; END IF;
 SELECT jsonb_build_object('variantId',v.id,'productId',p.id,'name',p.name,'label',v.label,
  'description',p.description,'priceCents',coalesce(v.sale_price_cents,v.price_cents,p.sale_price_cents,p.price_cents),
  'photos',p.photos,'variantPhoto',v.photo,'sku',coalesce(v.sku,p.sku),'barcode',p.barcode,
  'attributes',v.attributes,'requestKey',j.job_key,'initialStock',0)
 INTO result FROM public.variants v JOIN public.products p ON p.store_id=v.store_id AND p.id=v.product_id
 WHERE v.store_id=j.store_id AND v.id=j.resource_key::uuid AND p.visible;
 IF result IS NULL THEN RAISE EXCEPTION 'MARKETPLACE_IDENTITY_MISMATCH'; END IF;
 RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.public_catalog(shop_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object('id',s.id,'slug',s.slug,'sales_mode',s.sales_mode,'theme',cfg.theme,
 'google_site_verification',s.google_site_verification,
 'categoryPhotos',coalesce((select jsonb_object_agg(c.name,c.photo) from public.categories c where c.store_id=s.id and c.photo is not null and exists(select 1 from public.products p where p.store_id=s.id and p.category_id=c.id and p.visible)),'{}'::jsonb),
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'category',c.name,'description',p.description,'photos',array(select distinct_gallery.url from (select a.url,min(a.pos) pos from unnest(p.photos) with ordinality a(url,pos) where a.url=any(media.urls) group by a.url) distinct_gallery order by distinct_gallery.pos),
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'photo',case when v.photo=any(media.urls) then v.photo else null end,'attributes',v.attributes,'stock',v.stock)
   || case when flags.show_price then jsonb_build_object('price_cents',coalesce(v.sale_price_cents,v.price_cents),'regular_price_cents',v.price_cents) else '{}'::jsonb end order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb))
   || case when flags.show_price then jsonb_build_object('price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents) else '{}'::jsonb end order by p.name,p.id)
 from public.products p left join public.categories c on c.store_id=p.store_id and c.id=p.category_id
 cross join lateral (select commercial_private.public_product_photo_urls(s.id,p.id,(rights.state->'limits'->>'photos_per_product')::int) urls) media
 where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s
 cross join lateral (select commercial_private.rights(s.id) state) rights
 cross join lateral (select public.normalize_storefront_theme(s.published,s.sales_mode) as theme) cfg
 cross join lateral (select cfg.theme#>'{settings,showPrice}' = 'true'::jsonb as show_price) flags
 where s.slug=shop_slug and public.shop_available(s.id) and (rights.state->>'allowed')::boolean is true
$function$;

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

  select * into quote from public.storefront_shipping_quotes q
    where q.id=selected_quote and q.store_id=shop and q.request_key=$2
      and q.expires_at>now() for share;
  if not found then raise exception 'Cotação de frete expirada ou inválida'; end if;
  if quote.basket <> basket then raise exception 'Carrinho foi alterado após o cálculo de frete'; end if;

  for item in select * from jsonb_to_recordset(basket)
    as line(variant_id uuid,quantity integer) order by variant_id
  loop
    select v.id,p.id product_id,p.name, v.label,
           coalesce(v.sale_price_cents,v.price_cents,p.sale_price_cents,p.price_cents) as unit,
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
   select 1 from public.stores where id=shop and sales_mode='catalog'
 ) then raise exception 'Canal de pedido indisponível'; end if;
 for item in select variant_id,sum(quantity)::bigint as quantity
 from jsonb_to_recordset(basket) as entry(variant_id uuid,quantity integer) group by variant_id order by variant_id
 loop
  select v.id,v.label,v.stock,p.name,coalesce(v.sale_price_cents,v.price_cents,p.sale_price_cents,p.price_cents) as price into selected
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

-- No new stock writer: this records only the outcome of an atomic bulk command.
CREATE TABLE commercial_private.product_bulk_receipts(
 store_id uuid NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
 operation_id uuid NOT NULL,
 actor_id uuid NOT NULL,
 request_hash text NOT NULL,
 result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(store_id,operation_id)
);
ALTER TABLE commercial_private.product_bulk_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON commercial_private.product_bulk_receipts FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION commercial_private.bulk_price_result(original integer, action text, value numeric)
RETURNS integer LANGUAGE plpgsql IMMUTABLE SET search_path='' AS $$
DECLARE result numeric;
BEGIN
 IF original IS NULL THEN RETURN NULL;END IF;
 result:=CASE action
  WHEN 'price_set' THEN value
  WHEN 'price_percent' THEN round(original*(100+value)/100)
  WHEN 'price_delta' THEN original+value
  WHEN 'discount_percent' THEN round(original*(100-value)/100)
  WHEN 'discount_amount' THEN original-value
  WHEN 'discount_price' THEN value
  WHEN 'discount_remove' THEN NULL
 END;
 IF action='discount_remove' THEN RETURN NULL;END IF;
 IF result IS NULL OR result<0 OR result>2147483647 OR
    (action IN ('discount_percent','discount_amount','discount_price') AND result>original)
 THEN RAISE EXCEPTION 'BULK_PRICE_INVALID' USING errcode='22023';END IF;
 -- Do not invent a promotion if rounding leaves the normal price unchanged.
 IF action IN ('discount_percent','discount_amount','discount_price') AND result=original THEN RETURN NULL;END IF;
 RETURN result::integer;
END $$;
REVOKE ALL ON FUNCTION commercial_private.bulk_price_result(integer,text,numeric) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.merchant_bulk_edit_products(p_store uuid,p_products uuid[],p_operation uuid,p_action text,p_values jsonb,p_apply boolean,p_preview_token text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); ids uuid[]; prior commercial_private.product_bulk_receipts%ROWTYPE;
 request_hash text; snapshot_hash text; preview_token text; result jsonb; rights jsonb;
 value_number numeric; category_value uuid; text_value text; bool_value boolean;
 w numeric; h numeric; l numeric; kg numeric; missing_only boolean:=false;
 row_product record; row_variant record; stock_group record; expected bigint; before_value jsonb; after_value jsonb;
 examples jsonb:='[]'::jsonb; affected_products integer:=0; affected_variants integer:=0;
 is_price boolean; is_discount boolean; is_stock boolean; offset_index integer;
 existing_specs uuid[]; updated_specs integer:=0; inserted_specs integer:=0;
BEGIN
 IF p_store IS NULL OR actor IS NULL OR p_operation IS NULL OR p_apply IS NULL
 OR NOT commercial_private.owner_verified(p_store,actor) OR NOT public.owns_store(p_store)
 OR p_products IS NULL OR cardinality(p_products) NOT BETWEEN 1 AND 2000
 OR array_position(p_products,NULL) IS NOT NULL
 OR (SELECT count(DISTINCT x) FROM unnest(p_products) x)<>cardinality(p_products)
 OR p_action IS NULL OR p_action NOT IN ('price_set','price_percent','price_delta','discount_percent','discount_amount','discount_price','discount_remove','cost_set','cost_clear','category','description','name_prefix','name_suffix','visibility','stock_set','stock_empty','stock_delta','shipping')
 OR p_values IS NULL OR jsonb_typeof(p_values)<>'object' OR octet_length(p_values::text)>20000
 THEN RAISE EXCEPTION 'BULK_REQUEST_INVALID' USING errcode='42501';END IF;
 SELECT array_agg(x ORDER BY x) INTO ids FROM unnest(p_products) x;
 request_hash:=pg_catalog.md5(jsonb_build_array(ids,p_action,p_values)::text);
 PERFORM personalized_private.lock_shop(p_store);
 PERFORM 1 FROM public.stores s WHERE s.id=p_store AND s.owner_id=actor AND s.suspended_at IS NULL FOR UPDATE;
 IF NOT FOUND OR NOT commercial_private.owner_verified(p_store,actor)
 THEN RAISE EXCEPTION 'BULK_TENANT_DENIED' USING errcode='42501';END IF;
 IF p_apply THEN
  SELECT * INTO prior FROM commercial_private.product_bulk_receipts WHERE store_id=p_store AND operation_id=p_operation;
  IF FOUND THEN
   IF prior.actor_id<>actor OR prior.request_hash<>request_hash THEN RAISE EXCEPTION 'BULK_OPERATION_CONFLICT' USING errcode='22023';END IF;
   RETURN prior.result||jsonb_build_object('reused',true);
  END IF;
 END IF;
 is_price:=p_action IN ('price_set','price_percent','price_delta');
 is_discount:=p_action IN ('discount_percent','discount_amount','discount_price','discount_remove');
 is_stock:=p_action IN ('stock_set','stock_empty','stock_delta');
 rights:=public.commercial_operational_access(p_store,CASE WHEN is_stock THEN 'catalog.stock.write' WHEN p_action='shipping' THEN 'storefront.checkout' WHEN p_action='visibility' THEN 'catalog.publish' ELSE 'catalog.product.write' END);
 IF rights->>'allowed' IS DISTINCT FROM 'true' THEN RAISE EXCEPTION 'BULK_PLAN_DENIED' USING errcode='42501';END IF;
 IF (SELECT count(*) FROM public.products p WHERE p.store_id=p_store AND p.id=ANY(ids) AND p.archived_at IS NULL)<>cardinality(ids)
 THEN RAISE EXCEPTION 'BULK_PRODUCT_SCOPE' USING errcode='42501';END IF;
 -- Always lock in the canonical tenant -> products -> variations order.
 PERFORM 1 FROM public.products p WHERE p.store_id=p_store AND p.id=ANY(ids) ORDER BY p.id FOR UPDATE;
 IF is_price OR is_discount OR is_stock THEN
  IF (SELECT count(*) FROM public.variants v WHERE v.store_id=p_store AND v.product_id=ANY(ids))>10000
  THEN RAISE EXCEPTION 'BULK_TOO_MANY_VARIANTS' USING errcode='22023';END IF;
  PERFORM 1 FROM public.variants v WHERE v.store_id=p_store AND v.product_id=ANY(ids) ORDER BY v.id FOR UPDATE;
 END IF;
 IF p_action IN ('price_set','price_percent','price_delta','discount_percent','discount_amount','discount_price','cost_set','stock_set','stock_empty','stock_delta') THEN
  IF jsonb_typeof(p_values->'value') IS DISTINCT FROM 'number' OR p_values-'value'<>'{}'::jsonb THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
  value_number:=(p_values->>'value')::numeric;
  IF p_action IN ('price_percent','discount_percent') THEN
   IF value_number<>round(value_number,2) OR value_number=0
      OR (p_action='discount_percent' AND value_number NOT BETWEEN 0.01 AND 100)
      OR (p_action='price_percent' AND value_number NOT BETWEEN -100 AND 10000)
   THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
  ELSIF value_number<>trunc(value_number) OR abs(value_number)>2147483647 OR
    (p_action NOT IN ('price_delta','stock_delta') AND value_number<0) OR
    (p_action IN ('price_delta','stock_delta','discount_amount') AND value_number=0)
  THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
 ELSIF p_action='category' THEN
  IF NOT (p_values ? 'categoryId') OR p_values-'categoryId'<>'{}'::jsonb OR jsonb_typeof(p_values->'categoryId') NOT IN ('string','null') THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
  category_value:=(p_values->>'categoryId')::uuid;
  IF category_value IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.categories c WHERE c.store_id=p_store AND c.id=category_value) THEN RAISE EXCEPTION 'BULK_CATEGORY_SCOPE' USING errcode='42501';END IF;
 ELSIF p_action IN ('description','name_prefix','name_suffix') THEN
  IF jsonb_typeof(p_values->'text') IS DISTINCT FROM 'string' OR p_values-'text'<>'{}'::jsonb THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
  text_value:=p_values->>'text';
  IF length(text_value)>(CASE WHEN p_action='description' THEN 10000 ELSE 120 END) OR (p_action<>'description' AND length(trim(text_value))=0)
  THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
 ELSIF p_action='visibility' THEN
  IF jsonb_typeof(p_values->'visible') IS DISTINCT FROM 'boolean' OR p_values-'visible'<>'{}'::jsonb THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
  bool_value:=(p_values->>'visible')::boolean;
 ELSIF p_action='shipping' THEN
  IF NOT (p_values ?& ARRAY['width_cm','height_cm','length_cm','weight_kg','missingOnly'])
  OR p_values-ARRAY['width_cm','height_cm','length_cm','weight_kg','missingOnly']<>'{}'::jsonb
  OR jsonb_typeof(p_values->'width_cm') IS DISTINCT FROM 'number' OR jsonb_typeof(p_values->'height_cm') IS DISTINCT FROM 'number'
  OR jsonb_typeof(p_values->'length_cm') IS DISTINCT FROM 'number' OR jsonb_typeof(p_values->'weight_kg') IS DISTINCT FROM 'number'
  OR jsonb_typeof(p_values->'missingOnly') IS DISTINCT FROM 'boolean'
  THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
  w:=(p_values->>'width_cm')::numeric;h:=(p_values->>'height_cm')::numeric;l:=(p_values->>'length_cm')::numeric;kg:=(p_values->>'weight_kg')::numeric;
  missing_only:=(p_values->>'missingOnly')::boolean;
  PERFORM 1 FROM public.storefront_shipping_products s WHERE s.store_id=p_store AND s.product_id=ANY(ids) ORDER BY s.product_id FOR UPDATE;
  SELECT coalesce(array_agg(s.product_id),ARRAY[]::uuid[]) INTO existing_specs FROM public.storefront_shipping_products s WHERE s.store_id=p_store AND s.product_id=ANY(ids);
  IF w NOT BETWEEN 1 AND 1000 OR h NOT BETWEEN 1 AND 1000 OR l NOT BETWEEN 1 AND 1000 OR kg NOT BETWEEN 0.001 AND 1000
  OR w<>round(w,2) OR h<>round(h,2) OR l<>round(l,2) OR kg<>round(kg,3)
  THEN RAISE EXCEPTION 'BULK_DIMENSION_INVALID' USING errcode='22023';END IF;
 ELSE
  IF p_values<>'{}'::jsonb THEN RAISE EXCEPTION 'BULK_VALUE_INVALID' USING errcode='22023';END IF;
 END IF;
 -- Snapshot only the selected tenant rows. A changed stock, price, category or
 -- package invalidates the preview instead of overwriting a concurrent edit.
 SELECT pg_catalog.md5(coalesce(jsonb_agg(jsonb_build_array(p.id,p.name,p.description,p.price_cents,p.sale_price_cents,p.cost_cents,p.category_id,p.visible,
   CASE WHEN p_action='shipping' THEN to_jsonb(s) ELSE NULL END) ORDER BY p.id),'[]'::jsonb)::text)
 INTO snapshot_hash FROM public.products p LEFT JOIN public.storefront_shipping_products s ON s.store_id=p.store_id AND s.product_id=p.id
 WHERE p.store_id=p_store AND p.id=ANY(ids);
 IF is_price OR is_discount OR is_stock THEN
  SELECT pg_catalog.md5(snapshot_hash||coalesce(jsonb_agg(jsonb_build_array(v.id,v.product_id,v.price_cents,v.sale_price_cents,v.stock,v.safety_stock) ORDER BY v.id),'[]'::jsonb)::text)
  INTO snapshot_hash FROM public.variants v WHERE v.store_id=p_store AND v.product_id=ANY(ids);
 END IF;
 preview_token:=pg_catalog.md5(request_hash||snapshot_hash);
 IF p_apply AND p_preview_token IS DISTINCT FROM preview_token THEN RAISE EXCEPTION 'BULK_PREVIEW_STALE' USING errcode='40001';END IF;
 FOR row_product IN SELECT p.*,s.product_id AS spec_id,s.width_cm,s.height_cm,s.length_cm,s.weight_kg
 FROM public.products p LEFT JOIN public.storefront_shipping_products s ON s.store_id=p.store_id AND s.product_id=p.id
 WHERE p.store_id=p_store AND p.id=ANY(ids) ORDER BY p.name,p.id
 LOOP
  IF is_stock THEN CONTINUE;END IF;
  IF p_action='shipping' AND missing_only AND row_product.spec_id IS NOT NULL THEN CONTINUE;END IF;
  IF is_price THEN
   before_value:=to_jsonb(row_product.price_cents);after_value:=to_jsonb(commercial_private.bulk_price_result(row_product.price_cents,p_action,value_number));
  ELSIF is_discount THEN
   before_value:=to_jsonb(coalesce(row_product.sale_price_cents,row_product.price_cents));
   after_value:=to_jsonb(coalesce(commercial_private.bulk_price_result(row_product.price_cents,p_action,value_number),row_product.price_cents));
  ELSIF p_action IN ('cost_set','cost_clear') THEN before_value:=to_jsonb(row_product.cost_cents);after_value:=CASE WHEN p_action='cost_clear' THEN NULL ELSE to_jsonb(value_number) END;
  ELSIF p_action='category' THEN before_value:=to_jsonb(row_product.category_id);after_value:=to_jsonb(category_value);
  ELSIF p_action='description' THEN before_value:=to_jsonb(left(row_product.description,80));after_value:=to_jsonb(left(text_value,80));
  ELSIF p_action IN ('name_prefix','name_suffix') THEN
   before_value:=to_jsonb(row_product.name);after_value:=to_jsonb(CASE WHEN p_action='name_prefix' THEN text_value||row_product.name ELSE row_product.name||text_value END);
   IF length(after_value#>>'{}')>120 THEN RAISE EXCEPTION 'BULK_NAME_TOO_LONG' USING errcode='22023';END IF;
  ELSIF p_action='visibility' THEN before_value:=to_jsonb(row_product.visible);after_value:=to_jsonb(bool_value);
  ELSE
   before_value:=CASE WHEN row_product.spec_id IS NULL THEN NULL ELSE jsonb_build_array(row_product.width_cm,row_product.height_cm,row_product.length_cm,row_product.weight_kg) END;
   after_value:=jsonb_build_array(w,h,l,kg);
  END IF;
  affected_products:=affected_products+1;
  IF jsonb_array_length(examples)<5 THEN examples:=examples||jsonb_build_array(jsonb_build_object('name',row_product.name,'before',before_value,'after',after_value));END IF;
 END LOOP;
 IF is_price OR is_discount OR is_stock THEN
  FOR row_variant IN SELECT v.*,p.name AS product_name FROM public.variants v JOIN public.products p ON p.id=v.product_id AND p.store_id=v.store_id
   WHERE v.store_id=p_store AND v.product_id=ANY(ids) ORDER BY p.name,v.label,v.id
  LOOP
   IF is_stock THEN
    IF p_action='stock_empty' AND row_variant.stock<>0 THEN CONTINUE;END IF;
    expected:=CASE WHEN p_action='stock_delta' THEN row_variant.stock::bigint+value_number::bigint ELSE value_number::bigint END;
    IF expected= row_variant.stock THEN CONTINUE;END IF;
    IF expected<0 OR expected>2147483647 OR expected<row_variant.safety_stock+(SELECT coalesce(sum(r.quantity),0) FROM public.storefront_stock_reservations r WHERE r.store_id=p_store AND r.variant_id=row_variant.id AND r.consumed_at IS NULL AND r.released_at IS NULL AND r.held_until>clock_timestamp())
    THEN RAISE EXCEPTION 'BULK_STOCK_RESERVED_OR_INVALID' USING errcode='22023';END IF;
    before_value:=to_jsonb(row_variant.stock);after_value:=to_jsonb(expected);
   ELSE
    IF row_variant.price_cents IS NULL THEN CONTINUE;END IF;
    before_value:=to_jsonb(CASE WHEN is_discount THEN coalesce(row_variant.sale_price_cents,row_variant.price_cents) ELSE row_variant.price_cents END);
    after_value:=to_jsonb(coalesce(commercial_private.bulk_price_result(row_variant.price_cents,p_action,value_number),row_variant.price_cents));
   END IF;
   affected_variants:=affected_variants+1;
   IF jsonb_array_length(examples)<8 THEN examples:=examples||jsonb_build_array(jsonb_build_object('name',row_variant.product_name||' · '||row_variant.label,'before',before_value,'after',after_value));END IF;
  END LOOP;
 END IF;
 IF is_stock THEN SELECT count(DISTINCT v.product_id) INTO affected_products FROM public.variants v WHERE v.store_id=p_store AND v.product_id=ANY(ids) AND (p_action<>'stock_empty' OR v.stock=0) AND (CASE WHEN p_action='stock_delta' THEN v.stock::bigint+value_number::bigint ELSE value_number::bigint END)<>v.stock;END IF;
 result:=jsonb_build_object('selectedProducts',cardinality(ids),'affectedProducts',affected_products,'affectedVariants',affected_variants,'examples',examples,'token',preview_token,'applied',p_apply,'reused',false);
 IF NOT p_apply THEN RETURN result;END IF;
 IF is_stock THEN
  FOR stock_group IN
   WITH lines AS (SELECT v.id,((CASE WHEN p_action='stock_delta' THEN v.stock::bigint+value_number::bigint ELSE value_number::bigint END)-v.stock)::integer AS delta
    FROM public.variants v WHERE v.store_id=p_store AND v.product_id=ANY(ids) AND (p_action<>'stock_empty' OR v.stock=0)),
   numbered AS (SELECT id,delta,(row_number() OVER(ORDER BY id)-1)/500 AS batch FROM lines WHERE delta<>0)
   SELECT batch,jsonb_agg(jsonb_build_object('variant_id',id,'quantity',delta) ORDER BY id) AS lines FROM numbered GROUP BY batch ORDER BY batch
  LOOP
   IF public.commerce_apply_stock_operation(p_store,'online','bulk:'||p_operation::text||':'||stock_group.batch::text,'adjust',stock_group.lines)<>'applied'
   THEN RAISE EXCEPTION 'BULK_STOCK_RESERVED_OR_INVALID' USING errcode='22023';END IF;
  END LOOP;
 ELSIF is_price THEN
  UPDATE public.products p SET price_cents=commercial_private.bulk_price_result(p.price_cents,p_action,value_number),sale_price_cents=NULL WHERE p.store_id=p_store AND p.id=ANY(ids);
  UPDATE public.variants v SET price_cents=commercial_private.bulk_price_result(v.price_cents,p_action,value_number),sale_price_cents=NULL WHERE v.store_id=p_store AND v.product_id=ANY(ids) AND v.price_cents IS NOT NULL;
 ELSIF is_discount THEN
  UPDATE public.products p SET sale_price_cents=commercial_private.bulk_price_result(p.price_cents,p_action,value_number) WHERE p.store_id=p_store AND p.id=ANY(ids);
  UPDATE public.variants v SET sale_price_cents=commercial_private.bulk_price_result(v.price_cents,p_action,value_number) WHERE v.store_id=p_store AND v.product_id=ANY(ids);
 ELSIF p_action='shipping' THEN
  IF NOT missing_only THEN
   UPDATE public.storefront_shipping_products s SET width_cm=w,height_cm=h,length_cm=l,weight_kg=kg
    WHERE s.store_id=p_store AND s.product_id=ANY(existing_specs);
   GET DIAGNOSTICS updated_specs=ROW_COUNT;
  END IF;
  INSERT INTO public.storefront_shipping_products(store_id,product_id,width_cm,height_cm,length_cm,weight_kg)
   SELECT p_store,x,w,h,l,kg FROM unnest(ids) x WHERE NOT(x=ANY(existing_specs))
   ON CONFLICT(store_id,product_id) DO NOTHING;
  GET DIAGNOSTICS inserted_specs=ROW_COUNT;
  IF updated_specs+inserted_specs<>affected_products THEN RAISE EXCEPTION 'BULK_PREVIEW_STALE' USING errcode='40001';END IF;
 ELSIF p_action='visibility' THEN
  FOR offset_index IN 1..cardinality(ids) BY 100 LOOP
   PERFORM public.commercial_set_product_visibility(p_store,actor,ids[offset_index:least(offset_index+99,cardinality(ids))],bool_value);
  END LOOP;
 ELSE
  UPDATE public.products p SET
    cost_cents=CASE WHEN p_action='cost_set' THEN value_number::integer WHEN p_action='cost_clear' THEN NULL ELSE p.cost_cents END,
    category_id=CASE WHEN p_action='category' THEN category_value ELSE p.category_id END,
    description=CASE WHEN p_action='description' THEN text_value ELSE p.description END,
    name=CASE WHEN p_action='name_prefix' THEN text_value||p.name WHEN p_action='name_suffix' THEN p.name||text_value ELSE p.name END
  WHERE p.store_id=p_store AND p.id=ANY(ids);
 END IF;
 INSERT INTO commercial_private.product_bulk_receipts(store_id,operation_id,actor_id,request_hash,result) VALUES(p_store,p_operation,actor,request_hash,result);
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.merchant_bulk_edit_products(uuid,uuid[],uuid,text,jsonb,boolean,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.merchant_bulk_edit_products(uuid,uuid[],uuid,text,jsonb,boolean,text) TO authenticated;
COMMIT;
