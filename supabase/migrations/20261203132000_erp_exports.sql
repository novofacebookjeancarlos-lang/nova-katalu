-- ERP/contador: snapshot transacional, sem acesso direto pelo navegador.
-- Relatório gerencial; não emite documentos fiscais nem inventa método de pagamento.
create function public.erp_export_snapshot(shop uuid,actor uuid,kind text,start_on date,end_on date,include_people boolean)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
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
   'price',coalesce(v.price_cents,p.sale_price_cents,p.price_cents),'visible',p.visible)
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
end $$;
revoke all on function public.erp_export_snapshot(uuid,uuid,text,date,date,boolean) from public,anon,authenticated;
grant execute on function public.erp_export_snapshot(uuid,uuid,text,date,date,boolean) to service_role;
