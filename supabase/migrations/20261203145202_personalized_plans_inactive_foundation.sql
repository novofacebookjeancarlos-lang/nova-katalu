-- Estrutura aditiva de planos e cortesia; nenhuma ativação ou mudança de vigência.
set local lock_timeout = '5s';
alter table public.subscriptions
  drop constraint subscriptions_kind_check,
  add constraint subscriptions_kind_check
    check(kind in ('plan','domain','bulk_ai','google_feed','erp_export','video')),
  add constraint subscriptions_contract_kind_unique unique(id,store_id,kind);
-- O catálogo de upgrades fixos não recebe video neste lote: o fluxo de\n-- preço variável será específico, protegido por flag e validado no servidor.

-- Snapshot imutável por revisão. Valores inteiros e conferidos pelo servidor.
create table public.personalized_contract_terms (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null,
  store_id uuid not null,
  kind text not null check(kind in ('plan','video')),
  revision integer not null check(revision>0),
  price_table_version text not null check(length(price_table_version) between 1 and 80),
  effective_from date not null,
  sales_mode text check(sales_mode in ('catalog','storefront')),
  max_products integer,
  max_photos_per_product integer,
  max_videos integer,
  max_views_per_cycle integer,
  base_cents integer not null default 0 check(base_cents>=0),
  product_cents integer not null default 0 check(product_cents>=0),
  photo_cents integer not null default 0 check(photo_cents>=0),
  rounding_cents integer not null default 0,
  video_hosting_cents integer not null default 0 check(video_hosting_cents>=0),
  video_views_cents integer not null default 0 check(video_views_cents>=0),
  monthly_cents integer not null check(monthly_cents>0),
  created_at timestamptz not null default now(),
  unique(contract_id,revision),
  unique(id,contract_id,store_id),
  unique(id,contract_id,store_id,kind),
  unique(id,contract_id,store_id,monthly_cents),
  unique(id,contract_id,store_id,kind,max_views_per_cycle),
  foreign key(contract_id,store_id,kind) references public.subscriptions(id,store_id,kind),
  check(monthly_cents=base_cents+product_cents+photo_cents+rounding_cents+video_hosting_cents+video_views_cents),
  check(
    (kind='plan' and sales_mode is not null and max_products is not null and max_products>0
      and max_photos_per_product is not null and max_photos_per_product>0
      and base_cents>0 and max_videos is null and max_views_per_cycle is null
      and video_hosting_cents=0 and video_views_cents=0)
    or
    (kind='video' and sales_mode is null and max_products is null and max_photos_per_product is null
      and max_videos is not null and max_videos>0 and max_views_per_cycle is not null and max_views_per_cycle>0
      and base_cents=0 and product_cents=0 and photo_cents=0 and rounding_cents=0
      and video_hosting_cents>0 and video_views_cents>0)
  )
);
create index personalized_terms_store_idx on public.personalized_contract_terms(store_id,contract_id);

-- Termos vigentes e termos propostos são distintos; nenhuma ativação automática.
create table public.personalized_contract_state (
  contract_id uuid primary key,
  store_id uuid not null,
  active_terms_id uuid,
  pending_terms_id uuid,
  updated_at timestamptz not null default now(),
  foreign key(contract_id,store_id) references public.subscriptions(id,store_id),
  foreign key(active_terms_id,contract_id,store_id) references public.personalized_contract_terms(id,contract_id,store_id),
  foreign key(pending_terms_id,contract_id,store_id) references public.personalized_contract_terms(id,contract_id,store_id),
  check(active_terms_id is not null or pending_terms_id is not null),
  check(active_terms_id is distinct from pending_terms_id)
);
create index personalized_state_store_idx on public.personalized_contract_state(store_id);

-- Histórico antigo permanece sem termos. Cobranças novas precisam apontar
-- para os termos que as geraram; a FK prova vínculo e valor mensal integral.
-- Pró-rata não cabe nesta FK: exigirá modelo explícito de ajustes aprovado.
alter table public.billing_charges add column personalized_terms_id uuid;
alter table public.billing_charges add constraint billing_charge_personalized_terms_fk
  foreign key(personalized_terms_id,entitlement_id,store_id,amount_cents)
  references public.personalized_contract_terms(id,contract_id,store_id,monthly_cents);
create index billing_charge_personalized_terms_idx on public.billing_charges(personalized_terms_id)
  where personalized_terms_id is not null;

