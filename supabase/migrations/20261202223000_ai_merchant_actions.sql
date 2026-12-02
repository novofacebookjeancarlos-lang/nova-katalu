-- Operações explícitas com proposta persistida e confirmação idempotente.
-- Repete as invariantes do estoque e do pedido WhatsApp, nunca toca pagamento online.
create function public.ai_stock_delta(shop uuid, variation uuid, quantity integer, reason text)
returns integer language plpgsql security invoker set search_path='' as $$
declare balance integer;
begin
 if quantity is null or quantity=0 or reason is null or length(trim(reason)) not between 1 and 160 then raise exception 'AI_STOCK'; end if;
 update public.variants set stock=stock+quantity where id=variation and store_id=shop and stock::bigint+quantity between 0 and 2147483647 returning stock into balance;
 if not found then raise exception 'AI_STOCK'; end if;
 insert into public.stock_adjustments(store_id,variant_id,delta,balance,reason) values(shop,variation,quantity,balance,trim(reason));
 return balance;
end $$;

create function public.ai_confirm_turn(shop uuid, actor uuid, req uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare turn public.ai_turns%rowtype; plan jsonb; patch jsonb; expected jsonb; actual jsonb; target uuid; selected public.orders%rowtype; item record; variation public.variants%rowtype;
begin
 if not exists(select 1 from public.stores s where s.id=shop and s.owner_id=actor and s.onboarding_step>=6 and s.suspended_at is null)
   or not public.store_access_allowed(shop) then raise exception 'AI_ACCESS'; end if;
 if not exists(select 1 from public.ai_config c where singleton and enabled and (not c.pilot_only or exists(select 1 from public.ai_pilot_stores p where p.store_id=shop))) then raise exception 'AI_DISABLED'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 select * into turn from public.ai_turns where id=req and store_id=shop and actor_id=actor and state='complete' and mode='assistant' for update;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 if turn.applied_at is not null then return turn.applied_id; end if;
 plan:=turn.proposal;
 if plan is null then raise exception 'AI_INPUT'; end if;
 if plan->>'action' in ('create_product','create_category') then return public.ai_apply_creation(shop,actor,req); end if;
 target:=(plan->>'target_id')::uuid;expected:=plan->'expected';
 if target is null or jsonb_typeof(expected) is distinct from 'object' then raise exception 'AI_INPUT'; end if;
 case plan->>'action'
 when 'edit_product' then
   patch:=plan->'patch';
   if jsonb_typeof(patch) is distinct from 'object' or patch='{}'::jsonb or (patch-'name'-'description'-'price_cents'-'visible')<>'{}'::jsonb then raise exception 'AI_INPUT'; end if;
   select jsonb_build_object('name',p.name,'description',p.description,'price_cents',p.price_cents,'sale_price_cents',p.sale_price_cents,'visible',p.visible) into actual
   from public.products p where p.id=target and p.store_id=shop for update;
   if not found then raise exception 'AI_NOT_FOUND'; end if;
   if not (actual @> expected) or exists(select 1 from jsonb_object_keys(patch) as keys(key) where not (expected ? keys.key)) then raise exception 'AI_STALE'; end if;
   if patch ? 'price_cents' and (not (expected ? 'sale_price_cents') or ((actual->>'sale_price_cents') is not null and (actual->>'sale_price_cents')::int >= (patch->>'price_cents')::int)) then raise exception 'AI_PROMO_PRICE'; end if;
   update public.products set name=case when patch?'name' then trim(patch->>'name') else name end,
    description=case when patch?'description' then patch->>'description' else description end,
    price_cents=case when patch?'price_cents' then (patch->>'price_cents')::int else price_cents end,
    visible=case when patch?'visible' then (patch->>'visible')::boolean else visible end
    where id=target and store_id=shop;
 when 'rename_category' then
   select jsonb_build_object('name',c.name) into actual from public.categories c where c.id=target and c.store_id=shop for update;
   if not found then raise exception 'AI_NOT_FOUND'; end if;
   if actual is distinct from expected then raise exception 'AI_STALE'; end if;
   update public.categories set name=trim(plan->>'name') where id=target and store_id=shop;
 when 'adjust_stock' then
   select * into variation from public.variants where id=target and store_id=shop for update;
   if not found then raise exception 'AI_NOT_FOUND'; end if;
   if expected is distinct from jsonb_build_object('stock',variation.stock) then raise exception 'AI_STALE'; end if;
   perform public.ai_stock_delta(shop,target,(plan->>'delta')::int,plan->>'reason');
 when 'confirm_order','cancel_order' then
   select * into selected from public.orders where id=target and store_id=shop for update;
   if not found or selected.channel<>'whatsapp' or selected.status<>'requested' then raise exception 'AI_ORDER'; end if;
   if not (expected ? 'status') or not (expected ? 'confirmed_at') or selected.status is distinct from (expected->>'status') or selected.confirmed_at is distinct from (expected->>'confirmed_at')::timestamptz then raise exception 'AI_STALE'; end if;
   if plan->>'action'='confirm_order' then
     if selected.confirmed_at is not null then raise exception 'AI_ORDER'; end if;
     for item in select * from jsonb_to_recordset(selected.items) as line(variant uuid,quantity integer) order by variant loop
       if item.quantity is null or item.quantity<=0 then raise exception 'AI_ORDER'; end if;
       perform public.ai_stock_delta(shop,item.variant,-item.quantity,'Pedido '||target::text);
     end loop;
     update public.orders set confirmed_at=now() where id=target and store_id=shop;
   else
     if selected.confirmed_at is not null then
       for item in select * from jsonb_to_recordset(selected.items) as line(variant uuid,quantity integer) order by variant loop
         if item.quantity is null or item.quantity<=0 then raise exception 'AI_ORDER'; end if;
         perform public.ai_stock_delta(shop,item.variant,item.quantity,'Cancelamento '||target::text);
       end loop;
     end if;
     update public.orders set status='canceled' where id=target and store_id=shop;
   end if;
 else raise exception 'AI_INPUT';
 end case;
 update public.ai_turns set applied_at=now(),applied_id=target where id=req and store_id=shop;
 return target;
end $$;
revoke all on function public.ai_stock_delta(uuid,uuid,integer,text),public.ai_confirm_turn(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.store_access_allowed(uuid),public.ai_stock_delta(uuid,uuid,integer,text),public.ai_confirm_turn(uuid,uuid,uuid) to service_role;

grant insert on public.stock_adjustments to service_role;
