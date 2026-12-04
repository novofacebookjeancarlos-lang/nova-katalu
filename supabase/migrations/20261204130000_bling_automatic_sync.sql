create table public.bling_sync_settings (
  store_id uuid primary key references public.bling_connections(store_id) on delete cascade,
  generation uuid not null,
  enabled boolean not null default true,
  order_contact_id text check (order_contact_id ~ '^[1-9][0-9]{0,14}$'),
  enabled_at timestamptz not null default now(),
  next_run_at timestamptz not null default now(),
  link_cursor text not null default '',
  last_success_at timestamptz,
  last_error text
);
create index bling_sync_due on public.bling_sync_settings(next_run_at) where enabled;

create table public.bling_order_exports (
  store_id uuid not null,
  order_id uuid not null,
  generation uuid not null,
  contact_id text not null check (contact_id ~ '^[1-9][0-9]{0,14}$'),
  state text not null default 'pending' check (state in ('pending','sending','sent','review')),
  external_order_id text,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (store_id,order_id),
  foreign key (store_id,order_id) references public.orders(store_id,id) on delete cascade
);
create index bling_order_exports_pending on public.bling_order_exports(store_id,created_at) where state='pending';

alter table public.bling_sync_settings enable row level security;
alter table public.bling_order_exports enable row level security;
revoke all on public.bling_sync_settings, public.bling_order_exports from public, anon, authenticated;
grant select,insert,update,delete on public.bling_sync_settings, public.bling_order_exports to service_role;

create function public.bling_claim_sync()
returns setof public.bling_sync_settings
language sql security invoker set search_path='' as $$
  with due as (
    select x.store_id
    from public.bling_sync_settings x
    join public.bling_connections c on c.store_id=x.store_id and c.generation=x.generation
    join public.stores s on s.id=x.store_id
    where x.enabled and x.next_run_at<=now() and c.state='connected'
      and public.bling_access(s.id,s.owner_id)
    order by x.next_run_at
    limit 3 for update of x skip locked
  )
  update public.bling_sync_settings x set next_run_at=now()+interval '15 minutes'
  from due where x.store_id=due.store_id returning x.*;
$$;

-- The export is staged in the same transaction as paid / confirmed status.
-- Existing sales are intentionally excluded when a merchant enables the integration.
create function public.bling_enqueue_order()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.status='canceled' or not (
    (new.channel='online' and new.payment_status='paid' and new.stock_debited_at is not null)
    or (new.channel='whatsapp' and new.confirmed_at is not null)
  ) then return new; end if;
  insert into public.bling_order_exports(store_id,order_id,generation,contact_id)
  select x.store_id,new.id,x.generation,x.order_contact_id
  from public.bling_sync_settings x
  join public.bling_connections c on c.store_id=x.store_id and c.generation=x.generation
  join public.stores s on s.id=x.store_id
  where x.store_id=new.store_id and x.enabled and x.order_contact_id is not null
    and coalesce(new.paid_at,new.confirmed_at,new.created_at)>=x.enabled_at
    and c.state='connected' and public.bling_access(s.id,s.owner_id)
  on conflict (store_id,order_id) do nothing;
  return new;
end $$;
create trigger bling_enqueue_order after insert or update of status,payment_status,confirmed_at on public.orders
for each row execute function public.bling_enqueue_order();

