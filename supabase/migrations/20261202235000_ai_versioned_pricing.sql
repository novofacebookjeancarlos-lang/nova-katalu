-- Versioned server-only pricing. Defaults reproduce the approved USD=6, multiplier=4 policy exactly.
alter table public.ai_config add column fx_milli integer not null default 6000 check(fx_milli between 1000 and 30000),
 add column markup_milli integer not null default 4000 check(markup_milli between 1000 and 20000),
 add column rates jsonb not null default '{"text_input":100,"text_cached":10,"text_cache_30m":125,"text_cache_12h":250,"text_output":500,"image_text":5000,"image_input":8000,"image_output":30000}'::jsonb;
alter table public.ai_turns add column pricing_fx_milli integer not null default 6000 check(pricing_fx_milli between 1000 and 30000),
 add column pricing_markup_milli integer not null default 4000 check(pricing_markup_milli between 1000 and 20000),
 add column pricing_rates jsonb;
create function public.ai_valid_rates(card jsonb) returns boolean language sql immutable security invoker set search_path='' as $$
 select case when jsonb_typeof(card)='object' then
 (select count(*)=8 and bool_and(key in ('text_input','text_cached','text_cache_30m','text_cache_12h','text_output','image_text','image_input','image_output') and jsonb_typeof(value)='number' and value::text ~ '^[0-9]{1,7}$' and value::text::numeric between 1 and 1000000) from jsonb_each(card))
 else false end;
