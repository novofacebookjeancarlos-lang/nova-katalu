-- FELIPE M05: review-only transactional writer integration. NOT an official migration.
-- Requires Felipe commerce proposals, Roberto billing tables, Adão 07 + 11.
-- No production SQL, Cloudflare deployment or official Supabase writes.
-- Adão is the sole authority for paid plan usage. Invoked from the product-writing
-- PostgreSQL transaction only, with one verified billing account and stable operation UUID.
-- This candidate MUST be installed after Adão 07 + 11, not in an isolated partial release.
create or replace function public.commerce_reserve_product_creation(
 shop uuid, actor uuid, operation_id uuid
) returns uuid language plpgsql security definer set search_path='' as $$
declare payment_env text; payment_account text; account_count integer; reservation jsonb;
begin
  if operation_id is null or actor is null or auth.uid() is distinct from actor
     or not public.owns_store(shop) then raise exception 'COMMERCIAL_USAGE_DENIED'; end if;
  if to_regprocedure('public.commercial_reserve_product_creation(uuid,uuid,text,text,uuid,integer)') is null
    or to_regprocedure('public.commercial_commit_product_usage(uuid,uuid,uuid,uuid)') is null
  then raise exception 'COMMERCIAL_USAGE_GATE_NOT_INSTALLED'; end if;
  select count(*),min(cfg.environment),min(b.account_id::text)
    into account_count,payment_env,payment_account
    from public.platform_billing_environment cfg
    join billing_private.accounts b on b.environment=cfg.environment
    where cfg.singleton and public.commercial_verify_account(b.environment,b.account_id::text);
  if account_count<>1 then raise exception 'COMMERCIAL_BILLING_ACCOUNT_AMBIGUOUS'; end if;
  reservation:=public.commercial_reserve_product_creation(
     shop,actor,payment_env,payment_account,operation_id,1);
  if reservation->>'reservationId' is null then raise exception 'COMMERCIAL_USAGE_RESERVATION_FAILED'; end if;
  return (reservation->>'reservationId')::uuid;
end $$;
revoke all on function public.commerce_reserve_product_creation(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.commerce_reserve_product_creation(uuid,uuid,uuid) to service_role;

-- Preserve legacy RPC signature: wrappers for cost, offer, and merchant editor still call it.
-- Existing variants never write stock from an editor snapshot, even if the UI is stale.
create or replace function public.save_catalog_product(
 shop uuid, product uuid, category uuid, product_name text, product_description text,
 product_price integer, photo_urls text[], options jsonb
) returns void language plpgsql security definer set search_path='' as $$
declare option record; vid uuid; existing_store uuid; is_new boolean;
  existing_variant uuid; initial_effect text; quota_reservation uuid; new_stock integer;
begin
  if auth.uid() is null or not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if product is null or trim(coalesce(product_name,''))='' or product_price is null or product_price<0
    or coalesce(jsonb_typeof(options),'null')<>'array' or jsonb_array_length(options) not between 1 and 200
    or cardinality(photo_urls)>100 then raise exception 'Verifique fotos e variações'; end if;
  perform 1 from public.stores where id=shop for update;
  select store_id into existing_store from public.products where id=product for update;
  is_new:=not found;
  if existing_store is not null and existing_store<>shop then raise exception 'Produto indisponível'; end if;
  if is_new then quota_reservation:=public.commerce_reserve_product_creation(shop,auth.uid(),product); end if;
  insert into public.products(id,store_id,category_id,name,description,price_cents,photos,visible)
  values(product,shop,category,trim(product_name),product_description,product_price,photo_urls,true)
  on conflict(id) do update set category_id=excluded.category_id,name=excluded.name,description=excluded.description,
    price_cents=excluded.price_cents,photos=excluded.photos where products.store_id=shop;
  for option in select * from jsonb_to_recordset(options)
    as entry(id uuid,label text,stock integer,price_cents integer,photo text,attributes jsonb)
  loop
    vid:=option.id;
    new_stock:=option.stock;
    if vid is null or new_stock is null or new_stock<0 then
      raise exception 'Cada variação precisa de identificação e estoque válido'; end if;
    select v.id into existing_variant from public.variants v
      where v.id=vid and v.store_id=shop and v.product_id=product for update;
    if found then
      update public.variants set label=trim(option.label),price_cents=option.price_cents,
          photo=option.photo,attributes=coalesce(option.attributes,'{}'::jsonb)
        where id=vid and store_id=shop and product_id=product;
    else
      insert into public.variants(id,store_id,product_id,label,stock,price_cents,photo,attributes)
        values(vid,shop,product,trim(option.label),0,option.price_cents,option.photo,
          coalesce(option.attributes,'{}'::jsonb));
      if new_stock>0 then
        initial_effect:=public.commerce_apply_stock_operation(shop,'online',
           'catalog:initial:'||vid::text,'receive',
           jsonb_build_array(jsonb_build_object('variant_id',vid,'quantity',new_stock)));
        if initial_effect<>'applied' then raise exception 'STOCK_INIT_FAILED'; end if;
      end if;
    end if;
  end loop;
  -- Never remove a stocked or audited SKU simply because another tab submitted
  -- a partial/stale options list; ledger FKs also protect historically sold SKUs.
  if exists(select 1 from public.variants v where v.store_id=shop and v.product_id=product
    and not exists(select 1 from jsonb_array_elements(options) entry
      where entry->>'id'=v.id::text) and v.stock<>0)
  then raise exception 'Retire o estoque antes de excluir variações'; end if;
  delete from public.variants v where v.store_id=shop and v.product_id=product and v.stock=0
    and not exists(select 1 from jsonb_array_elements(options) entry
      where entry->>'id'=v.id::text);
  if is_new then
    if not public.commercial_commit_product_usage(quota_reservation,product,product,auth.uid())
    then raise exception 'COMMERCIAL_USAGE_COMMIT_DENIED'; end if;
  end if;
end $$;
revoke all on function public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)
 from public,anon;
