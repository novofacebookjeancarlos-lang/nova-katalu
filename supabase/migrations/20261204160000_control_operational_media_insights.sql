-- SEG-12: only aggregate outcomes, with no request identity or payload.
create table control_private.operation_outcomes (
 bucket timestamptz not null,
 operation text not null check(operation in ('catalog_order','storefront_checkout','shipping_quote','asaas_webhook','mercadopago_webhook')),
 outcome text not null check(outcome in ('rejected','limited','error')),
 total bigint not null default 1,
 primary key(bucket,operation,outcome)
);
alter table control_private.operation_outcomes enable row level security;
revoke all on control_private.operation_outcomes from public,anon,authenticated,service_role;

create function public.record_control_outcome(operation_name text,outcome_name text)
returns void language plpgsql security definer set search_path='' as $$
declare bucket_at timestamptz:=date_bin(interval '1 hour',now(),'2000-01-01 UTC'::timestamptz);
begin
 insert into control_private.operation_outcomes values(bucket_at,operation_name,outcome_name,1)
 on conflict(bucket,operation,outcome) do nothing;
 if found then
  delete from control_private.operation_outcomes where bucket<bucket_at-interval '7 days';
 else
  update control_private.operation_outcomes set total=total+1
  where bucket=bucket_at and operation=operation_name and outcome=outcome_name;
 end if;
end $$;
revoke all on function public.record_control_outcome(text,text) from public,anon,authenticated;
grant execute on function public.record_control_outcome(text,text) to service_role;

create function public.control_operation_alerts() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare month_at date:=date_trunc('month',now() at time zone 'UTC')::date;
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 return jsonb_build_object(
  'outcomes',coalesce((
   select jsonb_agg(to_jsonb(row)) from (
    select operation,outcome,sum(total) as count from control_private.operation_outcomes
    where bucket>=date_bin(interval '1 hour',now(),'2000-01-01 UTC'::timestamptz)-interval '23 hours'
    group by operation,outcome
   ) row
  ),'[]'::jsonb),
  'quotaWarningCount',(
   select count(*) from control_private.media_upload_usage u join public.stores s on s.id=u.store_id
   where u.quota_month=month_at and u.accepted_bytes>=4294967296
  ),
  'quotaWarnings',coalesce((
   select jsonb_agg(to_jsonb(row) order by row.bytes desc,row.slug) from (
    select s.id,s.slug,u.accepted_bytes as bytes
    from control_private.media_upload_usage u join public.stores s on s.id=u.store_id
    where u.quota_month=month_at and u.accepted_bytes>=4294967296
    order by u.accepted_bytes desc,s.slug limit 100
   ) row
  ),'[]'::jsonb),
  'monthlyQuotaBytes',5368709120
 );
end $$;
revoke all on function public.control_operation_alerts() from public,anon;
grant execute on function public.control_operation_alerts() to authenticated;

-- SEG-02: compare keys with persisted product/category media and both store themes.
create function public.control_r2_matches(object_keys text[])
returns table(object_key text) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 if coalesce(cardinality(object_keys),0)>1000 then raise exception 'Limite de consulta';end if;
 return query
 with keys as materialized (
  select distinct k as key,split_part(k,'/',2)::uuid as shop
  from unnest(object_keys) as input(k)
  where k ~ '^vitrina-media/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(product|logo)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|png|webp|avif)$'
 ), shops as (select distinct shop from keys),
 sources as (
  select p.store_id,unnest(p.photos) as source from shops j join public.products p on p.store_id=j.shop
  union all select v.store_id,v.photo from shops j join public.variants v on v.store_id=j.shop where v.photo is not null
  union all select c.store_id,c.photo from shops j join public.categories c on c.store_id=j.shop where c.photo is not null
  union all select s.id,concat_ws(' ',s.draft::text,s.published::text) from shops j join public.stores s on s.id=j.shop
 ), refs as (
  select distinct source.store_id,lower(regexp_replace(m[1],'%2f','/','gi')) as key
  from sources source
  cross join lateral regexp_matches(source.source,'(vitrina-media(/|%2f)[0-9a-f-]{36}(/|%2f)(product|logo)(/|%2f)[0-9a-f-]{36}\.(jpg|png|webp|avif))','gi') m
 )
 select k.key from keys k join refs r on r.key=k.key and r.store_id=k.shop;
end $$;
revoke all on function public.control_r2_matches(text[]) from public,anon;
grant execute on function public.control_r2_matches(text[]) to authenticated;
