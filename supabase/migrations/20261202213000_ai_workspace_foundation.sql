-- IA: extensão opt-in. Não altera assinatura, cobrança ou tabelas de lojas existentes.
create table public.ai_config (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,
  paid_enabled boolean not null default false,
  weekly_images integer not null default 3 check(weekly_images between 0 and 20),
  weekly_text integer not null default 30 check(weekly_text between 0 and 200),
  daily_global_limit integer not null default 100 check(daily_global_limit between 1 and 10000),
  daily_image_limit integer not null default 20 check(daily_image_limit between 0 and 1000),
  text_cents integer not null default 0 check(text_cents between 0 and 10000),
  image_cents integer not null default 0 check(image_cents between 0 and 10000)
);
insert into public.ai_config(singleton) values(true);
create table public.ai_wallets (
  store_id uuid primary key references public.stores(id),
  balance_cents bigint not null default 0 check(balance_cents>=0)
);
create table public.ai_turns (
  id uuid primary key,
  store_id uuid not null references public.stores(id),
  actor_id uuid not null references auth.users(id),
  conversation_id uuid not null,
  mode text not null check(mode in ('assistant','studio')),
  purpose text not null check(purpose in ('chat','banner','category','product')),
  prompt text not null check(length(prompt) between 1 and 3000),
  state text not null default 'reserved' check(state in ('reserved','complete','failed')),
  reply text,
  proposal jsonb,
  image_key text,
  applied_at timestamptz,
  applied_id uuid,
  charge_cents integer not null default 0 check(charge_cents>=0),
  model text,
  usage jsonb,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique(store_id,id)
);
create index ai_turns_store_time on public.ai_turns(store_id,created_at desc);
create index ai_turns_conversation on public.ai_turns(store_id,conversation_id,created_at);
create index ai_turns_global_time on public.ai_turns(created_at);
create index ai_turns_actor on public.ai_turns(actor_id);
create table public.ai_ledger (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.ai_wallets(store_id),
  turn_id uuid not null,
  kind text not null check(kind in ('reserve','refund')),
  delta_cents integer not null check(delta_cents<>0),
  created_at timestamptz not null default now(),
  foreign key(store_id,turn_id) references public.ai_turns(store_id,id),
  unique(turn_id,kind),
  check((kind='reserve' and delta_cents<0) or (kind='refund' and delta_cents>0))
);
create index ai_ledger_store_time on public.ai_ledger(store_id,created_at);
-- Todas as tabelas são exclusivamente de servidor. Nenhuma policy pública ou
-- gravação do navegador, inclusive para o próprio proprietário.
alter table public.ai_config enable row level security;
alter table public.ai_wallets enable row level security;
alter table public.ai_turns enable row level security;
alter table public.ai_ledger enable row level security;
revoke all on public.ai_config,public.ai_wallets,public.ai_turns,public.ai_ledger from public,anon,authenticated;
grant select,insert,update on public.ai_config,public.ai_wallets,public.ai_turns,public.ai_ledger to service_role;

create function public.ai_reserve(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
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

create function public.ai_finish(shop uuid, req uuid, ok boolean, answer text, plan jsonb, object_key text, model_name text, model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype;
begin
  select * into turn from public.ai_turns where id=req and store_id=shop for update;
  if not found then raise exception 'AI_NOT_FOUND'; end if;
  if turn.state<>'reserved' then return; end if;
  if ok and (answer is null or length(answer)>12000 or (turn.mode='studio' and object_key is null)) then raise exception 'AI_OUTPUT'; end if;
  update public.ai_turns set state=case when ok then 'complete' else 'failed' end,
    reply=case when ok then answer else null end,proposal=case when ok then plan else null end,
    image_key=case when ok then object_key else null end,model=model_name,usage=model_usage,finished_at=now()
    where id=req and store_id=shop;
  if not ok and turn.charge_cents>0 then
    update public.ai_wallets set balance_cents=balance_cents+turn.charge_cents where store_id=shop;
    insert into public.ai_ledger(store_id,turn_id,kind,delta_cents) values(shop,req,'refund',turn.charge_cents);
  end if;
end $$;

create function public.ai_apply_creation(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; result_id uuid; category uuid; item jsonb; label text; plan jsonb;
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id
    where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
    and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null) then raise exception 'AI_ACCESS'; end if;
  if not exists(select 1 from public.ai_config where singleton and enabled) then raise exception 'AI_DISABLED'; end if;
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

revoke all on function public.ai_reserve(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_apply_creation(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_reserve(uuid,uuid,uuid,uuid,text,text,text),public.ai_finish(uuid,uuid,boolean,text,jsonb,text,text,jsonb),public.ai_apply_creation(uuid,uuid,uuid) to service_role;
