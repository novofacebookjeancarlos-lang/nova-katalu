-- DAD-03, PAG-01: somente o plano base autoriza a IA já existente.
-- Preservar contratos e permissões anteriores; nenhum upgrade é ativado aqui.

-- Origem: 20261202232000_ai_metered_credits.sql
create or replace function public.ai_reserve(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used int; cents int:=0; existing public.ai_turns%rowtype;
  week_start timestamptz:=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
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
  if not found or not cfg.enabled or cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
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

-- Origem: 20261202232000_ai_metered_credits.sql
create or replace function public.ai_prepare_topup(shop uuid, actor uuid, cents integer, environment text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; sub public.subscriptions%rowtype; rec public.ai_topups%rowtype;
begin
 select * into cfg from public.ai_config where singleton for update;
 if not found or not cfg.enabled or not cfg.paid_enabled or not cfg.topups_enabled or (not cfg.metered_enabled and (cfg.text_cents<=0 or cfg.image_cents<=0)) then raise exception 'AI_DISABLED'; end if;
 if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
 if not exists(select 1 from public.stores where id=shop and owner_id=actor and suspended_at is null and onboarding_step>=6) then raise exception 'AI_ACCESS'; end if;
 select * into sub from public.subscriptions where store_id=shop and kind='plan' and status='active' and canceled_at is null and paid_until>=(now() at time zone 'America/Sao_Paulo')::date;
 if not found or sub.provider_environment<>environment or sub.customer_ref is null or sub.customer_ref !~ '^cus_[a-zA-Z0-9_]+$' then raise exception 'AI_CUSTOMER'; end if;
 if cents<cfg.minimum_topup_cents or cents>100000 then raise exception 'AI_AMOUNT'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into rec from public.ai_topups where store_id=shop and state in ('creating','pending');
 if found then return to_jsonb(rec); end if;
 insert into public.ai_topups(store_id,amount_cents,customer_ref,provider_environment) values(shop,cents,sub.customer_ref,environment) returning * into rec;
 return to_jsonb(rec);
end $$;

-- Origem: 20261202215500_ai_topups_control.sql
create or replace function public.ai_apply_image(shop uuid, actor uuid, req uuid, target uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; asset text; store public.stores%rowtype;
begin
 if not exists(select 1 from public.ai_config c where singleton and enabled and
   (not c.pilot_only or exists(select 1 from public.ai_pilot_stores p where p.store_id=shop))) then raise exception 'AI_DISABLED'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into store from public.stores s where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
 and exists(select 1 from public.subscriptions b where b.store_id=s.id and b.kind='plan' and b.status='active' and b.canceled_at is null and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date) for update;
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

-- Origem: 20261202234000_ai_confirmed_actions.sql
create or replace function public.ai_apply_creation(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; result_id uuid; category uuid; item jsonb; label text; plan jsonb; target uuid; previous jsonb; product_row public.products%rowtype; variant_row public.variants%rowtype; order_row public.orders%rowtype; delta integer; balance integer; line record; action_name text;
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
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

-- Origem: 20261203090000_ai_studio_and_minimum.sql
create or replace function public.ai_reserve_metered_v2(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text, input_budget integer, output_budget integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype; scale numeric; floor_cap integer;
  week_start timestamptz:=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
  day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  if not exists(select 1 from public.stores s join public.subscriptions b on b.store_id=s.id and b.kind='plan'
    where s.id=shop and s.owner_id=actor and s.suspended_at is null and s.onboarding_step>=6
      and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null) then
    raise exception 'AI_ACCESS';
  end if;
  if channel not in ('assistant','studio') or goal not in ('chat','banner','category','product','logo') or
    (channel='assistant' and goal<>'chat') or (channel='studio' and goal='chat') or length(trim(content)) not between 1 and 3000 then
    raise exception 'AI_INPUT';
  end if;
  -- Curta transação serializa a reserva global, nunca a chamada externa.
  select * into cfg from public.ai_config where singleton for update;
  if not found or not cfg.enabled or not cfg.metered_enabled then raise exception 'AI_DISABLED'; end if;
  if cfg.pilot_only and not exists(select 1 from public.ai_pilot_stores where store_id=shop) then raise exception 'AI_DISABLED'; end if;
  if exists(select 1 from public.ai_weekly_credit_exclusions where store_id=shop) then
    cfg.weekly_credits:=0;
  end if;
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
  scale:=cfg.fx_milli::numeric*cfg.markup_milli/24000000;
  if channel='assistant' then
    if input_budget is null and output_budget is null then cap:=ceil(300*scale*greatest((cfg.rates->>'text_input')::numeric/100,(cfg.rates->>'text_output')::numeric/500,(cfg.rates->>'text_cache_30m')::numeric/125,(cfg.rates->>'text_cache_12h')::numeric/250,(cfg.rates->>'text_cached')::numeric/10))::int;
    elsif input_budget is null or output_budget is null or input_budget not between 1 and 100000 or output_budget not between 1 and 1600 then raise exception 'AI_INPUT';
    else
      cap:=greatest(1,ceil((input_budget::numeric*greatest((cfg.rates->>'text_input')::numeric,(cfg.rates->>'text_cached')::numeric,(cfg.rates->>'text_cache_30m')::numeric,(cfg.rates->>'text_cache_12h')::numeric)+output_budget::numeric*(cfg.rates->>'text_output')::numeric)*cfg.fx_milli*cfg.markup_milli/1000000000000))::int;
    end if;
  else
    scale:=scale*greatest((cfg.rates->>'image_text')::numeric/5000,(cfg.rates->>'image_input')::numeric/8000,(cfg.rates->>'image_output')::numeric/30000);
    cap:=ceil(6000*scale)::int;floor_cap:=greatest(1,ceil(750*scale))::int;
  end if;
  cap:=greatest(50,cap);
  if cap not between 1 and 1000000 then raise exception 'AI_LIMIT'; end if;
  select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
    from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if channel='studio' then
    cap:=least(cap,greatest(0,cfg.weekly_credits-used)+case when cfg.paid_enabled then available else 0 end)::int;
    if cap<greatest(50,floor_cap) then raise exception 'AI_CREDITS'; end if;
  end if;
  free_part:=least(cap,greatest(0,cfg.weekly_credits-used))::int;
  paid_part:=cap-free_part;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits,pricing_fx_milli,pricing_markup_milli,pricing_rates,pricing_version)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part,cfg.fx_milli,cfg.markup_milli,cfg.rates,'v4-'||cfg.fx_milli::text||'-'||cfg.markup_milli::text||'-'||md5(cfg.rates::text));
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $$;
