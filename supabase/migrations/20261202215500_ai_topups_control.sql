-- Recargas avulsas, distintas de mensalidades. Ativação comercial desligada.
alter table public.ai_config add column topups_enabled boolean not null default false,
 add column pilot_only boolean not null default true,
 add column minimum_topup_cents integer not null default 990 check(minimum_topup_cents between 990 and 100000);
alter table public.ai_wallets add column blocked_at timestamptz;
create table public.ai_pilot_stores(store_id uuid primary key references public.stores(id),created_at timestamptz not null default now());
create table public.ai_topups (
 id uuid primary key default gen_random_uuid(),store_id uuid not null references public.stores(id),
 amount_cents integer not null check(amount_cents between 990 and 100000),
 customer_ref text not null,provider_environment text not null check(provider_environment in ('sandbox','production')),
 provider_id text unique,attempted_at timestamptz,credited_at timestamptz,updated_at timestamptz not null default now(),
 state text not null default 'creating' check(state in ('creating','pending','received','canceled','review')),
 created_at timestamptz not null default now()
);
create unique index ai_topups_one_open on public.ai_topups(store_id) where state in ('creating','pending');
create index ai_topups_store_date on public.ai_topups(store_id,created_at desc);
create table public.ai_topup_events(
 id uuid primary key default gen_random_uuid(),topup_id uuid not null references public.ai_topups(id),
 event text not null check(event in ('credit','review')),amount_cents integer not null check(amount_cents>=0),
 created_at timestamptz not null default now(),unique(topup_id,event)
);
create table public.ai_config_events(id uuid primary key default gen_random_uuid(),actor_id uuid not null references auth.users(id),
 before_value jsonb not null,after_value jsonb not null,created_at timestamptz not null default now());
create index ai_config_events_actor on public.ai_config_events(actor_id);
alter table public.ai_pilot_stores enable row level security;
alter table public.ai_topups enable row level security;
alter table public.ai_topup_events enable row level security;
alter table public.ai_config_events enable row level security;
revoke all on public.ai_pilot_stores,public.ai_topups,public.ai_topup_events,public.ai_config_events from public,anon,authenticated;
grant select,insert,update,delete on public.ai_pilot_stores to service_role;
grant select,insert,update on public.ai_topups to service_role;
grant select,insert on public.ai_topup_events,public.ai_config_events to service_role;

