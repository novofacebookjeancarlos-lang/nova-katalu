-- Separate Bling tokens and import mappings: no changes to Mercado Pago or Melhor Envio.
create table public.bling_oauth_states(
 digest text primary key, store_id uuid not null references public.stores(id) on delete cascade,
 actor_id uuid not null references auth.users(id), generation uuid not null, expires_at timestamptz not null,
 used_at timestamptz
);
create index bling_state_store_idx on public.bling_oauth_states(store_id,expires_at);
create table public.bling_connections(
 store_id uuid primary key references public.stores(id) on delete cascade,
 generation uuid not null default gen_random_uuid(),
 encrypted_access text, encrypted_refresh text, expires_at timestamptz,
 state text not null default 'connected' check(state in ('connecting','connected','reconnect','disconnected')),
 request_until timestamptz, refresh_started_at timestamptz,
 updated_at timestamptz not null default now()
);
create table public.bling_import_previews(
 id uuid primary key default gen_random_uuid(), store_id uuid not null references public.stores(id) on delete cascade,
 generation uuid not null, items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)<=50),
 expires_at timestamptz not null default now()+interval '15 minutes', created_at timestamptz not null default now()
);
create index bling_preview_store_idx on public.bling_import_previews(store_id,expires_at);
create table public.bling_product_links(
 store_id uuid not null references public.stores(id) on delete cascade, generation uuid not null,
 external_id text not null check(external_id ~ '^[0-9]{1,16}$'), product_id uuid not null, variant_id uuid not null,
 created_at timestamptz not null default now(),
 primary key(store_id,generation,external_id),unique(store_id,generation,variant_id),
 foreign key(store_id,product_id) references public.products(store_id,id) on delete cascade,
 foreign key(store_id,variant_id) references public.variants(store_id,id) on delete cascade
);
alter table public.bling_oauth_states enable row level security;
alter table public.bling_connections enable row level security;
alter table public.bling_import_previews enable row level security;
alter table public.bling_product_links enable row level security;
revoke all on public.bling_oauth_states,public.bling_connections,public.bling_import_previews,public.bling_product_links from public,anon,authenticated;
grant select,insert,update,delete on public.bling_oauth_states,public.bling_connections,public.bling_import_previews,public.bling_product_links to service_role;

create function public.bling_access(shop uuid,actor uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select public.upgrade_entitlement_allowed(shop,'erp_export')
 and exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null)
$$;

-- Claim once; the OAuth state is tied to the original owner and consumed before exchange.
create function public.bling_consume_state(state_digest text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare found_state public.bling_oauth_states%rowtype;
begin
 update public.bling_oauth_states set used_at=now() where digest=state_digest
 and used_at is null and expires_at>now() returning * into found_state;
 if not found or not exists(select 1 from public.bling_connections c where c.store_id=found_state.store_id and c.generation=found_state.generation and c.state='connecting') or not public.bling_access(found_state.store_id,found_state.actor_id) then raise exception 'BLING_STATE'; end if;
 return jsonb_build_object('shop',found_state.store_id,'actor',found_state.actor_id,'generation',found_state.generation);
end $$;

-- Initial import deliberately supports simple physical products only. No guessed stock or variants.
-- Every preview comes from the provider, not from client-submitted prices or product data.
create function public.bling_import_simple(shop uuid,actor uuid,preview_id uuid,external_ids text[])
returns jsonb language plpgsql security invoker set search_path='' as $$
declare p public.bling_import_previews%rowtype; conn public.bling_connections%rowtype;
 item jsonb; external text; product uuid; variant uuid; results jsonb:='[]'; matches integer; current_sku text;
begin
 if not public.bling_access(shop,actor) then raise exception 'ERP_ACCESS'; end if;
 if cardinality(external_ids) is null or cardinality(external_ids) not between 1 and 20
 or (select count(distinct x) from unnest(external_ids) x)<>cardinality(external_ids) then raise exception 'BLING_INPUT'; end if;
 perform 1 from public.stores where id=shop for update;
 select * into conn from public.bling_connections where store_id=shop and state='connected' for update;
 if not found then raise exception 'BLING_RECONNECT'; end if;
 select * into p from public.bling_import_previews where id=preview_id and store_id=shop and generation=conn.generation and expires_at>now();
 if not found then raise exception 'BLING_PREVIEW'; end if;
 foreach external in array external_ids loop
  select value into item from jsonb_array_elements(p.items) where value->>'id'=external;
  if not found or not coalesce((item->>'eligible')::boolean,false) then raise exception 'BLING_PRODUCT'; end if;
  select l.product_id,l.variant_id into product,variant from public.bling_product_links l
    where l.store_id=shop and l.generation=conn.generation and l.external_id=external;
  if found then
   results:=results||jsonb_build_array(jsonb_build_object('externalId',external,'productId',product,'status','already_linked'));
   continue;
  end if;
  current_sku:=nullif(trim(item->>'sku'),'');
  if current_sku is null then raise exception 'BLING_PRODUCT'; end if;
  if current_sku is not null then
   select count(*) into matches from public.variants v join public.products prod on prod.id=v.product_id and prod.store_id=v.store_id
    where v.store_id=shop and coalesce(nullif(trim(v.sku),''),nullif(trim(prod.sku),''))=current_sku;
   -- Don't silently overwrite or match an existing product; use explicit linking later.
   if matches>0 then
    results:=results||jsonb_build_array(jsonb_build_object('externalId',external,'status',case when matches=1 then 'sku_match_review' else 'sku_conflict' end));
    continue;
   end if;
  end if;
  insert into public.products(store_id,name,description,price_cents,sku,visible)
    values(shop,item->>'name','',(item->>'priceCents')::integer,current_sku,false) returning id into product;
  insert into public.variants(store_id,product_id,label,stock,sku)
    values(shop,product,'Padrão',0,current_sku) returning id into variant;
  insert into public.bling_product_links(store_id,generation,external_id,product_id,variant_id)
    values(shop,conn.generation,external,product,variant);
  results:=results||jsonb_build_array(jsonb_build_object('externalId',external,'productId',product,'status','imported_draft'));
 end loop;
 return results;
end $$;

revoke all on function public.bling_access(uuid,uuid),public.bling_consume_state(text),public.bling_import_simple(uuid,uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.bling_access(uuid,uuid),public.bling_consume_state(text),public.bling_import_simple(uuid,uuid,uuid,text[]) to service_role;