grant execute on function public.save_catalog_product(uuid,uuid,uuid,text,text,integer,text[],jsonb)
 to authenticated;

-- Metadata synchronization remains independent; inventory uses a stable ERP
-- observation identity and a local CAS before entering the shared stock authority.
create or replace function public.bling_apply_product_snapshot(
  shop uuid, connection_generation uuid, external_product text, remote_name text,
  remote_price integer, remote_active boolean, remote_stock integer, observed_stock integer,
  observed_at timestamptz
) returns boolean language plpgsql security invoker set search_path='' as $$
declare target public.bling_product_links%rowtype; local_stock integer;
  desired_stock integer; event_key text; result text; stock_safe boolean;
begin
  perform 1 from public.stores where id=shop for update;
  if not exists(select 1 from public.bling_sync_settings x
    join public.bling_connections c using(store_id) join public.stores s on s.id=x.store_id
    where x.store_id=shop and x.enabled and x.generation=connection_generation
      and c.generation=x.generation and c.state='connected' and public.bling_access(s.id,s.owner_id))
  then return false; end if;
  select * into target from public.bling_product_links l
     where l.store_id=shop and l.generation=connection_generation and l.external_id=external_product;
  if not found then return false; end if;
  update public.products set name=coalesce(remote_name,name),price_cents=coalesce(remote_price,price_cents),
    visible=case when remote_active then visible else false end
  where store_id=shop and id=target.product_id
    and (name is distinct from coalesce(remote_name,name)
      or price_cents is distinct from coalesce(remote_price,price_cents)
      or (visible and not remote_active));
  if remote_active and remote_stock is null then return true; end if;
  desired_stock:=case when remote_active then remote_stock else 0 end;
  if desired_stock<0 or observed_stock is null or observed_at is null then return true; end if;
  select stock into local_stock from public.variants
     where store_id=shop and id=target.variant_id for update;
  if local_stock is distinct from observed_stock or local_stock=desired_stock then return true; end if;
  select not exists (
     select 1 from public.orders o
     left join public.bling_order_exports e on e.store_id=o.store_id and e.order_id=o.id
     where o.store_id=shop and (o.stock_debited_at is not null or o.confirmed_at is not null)
       and coalesce(o.stock_debited_at,o.confirmed_at)>=(
         select x.enabled_at from public.bling_sync_settings x where x.store_id=shop)
       and o.status<>'canceled'
       and (e.state is distinct from 'sent' or e.updated_at>=observed_at)
       and o.items @> jsonb_build_array(jsonb_build_object('variant',target.variant_id::text))
   ) into stock_safe;
  if desired_stock>local_stock and not stock_safe then return true; end if;
  event_key:='bling:'||connection_generation::text||':'||
    encode(sha256(convert_to(external_product||':'||observed_at::text||':'||
       observed_stock::text||':'||desired_stock::text,'UTF8')),'hex');
  result:=public.commerce_apply_stock_operation(shop,'online',event_key,'erp_set',
    jsonb_build_array(jsonb_build_object('variant_id',target.variant_id,'quantity',desired_stock)));
  return result in ('applied','insufficient');
