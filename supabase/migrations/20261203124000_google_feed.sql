-- DAD-07: private feed settings, public materialization, independent entitlement.
create table public.google_feed_settings(
 store_id uuid primary key references public.stores(id) on delete restrict,
 token text not null unique default replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','') check(token ~ '^[0-9a-f]{64}$'),
 enabled boolean not null default false,
 verified_host text, verified_at timestamptz,
 revision bigint not null default 1, published_revision bigint,
 last_generated_at timestamptz, last_synced_at timestamptz,
 status text not null default 'pending',
 diagnostics jsonb not null default '{}'::jsonb
);
create table public.google_feed_variant_meta(
 store_id uuid not null, variant_id uuid primary key, brand text, gtin text, mpn text,
 identifier_exists boolean not null default true,
 condition text not null default 'new' check(condition in ('new','used','refurbished')),
 google_category text, gender text check(gender in ('male','female','unisex')),
 age_group text check(age_group in ('newborn','infant','toddler','kids','adult')),
 foreign key(store_id,variant_id) references public.variants(store_id,id) on delete cascade,
 check(length(coalesce(brand,''))<=70 and length(coalesce(gtin,''))<=14 and length(coalesce(mpn,''))<=70
   and length(coalesce(google_category,''))<=200)
);
create table public.google_feed_image_checks(
 store_id uuid not null references public.stores(id) on delete cascade,
 object_key text not null, width integer not null, height integer not null,
 checked_at timestamptz not null default now(),primary key(store_id,object_key)
);
create index google_feed_settings_sync on public.google_feed_settings(last_synced_at nulls first) where enabled;
alter table public.google_feed_settings enable row level security;
alter table public.google_feed_variant_meta enable row level security;
alter table public.google_feed_image_checks enable row level security;
revoke all on public.google_feed_settings,public.google_feed_variant_meta,public.google_feed_image_checks from public,anon,authenticated;
grant select,insert,update,delete on public.google_feed_settings,public.google_feed_variant_meta,public.google_feed_image_checks to service_role;

-- Revision bumps in the same transaction as source changes; no calls to R2 in DB.
create function public.google_feed_dirty()
returns trigger language plpgsql security definer set search_path='' as $$
declare shop uuid;
begin
 if tg_table_name='stores' then shop:=new.id;
 elsif tg_op='DELETE' then shop:=old.store_id;
 else shop:=new.store_id;
 end if;
 update public.google_feed_settings set revision=revision+1 where store_id=shop;
 return null;
end $$;
revoke all on function public.google_feed_dirty() from public,anon,authenticated;
create trigger google_feed_products after insert or update or delete on public.products for each row execute function public.google_feed_dirty();
create trigger google_feed_variants after insert or update or delete on public.variants for each row execute function public.google_feed_dirty();
create trigger google_feed_categories after insert or update or delete on public.categories for each row execute function public.google_feed_dirty();
create trigger google_feed_metadata after insert or update or delete on public.google_feed_variant_meta for each row execute function public.google_feed_dirty();
create trigger google_feed_store after update of published,suspended_at,slug,sales_mode on public.stores for each row execute function public.google_feed_dirty();
create trigger google_feed_domain after insert or delete or update of hostname,hostname_status,ssl_status,dns_ready,detached_at on public.store_custom_domains for each row execute function public.google_feed_dirty();

create function public.google_feed_access(shop uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object(
  'allowed',f.enabled and s.published is not null and s.sales_mode='storefront'
    and public.upgrade_entitlement_allowed(shop,'google_feed')
    and exists(select 1 from public.storefront_checkout_runtime r join public.commerce_connections c on c.store_id=s.id and c.provider='mercadopago' and c.environment=r.environment where r.singleton and r.enabled),
  'host',case when (public.custom_domain_route_snapshot(shop)->>'active')::boolean then
      public.custom_domain_route_snapshot(shop)->>'host' else s.slug||'.kataluu.com.br' end,
  'revision',f.revision,'token',f.token,'verifiedHost',f.verified_host,
  'validUntil',least(now()+interval '20 minutes',
      ((b.paid_until+1)::timestamp at time zone 'America/Sao_Paulo'),
      coalesce(greatest(
       (select max((case when u.cancel_at_period_end then u.paid_until else greatest(u.paid_until,u.grace_until) end+1)::timestamp at time zone 'America/Sao_Paulo')
         from public.subscriptions u where u.store_id=shop and u.kind='google_feed' and u.status in ('active','late') and u.canceled_at is null and u.provider_environment=cfg.environment),
       (select p.expires_at from public.store_addon_pilots p where p.store_id=shop and p.kind='google_feed')
      ),now())))
 from public.google_feed_settings f join public.stores s on s.id=f.store_id
 left join public.subscriptions b on b.store_id=s.id and b.kind='plan'
 join public.platform_billing_environment cfg on cfg.singleton=true
 where f.store_id=shop
$$;
revoke all on function public.google_feed_access(uuid) from public,anon,authenticated;
grant execute on function public.google_feed_access(uuid) to service_role;

-- Coherent source snapshot at one MVCC revision; no customer, order, cost or private data.
create function public.google_feed_source(shop uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare config jsonb; result jsonb; n integer; p_count integer;
begin
 config:=public.google_feed_access(shop);
 if config is null or not coalesce((config->>'allowed')::boolean,false) then raise exception 'FEED_ACCESS'; end if;
 if config->>'host' is distinct from config->>'verifiedHost' then raise exception 'FEED_HOST'; end if;
 select count(*) into p_count from public.products where store_id=shop and visible;
 select count(*) into n from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id where v.store_id=shop and p.visible;
 if p_count>500 or n>5000 then raise exception 'FEED_LIMIT'; end if;
 select jsonb_build_object('access',config,'slug',s.slug,'name',coalesce(s.published->>'name',s.slug),
  'settings',coalesce(s.published->'settings','{}'::jsonb),
  'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'photos',p.photos,
    'variants',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'label',v.label,'stock',v.stock,'price_cents',v.price_cents,'photo',v.photo,'attributes',v.attributes,'meta',
    case when m.variant_id is not null then to_jsonb(m)-'store_id'-'variant_id' else null end) order by v.id)
    from public.variants v left join public.google_feed_variant_meta m on m.variant_id=v.id and m.store_id=v.store_id
    where v.store_id=shop and v.product_id=p.id),'[]'::jsonb)) order by p.id)
    from public.products p where p.store_id=shop and p.visible),'[]'::jsonb))
 into result from public.stores s where s.id=shop;
 return result;
end $$;
revoke all on function public.google_feed_source(uuid) from public,anon,authenticated;
grant execute on function public.google_feed_source(uuid) to service_role;
