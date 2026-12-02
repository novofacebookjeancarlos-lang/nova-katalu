-- Additive extension: verified, stale-safe operations; existing product/category creation preserved.
create or replace function public.ai_apply_creation(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; result_id uuid; category uuid; item jsonb; label text; plan jsonb; target uuid; previous jsonb; product_row public.products%rowtype; variant_row public.variants%rowtype; order_row public.orders%rowtype; delta integer; balance integer; line record; action_name text; patch jsonb; field text; field_value text; store_row public.stores%rowtype; draft_snapshot jsonb; published_snapshot jsonb;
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
  elsif plan->>'action'='update_appearance' then
    patch:=plan->'patch';previous:=plan->'expected';
    if jsonb_typeof(patch) is distinct from 'object' or patch='{}'::jsonb or jsonb_typeof(previous) is distinct from 'object' then raise exception 'AI_INPUT'; end if;
    for field,field_value in select key,value from jsonb_each_text(patch) loop
      if jsonb_typeof(patch->field) is distinct from 'string' or not (
         (field='name' and length(trim(field_value)) between 1 and 120) or
         (field='headline' and length(field_value)<=180) or
         (field='accent' and field_value ~ '^#[0-9a-fA-F]{6}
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
) or
         (field='font' and field_value in ('moderno','editorial','classico')) or
         (field='radius' and field_value in ('sm','md','lg')) or
         (field='buttonStyle' and field_value in ('solid','outline')) or
         (field='layoutId' and field_value in ('geral','colecoes','fitness','sneakers','rituais'))
      ) then raise exception 'AI_INPUT'; end if;
    end loop;
    select * into store_row from public.stores where id=shop and owner_id=actor for update;
    if not found then raise exception 'AI_ACCESS'; end if;
    select jsonb_object_agg(k,coalesce(store_row.draft->k,'null'::jsonb)) into draft_snapshot from jsonb_object_keys(patch) as fields(k);
    if store_row.published is not null then
      select jsonb_object_agg(k,coalesce(store_row.published->k,'null'::jsonb)) into published_snapshot from jsonb_object_keys(patch) as fields(k);
    end if;
    if previous is distinct from jsonb_build_object('draft',draft_snapshot,'published',published_snapshot) then raise exception 'AI_STALE'; end if;
    -- Never publish unrelated drafts or a previously unpublished shop.
    update public.stores set draft=coalesce(draft,'{}'::jsonb)||patch,published=case when published is null then null else published||patch end where id=shop;
    result_id:=shop;
  elsif plan->>'action'='update_category' then
    target:=(plan->>'target_id')::uuid;
    select id into category from public.categories where id=target and store_id=shop and name=plan->'expected'->>'name' for update;
    if not found then raise exception 'AI_STALE'; end if;
    if coalesce(length(trim(plan->>'name')),0) not between 1 and 100 then raise exception 'AI_INPUT'; end if;
    update public.categories set name=trim(plan->>'name') where id=target and store_id=shop;
    result_id:=target;
  elsif plan->>'action'='update_variant' then
    target:=(plan->>'target_id')::uuid;previous:=plan->'expected';
    select * into variant_row from public.variants where id=target and store_id=shop for update;
    if not found then raise exception 'AI_NOT_FOUND'; end if;
    if previous is distinct from jsonb_build_object('label',variant_row.label,'price_cents',variant_row.price_cents) then raise exception 'AI_STALE'; end if;
    if (plan->>'name' is not null and length(trim(plan->>'name')) not between 1 and 120) or
       (plan->>'price_cents' is not null and (plan->>'price_cents')::integer not between 0 and 100000000) then raise exception 'AI_INPUT'; end if;
    update public.variants set label=coalesce(trim(plan->>'name'),label),price_cents=case when coalesce((plan->>'inherit_price')::boolean,false) then null else coalesce((plan->>'price_cents')::integer,price_cents) end where id=target and store_id=shop;
    result_id:=target;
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

create or replace function public.ai_financial_report(start_on date,end_on date,filter_shop uuid)
returns jsonb language sql stable security invoker set search_path='' as $$
 with filtered as (
 select t.*,coalesce(t.cost_nano_usd,public.ai_cost_nano(t.model,t.mode,t.usage)) as measured
 from public.ai_turns t
 where (filter_shop is null or t.store_id=filter_shop)
 and (start_on is null or t.created_at>=start_on::timestamp at time zone 'America/Sao_Paulo')
 and (end_on is null or t.created_at<(end_on+1)::timestamp at time zone 'America/Sao_Paulo')
 ), totals as (
 select coalesce(sum(measured) filter(where state<>'reserved'),0) as cost_nano_usd,
 coalesce(sum(measured::numeric*pricing_fx_milli/1000) filter(where state<>'reserved'),0) as cost_brl_nano,
 coalesce(sum(case when state='complete' then case when reserved_credits>0 then paid_credits else charge_cents*10 end else 0 end),0) as paid_credits,
 coalesce(sum(free_credits),0) as free_credits,
 count(*) filter(where state<>'reserved' and measured is null and (state='complete' or model is not null)) as unknown_costs,
 count(*) filter(where metering_review) as review_count,
 coalesce(sum(case when coalesce(usage->>'input_tokens','')~'^[0-9]{1,8}$' then (usage->>'input_tokens')::bigint else 0 end),0) as input_tokens,
 coalesce(sum(case when coalesce(usage->>'output_tokens','')~'^[0-9]{1,8}$' then (usage->>'output_tokens')::bigint else 0 end),0) as output_tokens
 from filtered
 ), topup_rows as (
 select t.id,t.store_id,t.amount_cents,t.state,t.created_at,t.credited_at
 from public.ai_topups t where (filter_shop is null or t.store_id=filter_shop)
 and (start_on is null or coalesce(t.credited_at,t.created_at)>=start_on::timestamp at time zone 'America/Sao_Paulo')
 and (end_on is null or coalesce(t.credited_at,t.created_at)<(end_on+1)::timestamp at time zone 'America/Sao_Paulo')
 ), rank_rows as (
 select f.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,
 count(*) filter(where f.state='complete') as completed,
 coalesce(sum(f.measured) filter(where f.state<>'reserved'),0) as cost_nano_usd,
 coalesce(sum(f.measured::numeric*f.pricing_fx_milli/1000) filter(where f.state<>'reserved'),0) as cost_brl_nano,
 coalesce(sum(case when f.state='complete' then case when f.reserved_credits>0 then f.paid_credits else f.charge_cents*10 end else 0 end),0) as paid_credits,
 coalesce(sum(f.free_credits),0) as free_credits
 from filtered f join public.stores s on s.id=f.store_id group by f.store_id,s.draft,s.slug
 order by cost_nano_usd desc,f.store_id limit 25
 ), recent as (
 select t.id,t.store_id,coalesce(nullif(s.draft->>'name',''),s.slug) as store_name,s.slug,t.mode,t.purpose,t.state,t.model,t.created_at,t.charge_cents,t.reserved_credits,
 case when t.state='complete' then case when t.reserved_credits>0 then t.paid_credits else t.charge_cents*10 end else 0 end as paid_credits,
 t.free_credits,t.metering_review,t.measured as cost_nano_usd,t.measured::numeric*t.pricing_fx_milli/1000 as cost_brl_nano,
 case when t.mode='studio' then t.purpose when t.proposal->>'action' in ('create_product','create_category','update_product','adjust_stock','confirm_order','cancel_order','update_category','update_variant','update_appearance') then t.proposal->>'action' else 'chat' end as operation,
 t.applied_at is not null as applied
 from filtered t join public.stores s on s.id=t.store_id order by t.created_at desc,t.id desc limit 100
 )
 select jsonb_build_object(
 'summary',to_jsonb(totals)||jsonb_build_object('topups_cents',coalesce((select sum(amount_cents) from topup_rows where state='received'),0),
 'available_credits',coalesce((select sum(balance_cents*10+credit_remainder) from public.ai_wallets where filter_shop is null or store_id=filter_shop),0),
 'reserved_paid_credits',coalesce((select sum(case when reserved_credits>0 then reserved_paid_credits else charge_cents*10 end) from public.ai_turns where state='reserved' and (filter_shop is null or store_id=filter_shop)),0)),
 'ranking',coalesce((select jsonb_agg(to_jsonb(r) order by r.cost_nano_usd desc,r.store_id) from rank_rows r),'[]'::jsonb),
 'turns',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc) from recent r),'[]'::jsonb),
 'topups',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id desc) from (select * from topup_rows order by created_at desc,id desc limit 100) r),'[]'::jsonb)
 ) from totals;
$$;
revoke all on function public.ai_financial_report(date,date,uuid) from public,anon,authenticated;
grant execute on function public.ai_financial_report(date,date,uuid) to service_role;
