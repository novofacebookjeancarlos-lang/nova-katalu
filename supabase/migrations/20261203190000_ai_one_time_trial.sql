-- Once per auth account. 2083 ledger units = 249.96 display credits (0.12/unit).
-- Round down to avoid exceeding the advertised 250; wallet funds are untouched.
-- Migration is atomic. Stop if any old reservation is outstanding.
lock table public.ai_config in share row exclusive mode;
do $$ begin
 if exists(select 1 from public.ai_turns where state='reserved') then
   raise exception 'Finish outstanding AI reservations before enabling the one-time trial';
 end if;
end $$;
create schema if not exists ai_private;
revoke all on schema ai_private from public,anon,authenticated;
create table public.ai_trial_grants(
 owner_id uuid primary key references auth.users(id) on delete cascade,
 granted_at timestamptz not null default now(),
 grant_units integer not null default 2083 check(grant_units=2083),
 remaining_units integer not null default 2083 check(remaining_units between 0 and grant_units)
);
alter table public.ai_trial_grants enable row level security;
revoke all on public.ai_trial_grants from public,anon,authenticated,service_role;
grant select on public.ai_trial_grants to service_role;
-- Grant at account creation, not at login, store creation, or the start of a week.
create function ai_private.grant_trial_on_signup() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 insert into public.ai_trial_grants(owner_id) values(new.id) on conflict(owner_id) do nothing;
 return new;
end $$;
revoke all on function ai_private.grant_trial_on_signup() from public,anon,authenticated,service_role;
create trigger ai_trial_on_signup after insert on auth.users
 for each row execute function ai_private.grant_trial_on_signup();
insert into public.ai_trial_grants(owner_id) select id from auth.users on conflict(owner_id) do nothing;
alter table public.ai_turns add column trial_reserved boolean not null default false;
-- All free reservations (including batch operations) use one durable per-account grant.
-- No replenishment on deleting a store or on history retention.
create function ai_private.settle_trial_reservation() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   new.trial_reserved:=false;
   if new.state='reserved' and new.reserved_free_credits>0 then
     if not exists(select 1 from public.stores s where s.id=new.store_id and s.owner_id=new.actor_id) then
       raise exception 'AI_ACCESS';
     end if;
     update public.ai_trial_grants set remaining_units=remaining_units-new.reserved_free_credits
      where owner_id=new.actor_id and remaining_units>=new.reserved_free_credits;
     if not found then raise exception 'AI_CREDITS'; end if;
     new.trial_reserved:=true;
   end if;
 elsif old.trial_reserved then
   if new.actor_id is distinct from old.actor_id or new.store_id is distinct from old.store_id
     or new.reserved_free_credits is distinct from old.reserved_free_credits
     or new.trial_reserved is distinct from old.trial_reserved then raise exception 'AI_CONFLICT'; end if;
   if old.state='reserved' and new.state in ('complete','failed') then
     update public.ai_trial_grants set remaining_units=remaining_units+
       old.reserved_free_credits-case when new.state='complete' then new.free_credits else 0 end
       where owner_id=old.actor_id;
     if not found then raise exception 'AI_CONFLICT'; end if;
   elsif old.state<>'reserved' and (new.state is distinct from old.state or new.free_credits is distinct from old.free_credits) then
     raise exception 'AI_CONFLICT';
   end if;
 end if;
 return new;
end $$;
revoke all on function ai_private.settle_trial_reservation() from public,anon,authenticated,service_role;
create trigger ai_trial_reserve_settle before insert or update on public.ai_turns
 for each row execute function ai_private.settle_trial_reservation();
create function public.ai_trial_remaining(shop uuid) returns integer language sql stable
 security invoker set search_path='' as $$
 select coalesce((select g.remaining_units from public.stores s join public.ai_trial_grants g on g.owner_id=s.owner_id where s.id=shop),0);
$$;
revoke all on function public.ai_trial_remaining(uuid) from public,anon,authenticated;
grant execute on function public.ai_trial_remaining(uuid) to service_role;
create or replace function public.ai_credit_state(shop uuid) returns jsonb language sql stable
 security invoker set search_path='' as $$
 select jsonb_build_object('balance_credits',coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=shop),0),'free_credits',public.ai_trial_remaining(shop));
