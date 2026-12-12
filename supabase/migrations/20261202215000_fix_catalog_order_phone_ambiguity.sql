CREATE OR REPLACE FUNCTION public.submit_catalog_order(shop uuid, request_key uuid, customer_name text, customer_phone text, basket jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare normalized_phone text; oid uuid; cid uuid; saved_phone text;
begin
 normalized_phone:=regexp_replace(coalesce(customer_phone,''),'[^0-9]','','g');
 if length(normalized_phone) in (10,11) then normalized_phone:='55'||normalized_phone; end if;
 if normalized_phone !~ '^[0-9]{12,15}$' or length(trim(coalesce(customer_name,''))) not between 2 and 120 then
   raise exception 'Informe nome e WhatsApp válido com DDD';
 end if;
 -- Existing public entry point validates the catalog, available stock and request id.
 oid:=public.submit_order(shop,request_key,'whatsapp',customer_name,basket);
 select o.buyer_phone into saved_phone from public.orders o where o.id=oid and o.store_id=shop for update;
 if saved_phone is not null then return oid; end if;
 perform pg_advisory_xact_lock(hashtextextended(shop::text||':'||normalized_phone,1));
 select c.id into cid from public.customers c where c.store_id=shop and
   (c.phone=normalized_phone or (left(normalized_phone,2)='55' and length(normalized_phone) in (12,13) and c.phone=substr(normalized_phone,3)))
 order by (c.phone=normalized_phone) desc,c.created_at,c.id limit 1;
 if cid is null then
   insert into public.customers(store_id,name,phone) values(shop,trim(customer_name),normalized_phone)
   on conflict(store_id,phone) do update set phone=excluded.phone returning id into cid;
 end if;
 update public.orders o set customer_id=cid,buyer_phone=normalized_phone where o.id=oid and o.store_id=shop and o.channel='whatsapp';
 return oid;
end $function$
;
