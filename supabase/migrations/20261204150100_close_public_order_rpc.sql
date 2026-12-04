-- Apply after the Worker with /api/storefront/catalog-order is serving traffic.
revoke execute on function public.submit_order(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
revoke execute on function public.submit_catalog_order(uuid,uuid,text,text,jsonb) from public,anon,authenticated;
revoke execute on function public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb) from public,anon,authenticated;