$$;
CREATE OR REPLACE FUNCTION public.ai_reserve_metered_v2(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text, input_budget integer, output_budget integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype; scale numeric; floor_cap integer;
  day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
      and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null) then
    raise exception 'AI_ACCESS';
  end if;
  if channel not in ('assistant','studio') or goal not in ('chat','banner','category','product','logo') or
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
  cap:=greatest(50,cap);
  if cap not between 1 and 1000000 then raise exception 'AI_LIMIT'; end if;
  used:=public.ai_trial_remaining(shop);
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if channel='studio' then
    cap:=least(cap,used+case when cfg.paid_enabled then available else 0 end)::int;
    if cap<greatest(50,floor_cap) then raise exception 'AI_CREDITS'; end if;
  end if;
  free_part:=least(cap,used)::int;
  paid_part:=cap-free_part;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits,pricing_fx_milli,pricing_markup_milli,pricing_rates,pricing_version)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part,cfg.fx_milli,cfg.markup_milli,cfg.rates,'v4-'||cfg.fx_milli::text||'-'||cfg.markup_milli::text||'-'||md5(cfg.rates::text));
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $function$;

CREATE OR REPLACE FUNCTION public.ai_bulk_quote(shop uuid, actor uuid, operation text, quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg public.ai_config%rowtype; cap integer; available bigint; free_left bigint; used bigint;
 version text;
begin
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 if operation not in ('photo','description') or quantity not between 1 and 5 then raise exception 'AI_INPUT'; end if;
 select * into cfg from public.ai_config where singleton for update;
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 if operation='photo' then
  cap:=ceil(6000::numeric*cfg.fx_milli*cfg.markup_milli/24000000*
    greatest((cfg.rates->>'image_text')::numeric/5000,(cfg.rates->>'image_input')::numeric/8000,(cfg.rates->>'image_output')::numeric/30000))::int;
 else
  cap:=ceil((16000::numeric*greatest((cfg.rates->>'text_input')::numeric,(cfg.rates->>'text_cached')::numeric,(cfg.rates->>'text_cache_30m')::numeric,(cfg.rates->>'text_cache_12h')::numeric)
      +1600::numeric*(cfg.rates->>'text_output')::numeric)*cfg.fx_milli*cfg.markup_milli/1000000000000)::int;
 end if;
 cap:=greatest(50,cap);
 if cap>1000000 then raise exception 'AI_LIMIT'; end if;
 version:='v4-'||cfg.fx_milli::text||'-'||cfg.markup_milli::text||'-'||md5(cfg.rates::text);
 insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
 select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop for update;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 free_left:=public.ai_trial_remaining(shop);
 return jsonb_build_object('capEach',cap,'total',cap*quantity,'free',free_left,'balance',available,
   'affordable',free_left+case when cfg.paid_enabled then available else 0 end>=cap*quantity,'version',version);
end $function$;

CREATE OR REPLACE FUNCTION public.ai_save_config(actor uuid, settings jsonb, pilot_shop uuid, pilot_action text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
    weekly_credits=0,
    fx_milli=coalesce((settings->>'fx_milli')::int,fx_milli),markup_milli=coalesce((settings->>'markup_milli')::int,markup_milli),rates=coalesce(settings->'rates',rates),
    weekly_images=0,weekly_text=0,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and not metered_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
end $function$;

update public.ai_config set weekly_credits=0,weekly_images=0,weekly_text=0 where singleton;
-- Reconcile actual accounting with a rolled-back fixture; no provider call or real debit.
do $$
declare s public.stores%rowtype; tid uuid:=gen_random_uuid(); before_free integer; prior integer;
begin
 if (select count(*) from public.ai_trial_grants)<>(select count(*) from auth.users) then raise exception 'trial backfill incomplete'; end if;
 if exists(select 1 from public.ai_trial_grants where remaining_units<>2083) then raise exception 'trial backfill incorrect'; end if;
 if has_table_privilege('anon','public.ai_trial_grants','SELECT') or has_table_privilege('authenticated','public.ai_trial_grants','UPDATE') or has_function_privilege('authenticated','public.ai_trial_remaining(uuid)','EXECUTE') then raise exception 'trial permissions incorrect'; end if;
 select * into s from public.stores limit 1;
 if found then
   before_free:=public.ai_trial_remaining(s.id);
   begin
     insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,state,reserved_credits,reserved_free_credits,reserved_paid_credits)
       values(tid,s.id,s.owner_id,tid,'studio','product','temporary migration test','reserved',750,750,0);
     if public.ai_trial_remaining(s.id)<>before_free-750 then raise exception 'trial reserve mismatch'; end if;
     update public.ai_turns set state='complete',free_credits=637 where id=tid;
     if public.ai_trial_remaining(s.id)<>before_free-637 then raise exception 'trial settle mismatch'; end if;
     update public.ai_turns set state='complete',free_credits=637 where id=tid;
     if public.ai_trial_remaining(s.id)<>before_free-637 then raise exception 'trial retry mismatch'; end if;
     raise sqlstate 'PT001' using message='rollback fixture';
   exception when sqlstate 'PT001' then null;
   end;
   if public.ai_trial_remaining(s.id)<>before_free or exists(select 1 from public.ai_turns where id=tid) then raise exception 'trial fixture leaked'; end if;
 end if;
end $$;