end $$;
revoke all on function public.bling_apply_product_snapshot(
 uuid,uuid,text,text,integer,boolean,integer,integer,timestamptz)
 from public,anon,authenticated;
grant execute on function public.bling_apply_product_snapshot(
 uuid,uuid,text,text,integer,boolean,integer,integer,timestamptz) to service_role;

-- AI retains its existing proposal/owner business validation. A checked, owner-only
-- SECURITY DEFINER context delegates service-role-only inventory and quota methods.
create or replace function public.ai_apply_creation(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare turn public.ai_turns%rowtype; result_id uuid; category uuid; item jsonb; label text; plan jsonb; target uuid; previous jsonb; product_row public.products%rowtype; variant_row public.variants%rowtype; order_row public.orders%rowtype; delta integer; balance integer; line record; action_name text; quota_reservation uuid; initial_variant uuid; effect_result text;
begin
  if auth.uid() is distinct from actor then raise exception 'AI_ACCESS'; end if;
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
    and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null) then raise exception 'AI_ACCESS'; end if;
  if not exists(select 1 from public.ai_config c where singleton and enabled and (not c.pilot_only or exists(select 1 from public.ai_pilot_stores p where p.store_id=shop))) then raise exception 'AI_DISABLED'; end if;
  if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
  -- Match commerce_apply_stock_operation lock ordering: store -> order/variants.
  -- Locking AI turn/order/variant first caused inversion against a checkout holding the store.
  perform 1 from public.stores where id=shop and owner_id=actor for update;
  if not found then raise exception 'AI_ACCESS'; end if;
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
    quota_reservation:=public.commerce_reserve_product_creation(shop,actor,req);
    insert into public.products(store_id,category_id,name,description,price_cents,photos,visible)
      values(shop,category,trim(plan->>'name'),coalesce(plan->>'description',''),(plan->>'price_cents')::int,'{}',false)
      returning id into result_id;
    for item in select value from jsonb_array_elements(plan->'variants') loop
      label:=trim(item->>'label');
      if (item->>'stock') is null or (item->>'stock')::int not between 0 and 2147483647 then raise exception 'AI_INPUT'; end if;
      insert into public.variants(store_id,product_id,label,stock,price_cents,attributes)
        values(shop,result_id,label,0,nullif(item->>'price_cents','')::int,coalesce(item->'attributes','{}'::jsonb))
        returning id into initial_variant;
      if (item->>'stock')::int>0 then
        effect_result:=public.commerce_apply_stock_operation(shop,'online','ai:initial:'||initial_variant::text,
          'receive',jsonb_build_array(jsonb_build_object('variant_id',initial_variant,'quantity',(item->>'stock')::int)));
        if effect_result<>'applied' then raise exception 'AI_STOCK_INITIALIZATION'; end if;
      end if;
    end loop;
    if not public.commercial_commit_product_usage(quota_reservation,req,result_id,actor) then
      raise exception 'COMMERCIAL_USAGE_COMMIT_DENIED'; end if;
  elsif plan->>'action' in ('update_product','adjust_stock','confirm_order','cancel_order') then
    action_name:=plan->>'action';target:=(plan->>'target_id')::uuid;previous:=plan->'expected';
    if target is null or jsonb_typeof(previous) is distinct from 'object' then raise exception 'AI_INPUT'; end if;
    if action_name='update_product' then
      select * into product_row from public.products where store_id=shop and id=target for update;
      if not found then raise exception 'AI_NOT_FOUND'; end if;
      if previous is distinct from jsonb_build_object('name',product_row.name,'description',product_row.description,'price_cents',product_row.price_cents,'visible',product_row.visible) then raise exception 'AI_STALE'; end if;
      if (plan->>'name' is not null and length(trim(plan->>'name')) not between 1 and 120) or
         (plan->>'description' is not null and length(plan->>'description')>3000) or
         (plan->>'price_cents' is not null and ((plan->>'price_cents')::int not between 0 and 100000000)) then raise exception 'AI_INPUT'; end if;
      update public.products set name=coalesce(trim(plan->>'name'),name),description=coalesce(plan->>'description',description),
        price_cents=coalesce((plan->>'price_cents')::int,price_cents),visible=coalesce((plan->>'visible')::boolean,visible)
        where id=target and store_id=shop;
    elsif action_name='adjust_stock' then
      select * into variant_row from public.variants where store_id=shop and id=target for update;
      if not found then raise exception 'AI_NOT_FOUND'; end if;
      if previous is distinct from jsonb_build_object('stock',variant_row.stock) then raise exception 'AI_STALE'; end if;
      delta:=(plan->>'stock_delta')::int;
      if delta is null or delta=0 or delta not between -1000000 and 1000000 or coalesce(length(trim(plan->>'reason')),0) not between 1 and 160 then raise exception 'AI_INPUT'; end if;
      effect_result:=public.commerce_apply_stock_operation(shop,'online','ai:adjust:'||req::text,
        'adjust',jsonb_build_array(jsonb_build_object('variant_id',target,'quantity',delta)));
      if effect_result<>'applied' then raise exception 'AI_TARGET'; end if;
    else
      -- Same inventory and status semantics as the merchant WhatsApp order RPCs.
      -- Lock the order and variations in deterministic order; all stock adjustments and confirmation are atomic.
      select * into order_row from public.orders where id=target and store_id=shop for update;
      if not found or order_row.channel<>'whatsapp' or order_row.status<>'requested' then raise exception 'AI_NOT_FOUND'; end if;
      if (previous->>'status') is distinct from order_row.status or
         (previous->>'confirmed_at')::timestamptz is distinct from order_row.confirmed_at or
         (previous->>'total_cents')::bigint is distinct from order_row.total_cents then raise exception 'AI_STALE'; end if;
      if action_name='confirm_order' and order_row.confirmed_at is not null then raise exception 'AI_STALE'; end if;
      -- Confirmed/fulfilled merchandise is not a physical return. Cancellation may
      -- only stop an unconfirmed order; restock requires inspected RMA approval.
      if action_name='cancel_order' and order_row.confirmed_at is not null then
        raise exception 'AI_PHYSICAL_RETURN_REQUIRES_INSPECTION';
      end if;
      if action_name='confirm_order' then
        if exists(select 1 from jsonb_to_recordset(order_row.items) as line(variant uuid,quantity integer)
          where line.variant is null or line.quantity is null or line.quantity<=0) then raise exception 'AI_INPUT'; end if;
        effect_result:=public.commerce_apply_stock_operation(shop,'whatsapp','ai:order:'||req::text,
          'sale',
          (select jsonb_agg(jsonb_build_object('variant_id',line.variant,'quantity',line.quantity))
             from jsonb_to_recordset(order_row.items) as line(variant uuid,quantity integer)),target);
        if effect_result<>'applied' then raise exception 'AI_TARGET'; end if;
      end if;
      if action_name='confirm_order' then update public.orders set confirmed_at=now() where id=target and store_id=shop;
      else update public.orders set status='canceled' where id=target and store_id=shop; end if;
    end if;
    result_id:=target;
  else raise exception 'AI_INPUT'; end if;
  update public.ai_turns set applied_at=now(),applied_id=result_id where store_id=shop and id=req;
  return result_id;
end $$;

-- Exactly ONE public product creation entry point: merchant editor calls
-- save_catalog_product_cost -> save_catalog_product. That canonical writer
-- reserves, creates, receives inventory and commits use in one transaction.
-- Adão's competing commercial_save_catalog_product_atomic reserves BEFORE
-- calling the same writer; leave it unreachable by API roles until Adão
-- delegates without a second reservation. Do not weaken private usage gates.
DO $guard$
BEGIN
 IF to_regprocedure('public.commercial_save_catalog_product_atomic(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)') IS NULL
 THEN RAISE EXCEPTION 'COMMERCIAL_ATOMIC_ALTERNATIVE_MISSING'; END IF;
 REVOKE ALL ON FUNCTION public.commercial_save_catalog_product_atomic(
   uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,boolean)
   FROM PUBLIC,anon,authenticated,service_role;
 IF to_regprocedure('public.commercial_save_catalog_product_cost(uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,uuid)') IS NOT NULL THEN
   REVOKE ALL ON FUNCTION public.commercial_save_catalog_product_cost(
     uuid,uuid,uuid,uuid,text,text,integer,text[],jsonb,text,text,integer,integer,uuid,uuid)
     FROM PUBLIC,anon,authenticated,service_role;
 END IF;
END $guard$;
