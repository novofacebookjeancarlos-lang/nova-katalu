-- Read-only financial reporting. No raw prompts, buyer records or provider credentials.
create function public.ai_financial_report(start_on date,end_on date,filter_shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with filtered as (
 select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t
 where (filter_shop is null or t.store_id=filter_shop)
 and (start_on is null or t.created_at>=start_on::timestamp at time zone 'America/Sao_Paulo')
 and (end_on is null or t.created_at<(end_on+1)::timestamp at time zone 'America/Sao_Paulo')
 ), totals as (
 select coalesce(sum(measured) filter(where state<>'reserved'),0) as cost_nano_usd,
 coalesce(sum(case when state='complete' then case when reserved_credits>0 then paid_credits else charge_cents*10 end else 0 end),0) as paid_credits,
 coalesce(sum(free_credits),0) as free_credits,
 count(*) filter(where state<>'reserved' and measured is null and (state='complete' or model is not null)) as unknown_costs,
 count(*) filter(where metering_review) as review_count,
 coalesce(sum(case when coalesce(usage->>'input_tokens','')~'^[0-9]{1,8}$' then (usage->>'input_tokens')::bigint else 0 end),0) as input_tokens,
 coalesce(sum(case when coalesce(usage->>'output_tokens','')~'^[0-9]{1,8}$' then (usage->>'output_tokens')::bigint else 0 end),0) as output_tokens
 from filtered
 ), topup_rows as (
 select t.id,t.store_id,t.amount_cents,t.state,t.created_at,t.credited_at
 from public.ai_topups t where (filter_shop is null or t.store_id=filter_shop)
 and (start_on is null or coalesce(t.credited_at,t.created_at)>=start_on::timestamp at time zone 'America/Sao_Paulo')
 and (end_on is null or coalesce(t.credited_at,t.created_at)<(end_on+1)::timestamp at time zone 'America/Sao_Paulo')
 ), rank_rows as (
 select f.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,
 count(*) filter(where f.state='complete') as completed,
 coalesce(sum(f.measured) filter(where f.state<>'reserved'),0) as cost_nano_usd,
 coalesce(sum(case when f.state='complete' then case when f.reserved_credits>0 then f.paid_credits else f.charge_cents*10 end else 0 end),0) as paid_credits,
 coalesce(sum(f.free_credits),0) as free_credits
 from filtered f join public.stores s on s.id=f.store_id group by f.store_id,s.draft,s.slug
 order by cost_nano_usd desc,f.store_id limit 25
 ), recent as (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.state='complete' then case when t.reserved_credits>0 then t.paid_credits else t.charge_cents*10 end else 0 end as paid_credits,
 t.free_credits,t.metering_review,t.measured as cost_nano_usd,
 case when t.mode='studio' then t.purpose when t.proposal->>'action' in ('create_product','create_category','update_product','adjust_stock','confirm_order','cancel_order') then t.proposal->>'action' else 'chat' end as operation,
 t.applied_at is not null as applied
 from filtered t join public.stores s on s.id=t.store_id order by t.created_at desc,t.id desc limit 100
 )
 select jsonb_build_object(
 'summary',to_jsonb(totals)||jsonb_build_object('topups_cents',coalesce((select sum(amount_cents) from topup_rows where state='received'),0),
 'available_credits',coalesce((select sum(balance_cents*10+credit_remainder) from public.ai_wallets where filter_shop is null or store_id=filter_shop),0),
 'reserved_paid_credits',coalesce((select sum(case when reserved_credits>0 then reserved_paid_credits else charge_cents*10 end) from public.ai_turns where state='reserved' and (filter_shop is null or store_id=filter_shop)),0)),
 'ranking',coalesce((select jsonb_agg(to_jsonb(r) order by r.cost_nano_usd desc,r.store_id) from rank_rows r),'[]'::jsonb),
 'turns',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc) from recent r),'[]'::jsonb),
 'topups',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc) from (select * from topup_rows order by created_at desc,id desc limit 100) r),'[]'::jsonb)
 ) from totals;
$$;
revoke all on function public.ai_financial_report(date,date,uuid) from public,anon,authenticated;
grant execute on function public.ai_financial_report(date,date,uuid) to service_role;