$$;
alter table public.ai_config add constraint ai_rates_valid check(public.ai_valid_rates(rates));
alter table public.ai_turns add constraint ai_snapshot_rates_valid check(pricing_rates is null or public.ai_valid_rates(pricing_rates));
create function public.ai_cost_nano_priced(model_name text, channel text, metrics jsonb, card jsonb)
returns bigint language plpgsql immutable security invoker set search_path='' as $$
declare i bigint; o bigint; cached bigint; txt bigint; img bigint; writes bigint; w30 bigint; w12 bigint;
begin
 if card is null then return public.ai_cost_nano(model_name,channel,metrics); end if;
 if not public.ai_valid_rates(card) then return null; end if;
 if jsonb_typeof(metrics) is distinct from 'object' or
    coalesce(metrics->>'input_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->>'output_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
 i:=(metrics->>'input_tokens')::bigint;o:=(metrics->>'output_tokens')::bigint;
 if i+o=0 then return null; end if;
 if channel='assistant' and model_name='gpt-6-luna' then
   if metrics->'input_tokens_details'->>'cached_tokens' is not null and metrics->'input_tokens_details'->>'cached_tokens' !~ '^[0-9]{1,8}$' then return null; end if;
   cached:=coalesce((metrics->'input_tokens_details'->>'cached_tokens')::bigint,0);
   if coalesce(metrics->'input_tokens_details'->>'cache_write_tokens','0') !~ '^[0-9]{1,8}$'
      or coalesce(metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_30m_tokens','0') !~ '^[0-9]{1,8}$'
      or coalesce(metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_12h_tokens','0') !~ '^[0-9]{1,8}$' then return null; end if;
   writes:=coalesce((metrics->'input_tokens_details'->>'cache_write_tokens')::bigint,0);
   w12:=coalesce((metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_12h_tokens')::bigint,0);
   w30:=coalesce((metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_30m_tokens')::bigint,writes-w12);
   if cached+writes>i or w30<0 or w30+w12<>writes then return null; end if;
   return (i-cached-writes)*(card->>'text_input')::bigint+cached*(card->>'text_cached')::bigint+w30*(card->>'text_cache_30m')::bigint+w12*(card->>'text_cache_12h')::bigint+o*(card->>'text_output')::bigint;
 elsif channel='studio' and model_name in ('gpt-image-2.5-sunburst','gpt-image-2.6-sunburst') then
   if coalesce(metrics->'input_tokens_details'->>'text_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->'input_tokens_details'->>'image_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
   txt:=(metrics->'input_tokens_details'->>'text_tokens')::bigint;img:=(metrics->'input_tokens_details'->>'image_tokens')::bigint;
   if txt+img<>i then return null; end if;
   return txt*(card->>'image_text')::bigint+img*(card->>'image_input')::bigint+o*(card->>'image_output')::bigint;
 end if;
 return null;
end $$;
create or replace function public.ai_reserve_metered_v2(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text, input_budget integer, output_budget integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype; scale numeric; floor_cap integer;
  week_start timestamptz:=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id
    where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
      and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null) then
    raise exception 'AI_ACCESS';
  end if;
  if channel not in ('assistant','studio') or goal not in ('chat','banner','category','product') or
    (channel='assistant' and goal<>'chat') or (channel='studio' and goal='chat') or length(trim(content)) not between 1 and 3000 then
    raise exception 'AI_INPUT';
  end if;
  -- Curta transação serializa a reserva global, nunca a chamada externa.
  select * into cfg from public.ai_config where singleton for update;
  if not found or not cfg.enabled or not cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
  if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
  insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
  perform 1 from public.ai_wallets where store_id=shop for update;
  if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
  select * into existing from public.ai_turns where id=req;
  if found then
    if existing.store_id<>shop or existing.actor_id<>actor or existing.conversation_id<>convo or existing.mode<>channel or existing.purpose<>goal or existing.prompt<>content then raise exception 'AI_CONFLICT'; end if;
    return jsonb_build_object('reserved',false,'state',existing.state);
  end if;
  if exists(select 1 from public.ai_turns where store_id=shop and conversation_id=convo and mode<>channel) then raise exception 'AI_CONFLICT'; end if;
  if exists(select 1 from public.ai_turns where store_id=shop and state='reserved') then raise exception 'AI_BUSY'; end if;
  if (select count(*) from public.ai_turns where created_at>=day_start)>=cfg.daily_global_limit
    or (channel='studio' and (select count(*) from public.ai_turns where mode='studio' and created_at>=day_start)>=cfg.daily_image_limit)
    or (select count(*) from public.ai_turns where store_id=shop and created_at>=now()-interval '1 minute')>=5 then raise exception 'AI_LIMIT'; end if;
  scale:=cfg.fx_milli::numeric*cfg.markup_milli/24000000;
  if channel='assistant' then
    if input_budget is null and output_budget is null then cap:=ceil(300*scale*greatest((cfg.rates->>'text_input')::numeric/100,(cfg.rates->>'text_output')::numeric/500,(cfg.rates->>'text_cache_30m')::numeric/125,(cfg.rates->>'text_cache_12h')::numeric/250,(cfg.rates->>'text_cached')::numeric/10))::int;
    elsif input_budget is null or output_budget is null or input_budget not between 1 and 100000 or output_budget not between 1 and 1600 then raise exception 'AI_INPUT';
    else
      cap:=greatest(1,ceil((input_budget::numeric*greatest((cfg.rates->>'text_input')::numeric,(cfg.rates->>'text_cached')::numeric,(cfg.rates->>'text_cache_30m')::numeric,(cfg.rates->>'text_cache_12h')::numeric)+output_budget::numeric*(cfg.rates->>'text_output')::numeric)*cfg.fx_milli*cfg.markup_milli/1000000000000))::int;
    end if;
  else
    scale:=scale*greatest((cfg.rates->>'image_text')::numeric/5000,(cfg.rates->>'image_input')::numeric/8000,(cfg.rates->>'image_output')::numeric/30000);
    cap:=ceil(6000*scale)::int;floor_cap:=greatest(1,ceil(750*scale))::int;
  end if;
  if cap not between 1 and 1000000 then raise exception 'AI_LIMIT'; end if;
  select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
    from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if channel='studio' then
    cap:=least(cap,greatest(0,cfg.weekly_credits-used)+case when cfg.paid_enabled then available else 0 end)::int;
    if cap<floor_cap then raise exception 'AI_CREDITS'; end if;
  end if;
  free_part:=least(cap,greatest(0,cfg.weekly_credits-used))::int;
  paid_part:=cap-free_part;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits,pricing_fx_milli,pricing_markup_milli,pricing_rates,pricing_version)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part,cfg.fx_milli,cfg.markup_milli,cfg.rates,'v3-'||cfg.fx_milli::text||'-'||cfg.markup_milli::text||'-'||md5(cfg.rates::text));
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $$;
create or replace function public.ai_reserve_metered(shop uuid,actor uuid,req uuid,convo uuid,channel text,goal text,content text) returns jsonb language sql security invoker set search_path='' as $$
 select public.ai_reserve_metered_v2(shop,actor,req,convo,channel,goal,content,null,null);
$$;
create or replace function public.ai_finish_metered(shop uuid, req uuid, ok boolean, answer text, plan jsonb, object_key text, model_name text, model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; cost bigint; bill bigint; free_used int:=0; paid_used int:=0; give_back int; available bigint; review boolean;
begin
 select * into turn from public.ai_turns where id=req and store_id=shop for update;
 if not found or turn.reserved_credits=0 then raise exception 'AI_NOT_FOUND'; end if;
 if turn.state<>'reserved' then return; end if;
 cost:=public.ai_cost_nano_priced(model_name,turn.mode,model_usage,turn.pricing_rates);
 bill:=case when cost is null then null else ceil(cost::numeric*turn.pricing_fx_milli*turn.pricing_markup_milli/1000000000000)::bigint end;
 review:=(cost is null and (ok or model_name is not null)) or coalesce(bill>turn.reserved_credits,false);
 if ok and (answer is null or length(answer)>12000 or (turn.mode='studio' and object_key is null)) then raise exception 'AI_OUTPUT'; end if;
 -- Missing usage: do not guess a charge or deliver an unmetered result. Review manually.
 if ok and cost is null then ok:=false; end if;
 if ok then
   bill:=least(bill,turn.reserved_credits);
   free_used:=least(bill,turn.reserved_free_credits)::int;
   paid_used:=(bill-free_used)::int;
 end if;
 give_back:=turn.reserved_paid_credits-paid_used;
 if give_back>0 then
   select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop for update;
   update public.ai_wallets set balance_cents=(available+give_back)/10,credit_remainder=((available+give_back)%10)::int where store_id=shop;
 end if;
 update public.ai_turns set state=case when ok then 'complete' else 'failed' end,
   reply=case when ok then answer else null end,proposal=case when ok then plan else null end,
   image_key=case when ok then object_key else null end,model=model_name,usage=model_usage,finished_at=now(),
   cost_nano_usd=cost,free_credits=free_used,paid_credits=paid_used,metering_review=review,pricing_version=coalesce(turn.pricing_version,'2026-12-02-standard-usd6-x4')
 where id=req and store_id=shop;
 -- Unexpected provider usage above cap or absent usage: stop further paid work until reviewed.
 if coalesce(ceil(cost::numeric*turn.pricing_fx_milli*turn.pricing_markup_milli/1000000000000)>turn.reserved_credits,false) then update public.ai_wallets set blocked_at=coalesce(blocked_at,now()) where store_id=shop; end if;
end $$;
create or replace function public.ai_save_config(actor uuid, settings jsonb, pilot_shop uuid, pilot_action text)
returns void language plpgsql security invoker set search_path='' as $$
declare previous jsonb; updated jsonb;
begin
 -- API checks is_platform_admin() with the actor JWT and its Control unlock.
 -- Service role only, never executable directly by a client.
 if not exists(select 1 from public.platform_admins where user_id=actor) then raise exception 'AI_ACCESS'; end if;
 select to_jsonb(c) into previous from public.ai_config c where singleton for update;
 if pilot_action='add' then insert into public.ai_pilot_stores(store_id) values(pilot_shop) on conflict do nothing;
 elsif pilot_action='remove' then delete from public.ai_pilot_stores where store_id=pilot_shop;
 elsif pilot_action='none' then
   update public.ai_config set enabled=(settings->>'enabled')::boolean,paid_enabled=(settings->>'paid_enabled')::boolean,
    topups_enabled=(settings->>'topups_enabled')::boolean,pilot_only=(settings->>'pilot_only')::boolean,
    weekly_credits=coalesce((settings->>'weekly_credits')::int,weekly_credits),
    fx_milli=coalesce((settings->>'fx_milli')::int,fx_milli),markup_milli=coalesce((settings->>'markup_milli')::int,markup_milli),rates=coalesce(settings->'rates',rates),
    weekly_images=(settings->>'weekly_images')::int,weekly_text=(settings->>'weekly_text')::int,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and not metered_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
end $$;
revoke all on function public.ai_valid_rates(jsonb),public.ai_cost_nano_priced(text,text,jsonb,jsonb),public.ai_reserve_metered_v2(uuid,uuid,uuid,uuid,text,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.ai_valid_rates(jsonb),public.ai_cost_nano_priced(text,text,jsonb,jsonb),public.ai_reserve_metered_v2(uuid,uuid,uuid,uuid,text,text,text,integer,integer) to service_role;

-- Read-only financial reporting. No raw prompts, buyer records or provider credentials.
create or replace function public.ai_financial_report(start_on date,end_on date,filter_shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with filtered as (
 select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t
 where (filter_shop is null or t.store_id=filter_shop)
 and (start_on is null or t.created_at>=start_on::timestamp at time zone 'America/Sao_Paulo')
 and (end_on is null or t.created_at<(end_on+1)::timestamp at time zone 'America/Sao_Paulo')
 ), totals as (
 select coalesce(sum(measured) filter(where state<>'reserved'),0) as cost_nano_usd,
 coalesce(sum(measured::numeric*pricing_fx_milli/1000) filter(where state<>'reserved'),0) as cost_brl_nano,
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
 coalesce(sum(f.measured::numeric*f.pricing_fx_milli/1000) filter(where f.state<>'reserved'),0) as cost_brl_nano,
 coalesce(sum(case when f.state='complete' then case when f.reserved_credits>0 then f.paid_credits else f.charge_cents*10 end else 0 end),0) as paid_credits,
 coalesce(sum(f.free_credits),0) as free_credits
 from filtered f join public.stores s on s.id=f.store_id group by f.store_id,s.draft,s.slug
 order by cost_nano_usd desc,f.store_id limit 25
 ), recent as (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.state='complete' then case when t.reserved_credits>0 then t.paid_credits else t.charge_cents*10 end else 0 end as paid_credits,
 t.free_credits,t.metering_review,t.measured as cost_nano_usd,t.measured::numeric*t.pricing_fx_milli/1000 as cost_brl_nano,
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
