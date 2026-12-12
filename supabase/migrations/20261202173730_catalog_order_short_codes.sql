alter table public.orders add column if not exists order_code text;
create sequence if not exists public.catalog_order_code_seq as bigint minvalue 0 maxvalue 1757599999 start with 12345678 no cycle;
revoke all on sequence public.catalog_order_code_seq from public,anon,authenticated;
create or replace function public.next_catalog_order_code() returns text language plpgsql volatile security definer set search_path='' as $$
declare n bigint:=nextval('public.catalog_order_code_seq'::regclass); k bigint:=n/100000;
begin return chr(65+(k/676)::integer)||chr(65+((k/26)%26)::integer)||chr(65+(k%26)::integer)||lpad((n%100000)::text,5,'0'); end $$;
revoke all on function public.next_catalog_order_code() from public,anon,authenticated;
create or replace function public.assign_catalog_order_code() returns trigger language plpgsql security definer set search_path='' as $$
begin if new.channel='whatsapp' then new.order_code:=public.next_catalog_order_code(); end if; return new; end $$;
revoke all on function public.assign_catalog_order_code() from public,anon,authenticated;
drop trigger if exists catalog_order_code on public.orders;
create trigger catalog_order_code before insert on public.orders for each row execute function public.assign_catalog_order_code();
update public.orders set order_code=public.next_catalog_order_code() where channel='whatsapp' and order_code is null;
create unique index if not exists orders_catalog_code_unique on public.orders(order_code) where order_code is not null;
create or replace function public.catalog_order_receipt(shop uuid,order_id uuid,request_key uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',o.order_code,'buyer',o.buyer,'phone',o.buyer_phone,'total_cents',o.total_cents,'items',o.items)
 from public.orders o where o.store_id=shop and o.id=order_id and o.request_id=request_key and o.channel='whatsapp'
$$;
revoke all on function public.catalog_order_receipt(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.catalog_order_receipt(uuid,uuid,uuid) to anon,authenticated;
;
