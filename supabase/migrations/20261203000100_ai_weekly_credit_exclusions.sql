-- A pilot store can test wallet debits with its weekly grant disabled.
create table public.ai_weekly_credit_exclusions (
  store_id uuid primary key references public.stores(id) on delete cascade
);
alter table public.ai_weekly_credit_exclusions enable row level security;
revoke all on public.ai_weekly_credit_exclusions from public, anon, authenticated;
grant select, insert, delete on public.ai_weekly_credit_exclusions to service_role;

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
  if exists(select 1 from public.ai_weekly_credit_exclusions where store_id=shop) then
    cfg.weekly_credits:=0;
  end if;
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

create or replace function public.ai_credit_state(shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('balance_credits',coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=shop),0),
 'free_credits',case when exists(select 1 from public.ai_weekly_credit_exclusions where store_id=shop) then 0
 else greatest(0,c.weekly_credits-coalesce((select sum(case when t.state='reserved' then t.reserved_free_credits else t.free_credits end) from public.ai_turns t
 where t.store_id=shop and t.reserved_credits>0 and t.state in ('reserved','complete') and t.created_at>=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo'),0)) end) from public.ai_config c where c.singleton;
$$;
