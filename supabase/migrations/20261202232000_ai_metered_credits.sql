-- Credits v2: 10 credits per cent. No destructive conversion; legacy cents and topups remain compatible.
alter table public.ai_config add column metered_enabled boolean not null default false,
 add column weekly_credits integer not null default 750 check(weekly_credits between 0 and 100000);
alter table public.ai_wallets add column credit_remainder integer not null default 0 check(credit_remainder between 0 and 9);
alter table public.ai_turns add column reserved_credits integer not null default 0 check(reserved_credits>=0),
 add column reserved_free_credits integer not null default 0 check(reserved_free_credits>=0),
 add column reserved_paid_credits integer not null default 0 check(reserved_paid_credits>=0),
 add column free_credits integer not null default 0 check(free_credits>=0),
 add column paid_credits integer not null default 0 check(paid_credits>=0),
 add column cost_nano_usd bigint check(cost_nano_usd>=0),
 add column metering_review boolean not null default false,
 add column pricing_version text,
 add constraint ai_credit_reservation_split check(reserved_credits=reserved_free_credits+reserved_paid_credits),
 add constraint ai_credit_settlement_bound check(free_credits<=reserved_free_credits and paid_credits<=reserved_paid_credits);
-- Exact integer rate card (nano USD/token). Direct Images API has no cached-input discount.
create function public.ai_cost_nano(model_name text, channel text, metrics jsonb)
returns bigint language plpgsql immutable security invoker set search_path='' as $$
declare i bigint; o bigint; cached bigint; txt bigint; img bigint; writes bigint; w30 bigint; w12 bigint;
begin
 if jsonb_typeof(metrics) is distinct from 'object' or
    coalesce(metrics->>'input_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->>'output_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
 i:=(metrics->>'input_tokens')::bigint;o:=(metrics->>'output_tokens')::bigint;
 if i+o=0 then return null; end if;
 if channel='assistant' and model_name='gpt-6-luna' then
   if metrics->'input_tokens_details'->>'cached_tokens' is not null and metrics->'input_tokens_details'->>'cached_tokens' !~ '^[0-9]{1,8}$' then return null; end if;
   cached:=coalesce((metrics->'input_tokens_details'->>'cached_tokens')::bigint,0);
   if coalesce(metrics->'input_tokens_details'->>'cache_write_tokens','0') !~ '^[0-9]{1,8}
 elsif channel='studio' and model_name in ('gpt-image-2.5-sunburst','gpt-image-2.6-sunburst') then
   if coalesce(metrics->'input_tokens_details'->>'text_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->'input_tokens_details'->>'image_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
   txt:=(metrics->'input_tokens_details'->>'text_tokens')::bigint;img:=(metrics->'input_tokens_details'->>'image_tokens')::bigint;
   if txt+img<>i then return null; end if;
   return txt*5000+img*8000+o*30000;
 end if;
 return null;
end $$;
create or replace function public.ai_reserve(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used int; cents int:=0; existing public.ai_turns%rowtype;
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
  if not found or not cfg.enabled or cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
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
  select count(*) into used from public.ai_turns where store_id=shop and mode=channel and created_at>=week_start and state<>'failed' and charge_cents=0;
  insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
  if used >= (case when channel='studio' then cfg.weekly_images else cfg.weekly_text end) then
    cents:=case when channel='studio' then cfg.image_cents else cfg.text_cents end;
    if not cfg.paid_enabled or cents<=0 then raise exception 'AI_CREDITS'; end if;
    update public.ai_wallets set balance_cents=balance_cents-cents where store_id=shop and balance_cents>=cents;
    if not found then raise exception 'AI_CREDITS'; end if;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,charge_cents)
    values(req,shop,actor,convo,channel,goal,content,cents);
  if cents>0 then insert into public.ai_ledger(store_id,turn_id,kind,delta_cents) values(shop,req,'reserve',-cents); end if;
  return jsonb_build_object('reserved',true,'charge_cents',cents);
end $$;
create or replace function public.ai_reserve_metered(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype;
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
  cap:=case when channel='studio' then 6000 else 300 end;
  select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
    from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  -- One image can use a full promotional grant. A hard customer-side cap is never exceeded.
  if channel='studio' then
    cap:=least(cap,greatest(0,cfg.weekly_credits-used)+case when cfg.paid_enabled then available else 0 end)::int;
    if cap<750 then raise exception 'AI_CREDITS'; end if;
  end if;
  free_part:=least(cap,greatest(0,cfg.weekly_credits-used))::int;
  paid_part:=cap-free_part;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part);
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $$;
-- Settlement is serialized on the turn; the wallet refund and completed result commit together.
create function public.ai_finish_metered(shop uuid, req uuid, ok boolean, answer text, plan jsonb, object_key text, model_name text, model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; cost bigint; bill bigint; free_used int:=0; paid_used int:=0; give_back int; available bigint; review boolean;
begin
 select * into turn from public.ai_turns where id=req and store_id=shop for update;
 if not found or turn.reserved_credits=0 then raise exception 'AI_NOT_FOUND'; end if;
 if turn.state<>'reserved' then return; end if;
 cost:=public.ai_cost_nano(model_name,turn.mode,model_usage);
 bill:=case when cost is null then null else (cost*24+999999)/1000000 end;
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
   cost_nano_usd=cost,free_credits=free_used,paid_credits=paid_used,metering_review=review,pricing_version='2026-12-02-standard-usd6-x4'
 where id=req and store_id=shop;
 -- Unexpected provider usage above cap or absent usage: stop further paid work until reviewed.
 if coalesce(cost*24>turn.reserved_credits::bigint*1000000,false) then update public.ai_wallets set blocked_at=coalesce(blocked_at,now()) where store_id=shop; end if;
end $$;
create or replace function public.ai_prepare_topup(shop uuid, actor uuid, cents integer, environment text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; sub public.subscriptions%rowtype; rec public.ai_topups%rowtype;
begin
 select * into cfg from public.ai_config where singleton for update;
 if not found or not cfg.enabled or not cfg.paid_enabled or not cfg.topups_enabled or (not cfg.metered_enabled and (cfg.text_cents<=0 or cfg.image_cents<=0)) then raise exception 'AI_DISABLED'; end if;
 if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
 if not exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null and onboarding_step>=6) then raise exception 'AI_ACCESS'; end if;
 select * into sub from public.subscriptions where store_id=shop and status='active' and canceled_at is null and paid_until>=(now() at time zone 'America/Sao_Paulo')::date;
 if not found or sub.provider_environment<>environment or sub.customer_ref is null or sub.customer_ref !~ '^cus_[a-zA-Z0-9_]+$' then raise exception 'AI_CUSTOMER'; end if;
 if cents<cfg.minimum_topup_cents or cents>100000 then raise exception 'AI_AMOUNT'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into rec from public.ai_topups where store_id=shop and state in ('creating','pending');
 if found then return to_jsonb(rec); end if;
 insert into public.ai_topups(store_id,amount_cents,customer_ref,provider_environment) values(shop,cents,sub.customer_ref,environment) returning * into rec;
 return to_jsonb(rec);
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
    weekly_images=(settings->>'weekly_images')::int,weekly_text=(settings->>'weekly_text')::int,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and not metered_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
end $$;
create function public.ai_credit_state(shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('balance_credits',coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=shop),0),
 'free_credits',greatest(0,c.weekly_credits-coalesce((select sum(case when t.state='reserved' then t.reserved_free_credits else t.free_credits end) from public.ai_turns t
 where t.store_id=shop and t.reserved_credits>0 and t.state in ('reserved','complete') and t.created_at>=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),0))) from public.ai_config c where c.singleton;
$$;
-- All-time totals are computed in SQL, not from the 100-row recent activity page.
-- Historical recorded usage is repriced at the stated reference rate; never retroactively debit it.
create function public.ai_meter_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
 with turns as (select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t where t.state<>'reserved')
 select jsonb_build_object('cost_nano_usd',coalesce(sum(measured),0),
 'paid_credits',coalesce(sum(case when state='complete' then case when reserved_credits>0 then paid_credits else charge_cents*10 end else 0 end),0),
 'free_credits',coalesce(sum(free_credits),0),
 'unknown_costs',count(*) filter(where measured is null and (state='complete' or model is not null)),
 'review_count',count(*) filter(where metering_review),
 'input_tokens',coalesce(sum(case when coalesce(usage->>'input_tokens','')~'^[0-9]{1,8}$' then (usage->>'input_tokens')::bigint else 0 end),0),
 'output_tokens',coalesce(sum(case when coalesce(usage->>'output_tokens','')~'^[0-9]{1,8}$' then (usage->>'output_tokens')::bigint else 0 end),0),
 'topups_cents',coalesce((select sum(amount_cents) from public.ai_topups where state='received'),0)) from turns;
$$;
revoke all on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() from public,anon,authenticated;
grant execute on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() to service_role;

create function public.ai_meter_recent()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.reserved_credits>0 then t.paid_credits else case when t.state='complete' then t.charge_cents*10 else 0 end end as paid_credits,
 t.free_credits,t.metering_review,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as cost_nano_usd,
 case when t.mode='studio' then t.purpose when t.proposal->>'action' in ('create_product','create_category') then t.proposal->>'action' else 'chat' end as operation,
 t.applied_at is not null as applied
 from public.ai_turns t join public.stores s on s.id=t.store_id order by t.created_at desc limit 100
 ) r;
$$;
revoke all on function public.ai_meter_recent() from public,anon,authenticated;
grant execute on function public.ai_meter_recent() to service_role;

      or coalesce(metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_30m_tokens','0') !~ '^[0-9]{1,8}
 elsif channel='studio' and model_name in ('gpt-image-2.5-sunburst','gpt-image-2.6-sunburst') then
   if coalesce(metrics->'input_tokens_details'->>'text_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->'input_tokens_details'->>'image_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
   txt:=(metrics->'input_tokens_details'->>'text_tokens')::bigint;img:=(metrics->'input_tokens_details'->>'image_tokens')::bigint;
   if txt+img<>i then return null; end if;
   return txt*5000+img*8000+o*30000;
 end if;
 return null;
end $$;
create or replace function public.ai_reserve(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used int; cents int:=0; existing public.ai_turns%rowtype;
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
  if not found or not cfg.enabled or cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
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
  select count(*) into used from public.ai_turns where store_id=shop and mode=channel and created_at>=week_start and state<>'failed' and charge_cents=0;
  insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
  if used >= (case when channel='studio' then cfg.weekly_images else cfg.weekly_text end) then
    cents:=case when channel='studio' then cfg.image_cents else cfg.text_cents end;
    if not cfg.paid_enabled or cents<=0 then raise exception 'AI_CREDITS'; end if;
    update public.ai_wallets set balance_cents=balance_cents-cents where store_id=shop and balance_cents>=cents;
    if not found then raise exception 'AI_CREDITS'; end if;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,charge_cents)
    values(req,shop,actor,convo,channel,goal,content,cents);
  if cents>0 then insert into public.ai_ledger(store_id,turn_id,kind,delta_cents) values(shop,req,'reserve',-cents); end if;
  return jsonb_build_object('reserved',true,'charge_cents',cents);
end $$;
create or replace function public.ai_reserve_metered(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype;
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
  cap:=case when channel='studio' then 6000 else 300 end;
  select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
    from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
  free_part:=least(cap,greatest(0,cfg.weekly_credits-used))::int;
  paid_part:=cap-free_part;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part);
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $$;
-- Settlement is serialized on the turn; the wallet refund and completed result commit together.
create function public.ai_finish_metered(shop uuid, req uuid, ok boolean, answer text, plan jsonb, object_key text, model_name text, model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; cost bigint; bill bigint; free_used int:=0; paid_used int:=0; give_back int; available bigint; review boolean;
begin
 select * into turn from public.ai_turns where id=req and store_id=shop for update;
 if not found or turn.reserved_credits=0 then raise exception 'AI_NOT_FOUND'; end if;
 if turn.state<>'reserved' then return; end if;
 cost:=public.ai_cost_nano(model_name,turn.mode,model_usage);
 bill:=case when cost is null then null else (cost*24+999999)/1000000 end;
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
   cost_nano_usd=cost,free_credits=free_used,paid_credits=paid_used,metering_review=review,pricing_version='2026-12-02-standard-usd6-x4'
 where id=req and store_id=shop;
 -- Unexpected provider usage above cap or absent usage: stop further paid work until reviewed.
 if review then update public.ai_wallets set blocked_at=coalesce(blocked_at,now()) where store_id=shop; end if;
end $$;
create or replace function public.ai_prepare_topup(shop uuid, actor uuid, cents integer, environment text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; sub public.subscriptions%rowtype; rec public.ai_topups%rowtype;
begin
 select * into cfg from public.ai_config where singleton for update;
 if not found or not cfg.enabled or not cfg.paid_enabled or not cfg.topups_enabled or (not cfg.metered_enabled and (cfg.text_cents<=0 or cfg.image_cents<=0)) then raise exception 'AI_DISABLED'; end if;
 if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
 if not exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null and onboarding_step>=6) then raise exception 'AI_ACCESS'; end if;
 select * into sub from public.subscriptions where store_id=shop and status='active' and canceled_at is null and paid_until>=(now() at time zone 'America/Sao_Paulo')::date;
 if not found or sub.provider_environment<>environment or sub.customer_ref is null or sub.customer_ref !~ '^cus_[a-zA-Z0-9_]+$' then raise exception 'AI_CUSTOMER'; end if;
 if cents<cfg.minimum_topup_cents or cents>100000 then raise exception 'AI_AMOUNT'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into rec from public.ai_topups where store_id=shop and state in ('creating','pending');
 if found then return to_jsonb(rec); end if;
 insert into public.ai_topups(store_id,amount_cents,customer_ref,provider_environment) values(shop,cents,sub.customer_ref,environment) returning * into rec;
 return to_jsonb(rec);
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
    weekly_images=(settings->>'weekly_images')::int,weekly_text=(settings->>'weekly_text')::int,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and not metered_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
end $$;
create function public.ai_credit_state(shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('balance_credits',coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=shop),0),
 'free_credits',greatest(0,c.weekly_credits-coalesce((select sum(case when t.state='reserved' then t.reserved_free_credits else t.free_credits end) from public.ai_turns t
 where t.store_id=shop and t.reserved_credits>0 and t.state in ('reserved','complete') and t.created_at>=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),0))) from public.ai_config c where c.singleton;
$$;
-- All-time totals are computed in SQL, not from the 100-row recent activity page.
-- Historical recorded usage is repriced at the stated reference rate; never retroactively debit it.
create function public.ai_meter_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
 with turns as (select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t where t.state<>'reserved')
 select jsonb_build_object('cost_nano_usd',coalesce(sum(measured),0),
 'paid_credits',coalesce(sum(case when state='complete' then case when reserved_credits>0 then paid_credits else charge_cents*10 end else 0 end),0),
 'free_credits',coalesce(sum(free_credits),0),
 'unknown_costs',count(*) filter(where measured is null and (state='complete' or model is not null)),
 'review_count',count(*) filter(where metering_review),
 'input_tokens',coalesce(sum(case when coalesce(usage->>'input_tokens','')~'^[0-9]{1,8}$' then (usage->>'input_tokens')::bigint else 0 end),0),
 'output_tokens',coalesce(sum(case when coalesce(usage->>'output_tokens','')~'^[0-9]{1,8}$' then (usage->>'output_tokens')::bigint else 0 end),0),
 'topups_cents',coalesce((select sum(amount_cents) from public.ai_topups where state='received'),0)) from turns;
$$;
revoke all on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() from public,anon,authenticated;
grant execute on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() to service_role;

create function public.ai_meter_recent()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.reserved_credits>0 then t.paid_credits else case when t.state='complete' then t.charge_cents*10 else 0 end end as paid_credits,
 t.free_credits,t.metering_review,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as cost_nano_usd,
 case when t.mode='studio' then t.purpose when t.proposal->>'action' in ('create_product','create_category') then t.proposal->>'action' else 'chat' end as operation,
 t.applied_at is not null as applied
 from public.ai_turns t join public.stores s on s.id=t.store_id order by t.created_at desc limit 100
 ) r;
$$;
revoke all on function public.ai_meter_recent() from public,anon,authenticated;
grant execute on function public.ai_meter_recent() to service_role;

      or coalesce(metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_12h_tokens','0') !~ '^[0-9]{1,8}
 elsif channel='studio' and model_name in ('gpt-image-2.5-sunburst','gpt-image-2.6-sunburst') then
   if coalesce(metrics->'input_tokens_details'->>'text_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->'input_tokens_details'->>'image_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
   txt:=(metrics->'input_tokens_details'->>'text_tokens')::bigint;img:=(metrics->'input_tokens_details'->>'image_tokens')::bigint;
   if txt+img<>i then return null; end if;
   return txt*5000+img*8000+o*30000;
 end if;
 return null;
end $$;
create or replace function public.ai_reserve(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used int; cents int:=0; existing public.ai_turns%rowtype;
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
  if not found or not cfg.enabled or cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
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
  select count(*) into used from public.ai_turns where store_id=shop and mode=channel and created_at>=week_start and state<>'failed' and charge_cents=0;
  insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
  if used >= (case when channel='studio' then cfg.weekly_images else cfg.weekly_text end) then
    cents:=case when channel='studio' then cfg.image_cents else cfg.text_cents end;
    if not cfg.paid_enabled or cents<=0 then raise exception 'AI_CREDITS'; end if;
    update public.ai_wallets set balance_cents=balance_cents-cents where store_id=shop and balance_cents>=cents;
    if not found then raise exception 'AI_CREDITS'; end if;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,charge_cents)
    values(req,shop,actor,convo,channel,goal,content,cents);
  if cents>0 then insert into public.ai_ledger(store_id,turn_id,kind,delta_cents) values(shop,req,'reserve',-cents); end if;
  return jsonb_build_object('reserved',true,'charge_cents',cents);
end $$;
create or replace function public.ai_reserve_metered(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype;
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
  cap:=case when channel='studio' then 6000 else 300 end;
  select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
    from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
  free_part:=least(cap,greatest(0,cfg.weekly_credits-used))::int;
  paid_part:=cap-free_part;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part);
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $$;
-- Settlement is serialized on the turn; the wallet refund and completed result commit together.
create function public.ai_finish_metered(shop uuid, req uuid, ok boolean, answer text, plan jsonb, object_key text, model_name text, model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; cost bigint; bill bigint; free_used int:=0; paid_used int:=0; give_back int; available bigint; review boolean;
begin
 select * into turn from public.ai_turns where id=req and store_id=shop for update;
 if not found or turn.reserved_credits=0 then raise exception 'AI_NOT_FOUND'; end if;
 if turn.state<>'reserved' then return; end if;
 cost:=public.ai_cost_nano(model_name,turn.mode,model_usage);
 bill:=case when cost is null then null else (cost*24+999999)/1000000 end;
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
   cost_nano_usd=cost,free_credits=free_used,paid_credits=paid_used,metering_review=review,pricing_version='2026-12-02-standard-usd6-x4'
 where id=req and store_id=shop;
 -- Unexpected provider usage above cap or absent usage: stop further paid work until reviewed.
 if review then update public.ai_wallets set blocked_at=coalesce(blocked_at,now()) where store_id=shop; end if;
end $$;
create or replace function public.ai_prepare_topup(shop uuid, actor uuid, cents integer, environment text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; sub public.subscriptions%rowtype; rec public.ai_topups%rowtype;
begin
 select * into cfg from public.ai_config where singleton for update;
 if not found or not cfg.enabled or not cfg.paid_enabled or not cfg.topups_enabled or (not cfg.metered_enabled and (cfg.text_cents<=0 or cfg.image_cents<=0)) then raise exception 'AI_DISABLED'; end if;
 if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
 if not exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null and onboarding_step>=6) then raise exception 'AI_ACCESS'; end if;
 select * into sub from public.subscriptions where store_id=shop and status='active' and canceled_at is null and paid_until>=(now() at time zone 'America/Sao_Paulo')::date;
 if not found or sub.provider_environment<>environment or sub.customer_ref is null or sub.customer_ref !~ '^cus_[a-zA-Z0-9_]+$' then raise exception 'AI_CUSTOMER'; end if;
 if cents<cfg.minimum_topup_cents or cents>100000 then raise exception 'AI_AMOUNT'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into rec from public.ai_topups where store_id=shop and state in ('creating','pending');
 if found then return to_jsonb(rec); end if;
 insert into public.ai_topups(store_id,amount_cents,customer_ref,provider_environment) values(shop,cents,sub.customer_ref,environment) returning * into rec;
 return to_jsonb(rec);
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
    weekly_images=(settings->>'weekly_images')::int,weekly_text=(settings->>'weekly_text')::int,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and not metered_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
end $$;
create function public.ai_credit_state(shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('balance_credits',coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=shop),0),
 'free_credits',greatest(0,c.weekly_credits-coalesce((select sum(case when t.state='reserved' then t.reserved_free_credits else t.free_credits end) from public.ai_turns t
 where t.store_id=shop and t.reserved_credits>0 and t.state in ('reserved','complete') and t.created_at>=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),0))) from public.ai_config c where c.singleton;
$$;
-- All-time totals are computed in SQL, not from the 100-row recent activity page.
-- Historical recorded usage is repriced at the stated reference rate; never retroactively debit it.
create function public.ai_meter_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
 with turns as (select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t where t.state<>'reserved')
 select jsonb_build_object('cost_nano_usd',coalesce(sum(measured),0),
 'paid_credits',coalesce(sum(case when state='complete' then case when reserved_credits>0 then paid_credits else charge_cents*10 end else 0 end),0),
 'free_credits',coalesce(sum(free_credits),0),
 'unknown_costs',count(*) filter(where measured is null and (state='complete' or model is not null)),
 'review_count',count(*) filter(where metering_review),
 'input_tokens',coalesce(sum(case when coalesce(usage->>'input_tokens','')~'^[0-9]{1,8}$' then (usage->>'input_tokens')::bigint else 0 end),0),
 'output_tokens',coalesce(sum(case when coalesce(usage->>'output_tokens','')~'^[0-9]{1,8}$' then (usage->>'output_tokens')::bigint else 0 end),0),
 'topups_cents',coalesce((select sum(amount_cents) from public.ai_topups where state='received'),0)) from turns;
$$;
revoke all on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() from public,anon,authenticated;
grant execute on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() to service_role;

create function public.ai_meter_recent()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.reserved_credits>0 then t.paid_credits else case when t.state='complete' then t.charge_cents*10 else 0 end end as paid_credits,
 t.free_credits,t.metering_review,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as cost_nano_usd,
 case when t.mode='studio' then t.purpose when t.proposal->>'action' in ('create_product','create_category') then t.proposal->>'action' else 'chat' end as operation,
 t.applied_at is not null as applied
 from public.ai_turns t join public.stores s on s.id=t.store_id order by t.created_at desc limit 100
 ) r;
$$;
revoke all on function public.ai_meter_recent() from public,anon,authenticated;
grant execute on function public.ai_meter_recent() to service_role;
 then return null; end if;
   writes:=coalesce((metrics->'input_tokens_details'->>'cache_write_tokens')::bigint,0);
   w12:=coalesce((metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_12h_tokens')::bigint,0);
   w30:=coalesce((metrics->'input_tokens_details'->'cache_write_tokens_details'->>'ttl_30m_tokens')::bigint,writes-w12);
   if cached+writes>i or w30<0 or w30+w12<>writes then return null; end if;
   return (i-cached-writes)*100+cached*10+w30*125+w12*250+o*500;
 elsif channel='studio' and model_name in ('gpt-image-2.5-sunburst','gpt-image-2.6-sunburst') then
   if coalesce(metrics->'input_tokens_details'->>'text_tokens','') !~ '^[0-9]{1,8}$' or coalesce(metrics->'input_tokens_details'->>'image_tokens','') !~ '^[0-9]{1,8}$' then return null; end if;
   txt:=(metrics->'input_tokens_details'->>'text_tokens')::bigint;img:=(metrics->'input_tokens_details'->>'image_tokens')::bigint;
   if txt+img<>i then return null; end if;
   return txt*5000+img*8000+o*30000;
 end if;
 return null;
end $$;
create or replace function public.ai_reserve(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used int; cents int:=0; existing public.ai_turns%rowtype;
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
  if not found or not cfg.enabled or cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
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
  select count(*) into used from public.ai_turns where store_id=shop and mode=channel and created_at>=week_start and state<>'failed' and charge_cents=0;
  insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
  if used >= (case when channel='studio' then cfg.weekly_images else cfg.weekly_text end) then
    cents:=case when channel='studio' then cfg.image_cents else cfg.text_cents end;
    if not cfg.paid_enabled or cents<=0 then raise exception 'AI_CREDITS'; end if;
    update public.ai_wallets set balance_cents=balance_cents-cents where store_id=shop and balance_cents>=cents;
    if not found then raise exception 'AI_CREDITS'; end if;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,charge_cents)
    values(req,shop,actor,convo,channel,goal,content,cents);
  if cents>0 then insert into public.ai_ledger(store_id,turn_id,kind,delta_cents) values(shop,req,'reserve',-cents); end if;
  return jsonb_build_object('reserved',true,'charge_cents',cents);
end $$;
create or replace function public.ai_reserve_metered(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype;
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
  cap:=case when channel='studio' then 6000 else 300 end;
  select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
    from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
  free_part:=least(cap,greatest(0,cfg.weekly_credits-used))::int;
  paid_part:=cap-free_part;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part);
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $$;
-- Settlement is serialized on the turn; the wallet refund and completed result commit together.
create function public.ai_finish_metered(shop uuid, req uuid, ok boolean, answer text, plan jsonb, object_key text, model_name text, model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; cost bigint; bill bigint; free_used int:=0; paid_used int:=0; give_back int; available bigint; review boolean;
begin
 select * into turn from public.ai_turns where id=req and store_id=shop for update;
 if not found or turn.reserved_credits=0 then raise exception 'AI_NOT_FOUND'; end if;
 if turn.state<>'reserved' then return; end if;
 cost:=public.ai_cost_nano(model_name,turn.mode,model_usage);
 bill:=case when cost is null then null else (cost*24+999999)/1000000 end;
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
   cost_nano_usd=cost,free_credits=free_used,paid_credits=paid_used,metering_review=review,pricing_version='2026-12-02-standard-usd6-x4'
 where id=req and store_id=shop;
 -- Unexpected provider usage above cap or absent usage: stop further paid work until reviewed.
 if review then update public.ai_wallets set blocked_at=coalesce(blocked_at,now()) where store_id=shop; end if;
end $$;
create or replace function public.ai_prepare_topup(shop uuid, actor uuid, cents integer, environment text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; sub public.subscriptions%rowtype; rec public.ai_topups%rowtype;
begin
 select * into cfg from public.ai_config where singleton for update;
 if not found or not cfg.enabled or not cfg.paid_enabled or not cfg.topups_enabled or (not cfg.metered_enabled and (cfg.text_cents<=0 or cfg.image_cents<=0)) then raise exception 'AI_DISABLED'; end if;
 if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
 if not exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null and onboarding_step>=6) then raise exception 'AI_ACCESS'; end if;
 select * into sub from public.subscriptions where store_id=shop and status='active' and canceled_at is null and paid_until>=(now() at time zone 'America/Sao_Paulo')::date;
 if not found or sub.provider_environment<>environment or sub.customer_ref is null or sub.customer_ref !~ '^cus_[a-zA-Z0-9_]+$' then raise exception 'AI_CUSTOMER'; end if;
 if cents<cfg.minimum_topup_cents or cents>100000 then raise exception 'AI_AMOUNT'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into rec from public.ai_topups where store_id=shop and state in ('creating','pending');
 if found then return to_jsonb(rec); end if;
 insert into public.ai_topups(store_id,amount_cents,customer_ref,provider_environment) values(shop,cents,sub.customer_ref,environment) returning * into rec;
 return to_jsonb(rec);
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
    weekly_images=(settings->>'weekly_images')::int,weekly_text=(settings->>'weekly_text')::int,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and not metered_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
end $$;
create function public.ai_credit_state(shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('balance_credits',coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=shop),0),
 'free_credits',greatest(0,c.weekly_credits-coalesce((select sum(case when t.state='reserved' then t.reserved_free_credits else t.free_credits end) from public.ai_turns t
 where t.store_id=shop and t.reserved_credits>0 and t.state in ('reserved','complete') and t.created_at>=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),0))) from public.ai_config c where c.singleton;
$$;
-- All-time totals are computed in SQL, not from the 100-row recent activity page.
-- Historical recorded usage is repriced at the stated reference rate; never retroactively debit it.
create function public.ai_meter_summary()
returns jsonb language sql stable security invoker set search_path='' as $$
 with turns as (select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t where t.state<>'reserved')
 select jsonb_build_object('cost_nano_usd',coalesce(sum(measured),0),
 'paid_credits',coalesce(sum(case when state='complete' then case when reserved_credits>0 then paid_credits else charge_cents*10 end else 0 end),0),
 'free_credits',coalesce(sum(free_credits),0),
 'unknown_costs',count(*) filter(where measured is null and (state='complete' or model is not null)),
 'review_count',count(*) filter(where metering_review),
 'input_tokens',coalesce(sum(case when coalesce(usage->>'input_tokens','')~'^[0-9]{1,8}$' then (usage->>'input_tokens')::bigint else 0 end),0),
 'output_tokens',coalesce(sum(case when coalesce(usage->>'output_tokens','')~'^[0-9]{1,8}$' then (usage->>'output_tokens')::bigint else 0 end),0),
 'topups_cents',coalesce((select sum(amount_cents) from public.ai_topups where state='received'),0)) from turns;
$$;
revoke all on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() from public,anon,authenticated;
grant execute on function public.ai_cost_nano(text,text,jsonb),public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_credit_state(uuid),public.ai_meter_summary() to service_role;

create function public.ai_meter_recent()
returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc),'[]'::jsonb) from (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.reserved_credits>0 then t.paid_credits else case when t.state='complete' then t.charge_cents*10 else 0 end end as paid_credits,
 t.free_credits,t.metering_review,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as cost_nano_usd,
 case when t.mode='studio' then t.purpose when t.proposal->>'action' in ('create_product','create_category') then t.proposal->>'action' else 'chat' end as operation,
 t.applied_at is not null as applied
 from public.ai_turns t join public.stores s on s.id=t.store_id order by t.created_at desc limit 100
 ) r;
$$;
revoke all on function public.ai_meter_recent() from public,anon,authenticated;
grant execute on function public.ai_meter_recent() to service_role;
