
alter table public.orders add column if not exists catalog_checkout jsonb;
do $m$ declare d text; begin
 d:=pg_get_functiondef('public.normalize_storefront_footer(jsonb)'::regprocedure);
 if position('''cashPayment''' in d)=0 then
 execute replace(d,'''style'',case', E'''cashPayment'',case when jsonb_typeof(value->''cashPayment'')=''boolean'' then value->''cashPayment'' end,\n    ''delivery'',case when jsonb_typeof(value->''delivery'')=''boolean'' then value->''delivery'' end,\n    ''pickup'',case when jsonb_typeof(value->''pickup'')=''boolean'' then value->''pickup'' end,\n    ''pickupAddress'',case when jsonb_typeof(value->''pickupAddress'')=''string'' then left(value->>''pickupAddress'',500) end,\n    ''style'',case');
 end if;
end $m$;
create or replace function public.submit_catalog_order_v2(shop uuid, request_key uuid, customer_name text, customer_phone text, basket jsonb, checkout jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare cfg jsonb; oid uuid; existing jsonb; total bigint; method text; fulfillment text; address jsonb; tender bigint; needs boolean; normalized jsonb; visible_price boolean;
begin
 select o.id,o.catalog_checkout into oid,existing from public.orders o where o.store_id=shop and o.request_id=request_key and o.channel='whatsapp';
 if oid is not null and existing is not null then return oid; end if;
 select public.normalize_storefront_theme(s.published,s.sales_mode) into cfg from public.stores s where s.id=shop and s.sales_mode='catalog';
 if cfg is null then raise exception 'Catálogo indisponível'; end if;
 visible_price:=coalesce((cfg#>>'{settings,showPrice}')::boolean,true);
 cfg:=coalesce(cfg#>'{settings,footer}','{}'::jsonb);
 method:=checkout->>'payment'; fulfillment:=checkout->>'fulfillment';
 if method is null or not (
 (method='pix' and (not cfg?'payments' or cfg->'payments'?'pix')) or
 (method='card' and (not cfg?'payments' or exists(select 1 from jsonb_array_elements_text(cfg->'payments') x where x<>'pix'))) or
 (method='cash' and cfg->'cashPayment'='true'::jsonb)
 ) then raise exception 'Selecione uma forma de pagamento disponível'; end if;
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
 if needs and tender<total then raise exception 'O valor em dinheiro não pode ser menor que o pedido'; end if;
 normalized:=jsonb_strip_nulls(jsonb_build_object('payment',method,'fulfillment',fulfillment,'address',address,'pickup_address',case when fulfillment='pickup' then coalesce(nullif(cfg->>'pickupAddress',''),cfg->>'address') end,'needs_change',case when method='cash' then needs end,'tender_cents',tender,'change_cents',case when needs then tender-total end));
 update public.orders o set catalog_checkout=normalized where o.id=oid and o.store_id=shop;
 return oid;
end $$;
revoke all on function public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb) to anon,authenticated;
create or replace function public.catalog_order_receipt(shop uuid,order_id uuid,request_key uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',o.order_code,'buyer',o.buyer,'phone',o.buyer_phone,'total_cents',o.total_cents,'items',o.items,'checkout',o.catalog_checkout)
 from public.orders o where o.store_id=shop and o.id=order_id and o.request_id=request_key and o.channel='whatsapp'
$$;
;
