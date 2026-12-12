-- PED-06, SEG-07, SEG-08. Existing clients keep working until the release activates the RPC cutover.
alter table public.storefront_rate_events drop constraint storefront_rate_events_action_check;
alter table public.storefront_rate_events add constraint storefront_rate_events_action_check
 check(action in ('quote','checkout','catalog'));

create or replace function public.consume_storefront_rate_limit(ip_digest text, operation text)
returns boolean language plpgsql security definer set search_path='' as $$
declare amount integer; allowed integer;
begin
 if ip_digest is null or ip_digest !~ '^[0-9a-f]{64}$' or operation is null
    or operation not in ('quote','checkout','catalog') then raise exception 'Limite inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(ip_digest||operation,0));
 allowed := case operation when 'checkout' then 10 else 30 end;
 select count(*) into amount from public.storefront_rate_events
  where key_hash=ip_digest and action=operation and created_at>now()-interval '10 minutes';
 if amount>=allowed then return false; end if;
 insert into public.storefront_rate_events(key_hash,action) values(ip_digest,operation);
 return true;
end $$;

grant execute on function public.submit_catalog_order_v2(uuid,uuid,text,text,jsonb,jsonb) to service_role;

create or replace function public.catalog_order_receipt(shop uuid,order_id uuid,request_key uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('code',o.order_code,'buyer',o.buyer,'phone',o.buyer_phone)
 || case when flags.show_price then
   jsonb_build_object('total_cents',o.total_cents,'items',o.items,'checkout',o.catalog_checkout)
 else jsonb_build_object('items',(
   select coalesce(jsonb_agg(item-'price_cents' order by position),'[]'::jsonb)
   from jsonb_array_elements(o.items) with ordinality as lines(item,position)
 ),'checkout',o.catalog_checkout-'change_cents') end
 from public.orders o join public.stores s on s.id=o.store_id
 cross join lateral (
   select coalesce((public.normalize_storefront_theme(s.published,s.sales_mode)#>>'{settings,showPrice}')::boolean,false) as show_price
 ) flags
 where o.store_id=shop and o.id=order_id and o.request_id=request_key and o.channel='whatsapp'
$$;

create table control_private.media_upload_usage(
 store_id uuid primary key,
 window_start timestamptz not null,
 attempts integer not null,
 quota_month date not null,
 accepted_bytes bigint not null
);
alter table control_private.media_upload_usage enable row level security;
revoke all on control_private.media_upload_usage from public,anon,authenticated,service_role;

create function public.reserve_media_upload(shop uuid, bytes integer)
returns boolean language plpgsql security definer set search_path='' as $$
declare current_time_utc timestamptz:=now();
 window_at timestamptz:=date_bin(interval '10 minutes',current_time_utc,'2000-01-01 UTC'::timestamptz);
 month_at date:=date_trunc('month',current_time_utc at time zone 'UTC')::date;
 usage control_private.media_upload_usage%rowtype;
begin
 if shop is null or bytes is null or bytes not between 1 and 5242880 then return false;end if;
 insert into control_private.media_upload_usage values(shop,window_at,0,month_at,0)
  on conflict(store_id) do nothing;
 select * into usage from control_private.media_upload_usage where store_id=shop for update;
 if window_at>usage.window_start then usage.attempts:=0;end if;
 if month_at>usage.quota_month then usage.accepted_bytes:=0;end if;
 if usage.attempts>=300 or usage.accepted_bytes+bytes>5368709120 then return false;end if;
 update control_private.media_upload_usage set
  window_start=greatest(window_at,usage.window_start),attempts=usage.attempts+1,
  quota_month=greatest(month_at,usage.quota_month),accepted_bytes=usage.accepted_bytes+bytes
 where store_id=shop;
 return true;
end $$;
revoke all on function public.reserve_media_upload(uuid,integer) from public,anon,authenticated;
grant execute on function public.reserve_media_upload(uuid,integer) to service_role;

-- SEG-12. Signup credit is disposable only while its full balance is intact. All other FKs and shop media remain protected.
create or replace function public.control_delete_preview(target uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare s public.stores%rowtype; blockers jsonb;
 ignored text[]:=array['public.stores','public.store_members','control_private.account_blocks','control_private.code_attempts'];
begin
 perform public.control_assert_account(target,false);
 select * into s from public.stores x where x.owner_id=target;
 if exists(select 1 from public.ai_trial_grants g where g.owner_id=target and g.remaining_units=g.grant_units) then
  ignored:=array_append(ignored,'public.ai_trial_grants');
 end if;
 blockers:=control_private.deletion_dependencies('auth.users'::regclass,target,ignored);
 if s.id is not null then
  blockers:=blockers||control_private.deletion_dependencies('public.stores'::regclass,s.id,array['public.store_members']);
  if s.published is not null then blockers:=blockers||jsonb_build_array(jsonb_build_object('relation','Loja publicada','count',1));end if;
  if coalesce(s.draft::text,'') like '%/api/media%' or coalesce(s.draft::text,'') like '%vitrina-media/%' then blockers:=blockers||jsonb_build_array(jsonb_build_object('relation','Mídia vinculada ao rascunho','count',1));end if;
 end if;
 return jsonb_build_object('allowed',jsonb_array_length(blockers)=0,'store_id',s.id,'slug',s.slug,'blockers',blockers);
end $$;