-- Legado: concessão explícita e auditável, sem inventar assinatura Asaas de R$0.
-- Nenhum registro é criado automaticamente para as contas mensais existentes.
create table public.legacy_lifetime_grants (
  store_id uuid primary key references public.stores(id),
  max_products integer not null check(max_products>0),
  max_photos_per_product integer not null check(max_photos_per_product>0),
  sales_mode text not null check(sales_mode in ('catalog','storefront')),
  granted_by uuid not null references auth.users(id),
  evidence_reference text not null check(length(trim(evidence_reference))>0),
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index legacy_lifetime_grants_actor_idx on public.legacy_lifetime_grants(granted_by);

-- Contadores materiais: não são autoridade até backfill + triggers + reconciliação.
create table public.personalized_usage_counters (
  store_id uuid primary key references public.stores(id),
  product_count integer not null default 0 check(product_count>=0),
  video_slots integer not null default 0 check(video_slots>=0),
  initialized_at timestamptz,
  updated_at timestamptz not null default now()
);
create table public.personalized_product_photo_usage (
  store_id uuid not null,
  product_id uuid not null,
  photo_count integer not null check(photo_count>=0),
  updated_at timestamptz not null default now(),
  primary key(store_id,product_id),
  foreign key(store_id,product_id) references public.products(store_id,id) on delete cascade
);
create index personalized_photo_downgrade_idx on public.personalized_product_photo_usage(store_id,photo_count desc);

-- Inclui reserva de upload, processamento, rejeição e exclusão recuperável.
create table public.personalized_videos (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  product_id uuid,
  cloudflare_uid text unique,
  status text not null check(status in ('reserved','uploading','processing','ready','rejected','deleting','deleted')),
  duration_seconds numeric(9,3) check(duration_seconds>=0),
  upload_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(store_id,id),
  foreign key(store_id,product_id) references public.products(store_id,id) on delete set null (product_id),
  check(status<>'ready' or (cloudflare_uid is not null and duration_seconds is not null and duration_seconds>0 and duration_seconds<=10))
);
create index personalized_videos_store_status_idx on public.personalized_videos(store_id,status);
create index personalized_videos_product_idx on public.personalized_videos(store_id,product_id);

-- Franquia por ciclo pago, não por mês civil. Métricas oficiais em segundos.
create table public.personalized_video_cycles (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null,
  contract_id uuid not null,
  terms_id uuid not null,
  kind text not null default 'video' check(kind='video'),
  period_start date not null,
  period_end date not null,
  max_views integer not null check(max_views>0),
  official_delivered_seconds bigint not null default 0 check(official_delivered_seconds>=0),
  estimated_views bigint not null default 0 check(estimated_views>=0),
  official_synced_at timestamptz,
  unique(store_id,id),
  unique(contract_id,period_start),
  foreign key(terms_id,contract_id,store_id,kind,max_views)
    references public.personalized_contract_terms(id,contract_id,store_id,kind,max_views_per_cycle),
  check(period_end>=period_start)
);
create index personalized_video_cycles_store_idx on public.personalized_video_cycles(store_id,period_start desc);
create index personalized_video_cycles_terms_idx on public.personalized_video_cycles(terms_id,contract_id,store_id);
create table public.personalized_video_usage (
  store_id uuid not null,
  cycle_id uuid not null,
  video_id uuid not null,
  official_delivered_seconds bigint not null default 0 check(official_delivered_seconds>=0),
  estimated_views bigint not null default 0 check(estimated_views>=0),
  official_synced_at timestamptz,
  primary key(store_id,cycle_id,video_id),
  foreign key(store_id,cycle_id) references public.personalized_video_cycles(store_id,id),
  foreign key(store_id,video_id) references public.personalized_videos(store_id,id)
);
create index personalized_video_usage_video_idx on public.personalized_video_usage(store_id,video_id);

-- Grants explícitos; somente titular lê, nenhum browser escreve. Nenhum
-- acesso público a IDs Cloudflare ou snapshots financeiros. A concessão
-- de legado e os termos imutáveis não têm UPDATE/DELETE de serviço.
do $$
declare name text;
begin
  foreach name in array array['personalized_contract_terms','personalized_contract_state',
    'legacy_lifetime_grants','personalized_usage_counters','personalized_product_photo_usage',
    'personalized_videos','personalized_video_cycles','personalized_video_usage'] loop
    execute format('alter table public.%I enable row level security',name);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',name);
    execute format('grant select on public.%I to service_role',name);
    if name not in ('legacy_lifetime_grants','personalized_videos') then
      execute format('grant select on public.%I to authenticated',name);
      execute format('create policy owner_read on public.%I for select to authenticated using (public.has_store_role(store_id,array[''owner'']::text[]))',name);
    end if;
    execute format('grant insert on public.%I to service_role',name);
    if name not in ('personalized_contract_terms','legacy_lifetime_grants') then
      execute format('grant update on public.%I to service_role',name);
    end if;
  end loop;
end $$;
-- Revogação do legado, se aprovada, será RPC administrativa auditada.
-- Nenhum grant de acesso operacional ou alterações a shop_available aqui.
-- Sem backfill, triggers, webhook ou alterações de acesso neste DDL candidato.

create table public.personalized_trial_campaign (
  singleton boolean primary key default true check(singleton),
  enabled boolean not null default false,

  eligible_from timestamptz not null default now()
);
insert into public.personalized_trial_campaign(singleton) values(true);
create table public.personalized_trials (
  store_id uuid primary key references public.stores(id),
  actor_id uuid not null unique references auth.users(id),
  contract_id uuid not null unique,
  terms_id uuid not null,
  started_at timestamptz not null,
  ends_at timestamptz not null,
  first_due_on date not null,
  revoked_at timestamptz,
  foreign key(terms_id,contract_id,store_id) references public.personalized_contract_terms(id,contract_id,store_id),
  check(ends_at=started_at+interval '720 hours'),
  check(first_due_on=(ends_at at time zone 'America/Sao_Paulo')::date)
);
alter table public.personalized_trial_campaign enable row level security;
alter table public.personalized_trials enable row level security;
revoke all on public.personalized_trial_campaign,public.personalized_trials from public,anon,authenticated,service_role;
grant select on public.personalized_trial_campaign,public.personalized_trials to service_role;
grant select on public.personalized_trials to authenticated;
create policy trial_owner_read on public.personalized_trials for select to authenticated using(public.has_store_role(store_id,array['owner']::text[]));


create table public.personalized_trial_campaign_audit (
  id uuid primary key default gen_random_uuid(),actor_id uuid not null references auth.users(id),
  enabled boolean not null,reason text not null,created_at timestamptz not null default now()
);
alter table public.personalized_trial_campaign_audit enable row level security;
revoke all on public.personalized_trial_campaign_audit from public,anon,authenticated,service_role;