create function public.ai_prepare_topup(shop uuid, actor uuid, cents integer, environment text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; sub public.subscriptions%rowtype; rec public.ai_topups%rowtype;
begin
 select * into cfg from public.ai_config where singleton for update;
 if not found or not cfg.enabled or not cfg.paid_enabled or not cfg.topups_enabled or cfg.text_cents<=0 or cfg.image_cents<=0 then raise exception 'AI_DISABLED'; end if;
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

create function public.ai_observe_topup(topup uuid, payment text, customer text, cents integer, environment text, provider_status text)
returns text language plpgsql security invoker set search_path='' as $$
declare rec public.ai_topups%rowtype;
begin
 select * into rec from public.ai_topups where id=topup for update;
 if not found then raise exception 'AI_TOPUP_NOT_FOUND'; end if;
 if payment !~ '^pay_[a-zA-Z0-9_]+$' or rec.customer_ref<>customer or rec.amount_cents<>cents or rec.provider_environment<>environment
    or (rec.provider_id is not null and rec.provider_id<>payment) then raise exception 'AI_TOPUP_MISMATCH'; end if;
 if rec.state='review' then return rec.state; end if;
 if provider_status in ('REFUNDED','REFUND_REQUESTED','REFUND_IN_PROGRESS','PARTIALLY_REFUNDED','CHARGEBACK_REQUESTED','CHARGEBACK_DISPUTE','AWAITING_CHARGEBACK_REVERSAL')
    or (rec.credited_at is not null and provider_status='DELETED') then
   -- Freeze the entire wallet until a human reconciles any partial/full reversal.
   -- Never silently allow spending of a reversed top-up, or create a second credit.
   insert into public.ai_wallets(store_id,blocked_at) values(rec.store_id,now())
     on conflict(store_id) do update set blocked_at=coalesce(ai_wallets.blocked_at,excluded.blocked_at);
   update public.ai_topups set provider_id=payment,state='review',updated_at=now() where id=topup;
   insert into public.ai_topup_events(topup_id,event,amount_cents) values(topup,'review',rec.amount_cents) on conflict do nothing;
   return 'review';
 end if;
 if rec.credited_at is not null then return 'received'; end if;
 if provider_status='RECEIVED' then
   insert into public.ai_wallets(store_id,balance_cents) values(rec.store_id,rec.amount_cents)
     on conflict(store_id) do update set balance_cents=ai_wallets.balance_cents+excluded.balance_cents;
   update public.ai_topups set provider_id=payment,state='received',credited_at=now(),updated_at=now() where id=topup;
   insert into public.ai_topup_events(topup_id,event,amount_cents) values(topup,'credit',rec.amount_cents);
   return 'received';
 end if;
 if provider_status='DELETED' then
   update public.ai_topups set provider_id=payment,state='canceled',updated_at=now() where id=topup;
   return 'canceled';
 end if;
 if rec.state='canceled' then return 'canceled'; end if;
 update public.ai_topups set provider_id=payment,state='pending',updated_at=now() where id=topup;
 return 'pending';
end $$;

create function public.ai_save_config(actor uuid, settings jsonb, pilot_shop uuid, pilot_action text)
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
    weekly_images=(settings->>'weekly_images')::int,weekly_text=(settings->>'weekly_text')::int,
    daily_global_limit=(settings->>'daily_global_limit')::int,daily_image_limit=(settings->>'daily_image_limit')::int,
    minimum_topup_cents=(settings->>'minimum_topup_cents')::int,text_cents=(settings->>'text_cents')::int,image_cents=(settings->>'image_cents')::int where singleton;
   if exists(select 1 from public.ai_config where (paid_enabled and (text_cents<=0 or image_cents<=0)) or (topups_enabled and not paid_enabled)) then raise exception 'AI_PRICE'; end if;
 else raise exception 'AI_INPUT'; end if;
 select to_jsonb(c) into updated from public.ai_config c where singleton;
 insert into public.ai_config_events(actor_id,before_value,after_value) values(actor,previous,updated||jsonb_build_object('pilot_action',pilot_action,'pilot_shop',pilot_shop));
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
  if not found or not cfg.enabled then raise exception 'AI_DISABLED'; end if;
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


revoke all on function public.ai_prepare_topup(uuid,uuid,integer,text),public.ai_observe_topup(uuid,text,text,integer,text,text),public.ai_save_config(uuid,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.ai_prepare_topup(uuid,uuid,integer,text),public.ai_observe_topup(uuid,text,text,integer,text,text),public.ai_save_config(uuid,jsonb,uuid,text) to service_role;

-- Apply a generated asset only after a separate, explicit confirmation.
create function public.ai_append_banner(theme jsonb, url text) returns jsonb
language plpgsql immutable security invoker set search_path='' as $$
declare banners jsonb; existing jsonb;
begin
 if theme is null then return null; end if;
 existing:=theme->'banners';
 if jsonb_typeof(existing) is distinct from 'array' then
   existing:=case when coalesce(theme->>'banner','')<>'' then jsonb_build_array(theme->>'banner') else '[]'::jsonb end;
 end if;
 select coalesce(jsonb_agg(value order by position),'[]'::jsonb) into banners
 from jsonb_array_elements(existing) with ordinality as e(value,position) where jsonb_typeof(value)='string' and trim(value#>>'{}')<>'';
 if not banners @> jsonb_build_array(url) then
   if jsonb_array_length(banners)>=10 then raise exception 'AI_BANNER_LIMIT'; end if;
   banners:=banners||jsonb_build_array(url);
 end if;
 return theme||jsonb_build_object('banners',banners,'banner',banners->0);
end $$;
create function public.ai_apply_image(shop uuid, actor uuid, req uuid, target uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; asset text; store public.stores%rowtype;
begin
 if not exists(select 1 from public.ai_config c where singleton and enabled and
   (not c.pilot_only or exists(select 1 from public.ai_pilot_stores p where p.store_id=shop))) then raise exception 'AI_DISABLED'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into store from public.stores s where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
 and exists(select 1 from public.subscriptions b where b.store_id=s.id and b.status='active' and b.canceled_at is null and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date) for update;
 if not found then raise exception 'AI_ACCESS'; end if;
 select * into turn from public.ai_turns where store_id=shop and id=req and actor_id=actor and state='complete' and mode='studio' for update;
 if not found or turn.image_key is distinct from ('vitrina-ai/'||shop::text||'/'||req::text||'.webp') then raise exception 'AI_NOT_FOUND'; end if;
 if turn.applied_at is not null then
   if turn.applied_id is distinct from target then raise exception 'AI_CONFLICT'; end if;
   return turn.applied_id;
 end if;
 asset:='https://kataluu.com.br/api/media?key=vitrina-media%2F'||shop::text||'%2Fproduct%2F'||req::text||'.webp';
 if turn.purpose='banner' and target=shop then
   update public.stores set draft=public.ai_append_banner(draft,asset),published=public.ai_append_banner(published,asset) where id=shop;
 elsif turn.purpose='category' then
   update public.categories set photo=asset where store_id=shop and id=target;
   if not found then raise exception 'AI_NOT_FOUND'; end if;
 elsif turn.purpose='product' then
   update public.products set photos=case when asset=any(photos) then photos else array_append(photos,asset) end
    where store_id=shop and id=target and (cardinality(photos)<100 or asset=any(photos));
   if not found then raise exception 'AI_PRODUCT_IMAGE_LIMIT'; end if;
 else raise exception 'AI_INPUT'; end if;
 update public.ai_turns set applied_at=now(),applied_id=target where store_id=shop and id=req;
 return target;
end $$;
revoke all on function public.ai_append_banner(jsonb,text),public.ai_apply_image(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_append_banner(jsonb,text),public.ai_apply_image(uuid,uuid,uuid,uuid) to service_role;

create or replace function public.ai_apply_creation(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; result_id uuid; category uuid; item jsonb; label text; plan jsonb;
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id
    where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
    and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null) then raise exception 'AI_ACCESS'; end if;
  if not exists(select 1 from public.ai_config c where singleton and enabled and (not c.pilot_only or exists(select 1 from public.ai_pilot_stores p where p.store_id=shop))) then raise exception 'AI_DISABLED'; end if;
  if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
  select * into turn from public.ai_turns where id=req and store_id=shop and actor_id=actor and state='complete' and mode='assistant' for update;
  if not found then raise exception 'AI_NOT_FOUND'; end if;
  if turn.applied_at is not null then return turn.applied_id; end if;
  plan:=turn.proposal;
  if plan is null then raise exception 'AI_INPUT'; end if;
  if plan->>'action'='create_category' then
    insert into public.categories(store_id,name) values(shop,trim(plan->>'name')) returning id into result_id;
  elsif plan->>'action'='create_product' then
    if jsonb_typeof(plan->'variants') is distinct from 'array' or jsonb_array_length(plan->'variants') not between 1 and 30 then raise exception 'AI_INPUT'; end if;
    if coalesce(plan->>'category','')<>'' then
      select id into category from public.categories where store_id=shop and name=plan->>'category';
      if not found then raise exception 'AI_CATEGORY'; end if;
    end if;
    insert into public.products(store_id,category_id,name,description,price_cents,photos,visible)
      values(shop,category,trim(plan->>'name'),coalesce(plan->>'description',''),(plan->>'price_cents')::int,'{}',false)
      returning id into result_id;
    for item in select value from jsonb_array_elements(plan->'variants') loop
      label:=trim(item->>'label');
      insert into public.variants(store_id,product_id,label,stock,price_cents,attributes)
        values(shop,result_id,label,(item->>'stock')::int,nullif(item->>'price_cents','')::int,coalesce(item->'attributes','{}'::jsonb));
    end loop;
  else raise exception 'AI_INPUT'; end if;
  update public.ai_turns set applied_at=now(),applied_id=result_id where store_id=shop and id=req;
  return result_id;
end $$;

