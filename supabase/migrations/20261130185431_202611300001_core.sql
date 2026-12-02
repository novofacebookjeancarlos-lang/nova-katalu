create table public.stores (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id),
 slug text unique not null check (slug ~ '^[a-z0-9]([a-z0-9-]{1,62}[a-z0-9])$'),
 draft jsonb not null default '{}',
 published jsonb,
 onboarding_step smallint not null default 1 check (onboarding_step between 1 and 7)
);
create index stores_owner on public.stores(owner_id);

create table public.platform_admins (user_id uuid primary key references auth.users(id));
create table public.subscriptions (
 store_id uuid primary key references public.stores(id),
 provider_id text unique,
 status text not null default 'pending' check (status in ('pending','active','late','suspended','canceled')),
 paid_until date,
 canceled_at timestamptz
);
create table public.categories (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id),
 name text not null check (length(trim(name)) between 1 and 100),
 unique(store_id,id), unique(store_id,name)
);
create table public.products (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id),
 category_id uuid,
 name text not null check (length(trim(name)) between 1 and 120),
 description text not null default '',
 price_cents integer not null check (price_cents >= 0),
 photos text[] not null default '{}',
 visible boolean not null default false,
 unique(store_id,id),
 foreign key (store_id,category_id) references public.categories(store_id,id)
);
create table public.variants (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null,
 product_id uuid not null,
 label text not null check (length(trim(label)) between 1 and 120),
 stock integer not null check (stock >= 0),
 price_cents integer check (price_cents >= 0),
 unique(store_id,id),
 foreign key (store_id,product_id) references public.products(store_id,id) on delete cascade
);
create table public.orders (
 id uuid primary key default gen_random_uuid(),
 store_id uuid not null references public.stores(id),
 channel text not null check (channel in ('whatsapp','online')),
 status text not null check (status in ('requested','pending','paid','canceled')),
 buyer text not null,
 total_cents bigint not null check (total_cents >= 0),
 items jsonb not null,
 request_id uuid not null,
 created_at timestamptz not null default now(),
 unique(store_id,request_id)
);
create index products_store on public.products(store_id);
create index variants_store_product on public.variants(store_id,product_id);
create index orders_store_date on public.orders(store_id,created_at desc);

create function public.owns_store(store uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.stores s where s.id=store and s.owner_id=(select auth.uid())) $$;
create function public.is_platform_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from public.platform_admins where user_id=(select auth.uid())) $$;
create function public.shop_available(store uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
 select exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id
 where s.id=store and s.published is not null and b.status='active' and b.paid_until > (now() at time zone 'America/Sao_Paulo')::date)
$$;
revoke all on function public.owns_store(uuid),public.is_platform_admin(),public.shop_available(uuid) from public;
grant execute on function public.owns_store(uuid),public.is_platform_admin() to authenticated;
grant execute on function public.shop_available(uuid) to anon, authenticated;

alter table public.stores enable row level security;
alter table public.platform_admins enable row level security;
alter table public.subscriptions enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.variants enable row level security;
alter table public.orders enable row level security;

create policy stores_read on public.stores for select to authenticated using (owner_id=(select auth.uid()) or (select public.is_platform_admin()));
create policy stores_create on public.stores for insert to authenticated with check (owner_id=(select auth.uid()));
create policy stores_edit on public.stores for update to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
create policy subscriptions_read on public.subscriptions for select to authenticated using (public.owns_store(store_id) or (select public.is_platform_admin()));
create policy categories_owner on public.categories for all to authenticated using (public.owns_store(store_id)) with check (public.owns_store(store_id));
create policy products_owner on public.products for all to authenticated using (public.owns_store(store_id)) with check (public.owns_store(store_id));
create policy variants_owner on public.variants for all to authenticated using (public.owns_store(store_id)) with check (public.owns_store(store_id));
create policy orders_owner on public.orders for select to authenticated using (public.owns_store(store_id));

grant select on public.stores,public.subscriptions,public.orders to authenticated;
grant insert(owner_id,slug,draft) on public.stores to authenticated;
grant update(draft,onboarding_step) on public.stores to authenticated;
grant select,insert,update,delete on public.categories,public.products,public.variants to authenticated;
grant all on public.stores,public.platform_admins,public.subscriptions,public.categories,public.products,public.variants,public.orders to service_role;

create function public.publish_store(shop uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
 if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
 if not exists(select 1 from public.subscriptions where store_id=shop and status='active' and paid_until > (now() at time zone 'America/Sao_Paulo')::date)
 then raise exception 'Confirme a assinatura antes de publicar'; end if;
 if not exists(select 1 from public.products where store_id=shop and visible) then raise exception 'Cadastre o primeiro produto visível'; end if;
 update public.stores set published=draft,onboarding_step=7
 where id=shop and onboarding_step>=6 and length(trim(coalesce(draft->>'name','')))>0;
 if not found then raise exception 'Conclua a configuração da loja'; end if;
end $$;
revoke all on function public.publish_store(uuid) from public;
grant execute on function public.publish_store(uuid) to authenticated;

create function public.public_catalog(shop_slug text) returns jsonb
language sql stable security definer set search_path = ''
as $$
 select jsonb_build_object('id',s.id,'slug',s.slug,'theme',s.published,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,
 'description',p.description,'price_cents',p.price_cents,'photos',p.photos,
 'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'stock',v.stock,'price_cents',v.price_cents) order by v.label,v.id)
 from public.variants v where v.store_id=s.id and v.product_id=p.id),'[]'::jsonb)) order by p.name,p.id)
 from public.products p where p.store_id=s.id and p.visible),'[]'::jsonb))
 from public.stores s where s.slug=shop_slug and public.shop_available(s.id)
$$;
revoke all on function public.public_catalog(text) from public;
grant execute on function public.public_catalog(text) to anon,authenticated;