create function public.bling_apply_product_snapshot(
  shop uuid, connection_generation uuid, external_product text, remote_name text,
  remote_price integer, remote_active boolean, remote_stock integer, observed_stock integer,
  observed_at timestamptz
)
returns boolean language plpgsql security invoker set search_path='' as $$
declare target public.bling_product_links%rowtype; new_balance integer;
begin
  -- Same store lock order used by product and variant writers.
  perform 1 from public.stores where id=shop for update;
  if not exists (
    select 1 from public.bling_sync_settings x join public.bling_connections c using(store_id)
    join public.stores s on s.id=x.store_id
    where x.store_id=shop and x.enabled and x.generation=connection_generation
      and c.generation=x.generation and c.state='connected' and public.bling_access(s.id,s.owner_id)
  ) then return false; end if;
  select * into target from public.bling_product_links l
    where l.store_id=shop and l.generation=connection_generation and l.external_id=external_product;
  if not found then return false; end if;
  update public.products set name=coalesce(remote_name,name), price_cents=coalesce(remote_price,price_cents),
    visible=case when remote_active then visible else false end
  where store_id=shop and id=target.product_id
    and (name is distinct from coalesce(remote_name,name) or price_cents is distinct from coalesce(remote_price,price_cents)
      or (visible and not remote_active));
  -- A sale may have changed local stock after the snapshot started. Pending/uncertain
  -- exports also prevent re-introducing locally sold units from an older ERP balance.
  update public.variants v set stock=case when remote_active then remote_stock else 0 end
  where v.store_id=shop and v.id=target.variant_id and v.stock=observed_stock
    and (not remote_active or remote_stock is not null)
    and v.stock is distinct from case when remote_active then remote_stock else 0 end
    and (not remote_active or remote_stock<=v.stock or not exists (
      select 1 from public.orders o
      left join public.bling_order_exports e on e.store_id=o.store_id and e.order_id=o.id
      where o.store_id=shop and (o.stock_debited_at is not null or o.confirmed_at is not null)
        and coalesce(o.stock_debited_at,o.confirmed_at)>=(
          select x.enabled_at from public.bling_sync_settings x where x.store_id=shop
        )
        and o.status<>'canceled'
        and (e.state is distinct from 'sent' or e.updated_at>=observed_at)
        and o.items @> jsonb_build_array(jsonb_build_object('variant',v.id::text))
    ))
    returning v.stock into new_balance;
  if found then
    insert into public.stock_adjustments(store_id,variant_id,delta,balance,reason)
    values(shop,target.variant_id,new_balance-observed_stock,new_balance,'Sincronização Bling');
  end if;
  return true;
end $$;

revoke all on function public.bling_claim_sync(),public.bling_enqueue_order(),
  public.bling_apply_product_snapshot(uuid,uuid,text,text,integer,boolean,integer,integer,timestamptz)
  from public,anon,authenticated;
grant execute on function public.bling_claim_sync(),
  public.bling_apply_product_snapshot(uuid,uuid,text,text,integer,boolean,integer,integer,timestamptz) to service_role;

-- Reauthorization creates a new generation. The merchant can explicitly link an
-- existing SKU to the newly authorized account using an authenticated preview.
create function public.bling_link_preview_skus(shop uuid, actor uuid, preview_id uuid, external_ids text[])
returns integer language plpgsql security invoker set search_path='' as $$
declare current_generation uuid; preview_items jsonb; item jsonb; external text;
  matched record; matches integer; linked integer:=0;
begin
  if not public.bling_access(shop,actor) then raise exception 'ERP_ACCESS'; end if;
  if cardinality(external_ids) is null or cardinality(external_ids) not between 1 and 20 then
    raise exception 'BLING_INPUT';
  end if;
  perform 1 from public.stores where id=shop for update;
  select generation into current_generation from public.bling_connections
    where store_id=shop and state='connected' for update;
  if not found then raise exception 'BLING_RECONNECT'; end if;
  select items into preview_items from public.bling_import_previews
    where store_id=shop and id=preview_id and generation=current_generation and expires_at>now();
  if not found then raise exception 'BLING_PREVIEW'; end if;
  for external in select distinct id from unnest(external_ids) id loop
    select value into item from jsonb_array_elements(preview_items) where value->>'id'=external;
    if not found or not coalesce((item->>'eligible')::boolean,false) then raise exception 'BLING_PRODUCT'; end if;
    select count(*) into matches from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id
      where v.store_id=shop and coalesce(nullif(trim(v.sku),''),nullif(trim(p.sku),''))=nullif(trim(item->>'sku'),'');
    if matches<>1 then continue; end if;
    select v.id as variant_id,p.id as product_id into matched
      from public.variants v join public.products p on p.id=v.product_id and p.store_id=v.store_id
      where v.store_id=shop and coalesce(nullif(trim(v.sku),''),nullif(trim(p.sku),''))=nullif(trim(item->>'sku'),'');
    insert into public.bling_product_links(store_id,generation,external_id,product_id,variant_id)
      values(shop,current_generation,external,matched.product_id,matched.variant_id) on conflict do nothing;
    if found then linked:=linked+1; end if;
  end loop;
  return linked;
end $$;

revoke all on function public.bling_link_preview_skus(uuid,uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.bling_link_preview_skus(uuid,uuid,uuid,text[]) to service_role;
