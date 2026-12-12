-- Additive extension: verified, stale-safe operations; existing product/category creation preserved.
create or replace function public.ai_apply_creation(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; result_id uuid; category uuid; item jsonb; label text; plan jsonb; target uuid; previous jsonb; product_row public.products%rowtype; variant_row public.variants%rowtype; order_row public.orders%rowtype; delta integer; balance integer; line record; action_name text;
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
      update public.variants set stock=stock+delta where id=target and store_id=shop and stock::bigint+delta between 0 and 2147483647 returning stock into balance;
      if not found then raise exception 'AI_TARGET'; end if;
      insert into public.stock_adjustments(store_id,variant_id,delta,balance,reason) values(shop,target,delta,balance,trim(plan->>'reason'));
    else
      -- Same inventory and status semantics as the merchant WhatsApp order RPCs.
      -- Lock the order and variations in deterministic order; all stock adjustments and confirmation are atomic.
      select * into order_row from public.orders where id=target and store_id=shop for update;
      if not found or order_row.channel<>'whatsapp' or order_row.status<>'requested' then raise exception 'AI_NOT_FOUND'; end if;
      if (previous->>'status') is distinct from order_row.status or
         (previous->>'confirmed_at')::timestamptz is distinct from order_row.confirmed_at or
         (previous->>'total_cents')::bigint is distinct from order_row.total_cents then raise exception 'AI_STALE'; end if;
      if action_name='confirm_order' and order_row.confirmed_at is not null then raise exception 'AI_STALE'; end if;
      if action_name='confirm_order' or order_row.confirmed_at is not null then
        for line in select * from jsonb_to_recordset(order_row.items) as item(variant uuid,quantity integer) order by variant loop
          if line.variant is null or line.quantity is null or line.quantity<=0 then raise exception 'AI_INPUT'; end if;
          delta:=case when action_name='confirm_order' then -line.quantity else line.quantity end;
          update public.variants set stock=stock+delta where id=line.variant and store_id=shop and stock::bigint+delta between 0 and 2147483647 returning stock into balance;
          if not found then raise exception 'AI_TARGET'; end if;
          insert into public.stock_adjustments(store_id,variant_id,delta,balance,reason) values(shop,line.variant,delta,balance,case when action_name='confirm_order' then 'Pedido ' else 'Cancelamento ' end||target::text);
        end loop;
      end if;
      if action_name='confirm_order' then update public.orders set confirmed_at=now() where id=target and store_id=shop;
      else update public.orders set status='canceled' where id=target and store_id=shop; end if;
    end if;
    result_id:=target;
  else raise exception 'AI_INPUT'; end if;
  update public.ai_turns set applied_at=now(),applied_id=result_id where store_id=shop and id=req;
  return result_id;
end $$;
revoke all on function public.ai_apply_creation(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_apply_creation(uuid,uuid,uuid) to service_role;

-- Only the existing server role needs to record the same stock audit events as the merchant RPCs.
grant insert on public.stock_adjustments to service_role;
