-- Canonical paid-only AI financial authority. Install after Adão rights + Roberto fenced writer.
BEGIN;
LOCK TABLE public.ai_config IN EXCLUSIVE MODE;
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.ai_turns WHERE state='reserved') THEN
  RAISE EXCEPTION 'AI_PENDING_RESERVATIONS_REQUIRE_RECONCILIATION';
 END IF;
END $$;
DROP TRIGGER IF EXISTS ai_trial_on_signup ON auth.users;
DROP TRIGGER IF EXISTS ai_trial_reserve_settle ON public.ai_turns;
CREATE OR REPLACE FUNCTION public.ai_trial_remaining(shop uuid) RETURNS integer LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT 0 $$;
UPDATE public.ai_config SET weekly_credits=0,weekly_images=0,weekly_text=0 WHERE singleton;
CREATE OR REPLACE FUNCTION ai_private.merchant_access(shop uuid,actor uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT commercial_private.owner_verified(shop,actor)
  AND coalesce((commercial_private.rights(shop)->>'allowed')::boolean,false)
$$;
CREATE OR REPLACE FUNCTION public.ai_bulk_access(shop uuid,actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT ai_private.merchant_access(shop,actor)
 AND EXISTS(SELECT 1 FROM public.ai_config c WHERE singleton AND enabled AND metered_enabled AND paid_enabled
 AND (NOT c.pilot_only OR EXISTS(SELECT 1 FROM public.ai_pilot_stores p WHERE p.store_id=shop)))
$$;
CREATE OR REPLACE FUNCTION public.finance_ai_reserve_operation(shop uuid, actor uuid, req uuid, convo uuid, channel text, goal text, content text, input_budget integer, output_budget integer)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ai_config%rowtype; used bigint; cap int; free_part int; paid_part int; available bigint; existing public.ai_turns%rowtype; scale numeric; floor_cap integer;
  day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
  perform personalized_private.lock_shop(shop);
  if not ai_private.merchant_access(shop,actor) then
    raise exception 'AI_ACCESS';
  end if;
  if channel not in ('assistant','studio') or goal not in ('chat','banner','category','product','logo') or
    (channel='assistant' and goal<>'chat') or (channel='studio' and goal='chat') or length(trim(content)) not between 1 and 3000 then
    raise exception 'AI_INPUT';
  end if;
  -- Curta transação serializa a reserva global, nunca a chamada externa.
  select * into cfg from public.ai_config where singleton for update;
  if not found or not cfg.enabled or not cfg.metered_enabled or not cfg.paid_enabled then raise exception 'AI_DISABLED'; end if;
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
  used:=0;
  select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop;
  if channel='studio' then
    -- Full worst-case reservation; never reduce the cap below provider budget.
    if available<cap then raise exception 'AI_CREDITS'; end if;
  end if;
  free_part:=0;
  paid_part:=cap-free_part;
  if paid_part>0 and (not cfg.paid_enabled or available<paid_part) then raise exception 'AI_CREDITS'; end if;
  if paid_part>0 then
    update public.ai_wallets set balance_cents=(available-paid_part)/10,credit_remainder=((available-paid_part)%10)::int where store_id=shop;
  end if;
  insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits,pricing_fx_milli,pricing_markup_milli,pricing_rates,pricing_version)
    values(req,shop,actor,convo,channel,goal,content,cap,free_part,paid_part,cfg.fx_milli,cfg.markup_milli,cfg.rates,'v4-'||cfg.fx_milli::text||'-'||cfg.markup_milli::text||'-'||md5(cfg.rates::text));
  return jsonb_build_object('reserved',true,'reserved_credits',cap);
end $function$;
CREATE FUNCTION public.finance_ai_settle_operation(shop uuid,req uuid,ok boolean,answer text,plan jsonb,object_key text,model_name text,model_usage jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE turn public.ai_turns%ROWTYPE; cost bigint; bill bigint; paid integer:=0; returned integer; balance bigint;
BEGIN
 PERFORM personalized_private.lock_shop(shop);
 SELECT * INTO turn FROM public.ai_turns WHERE id=req AND store_id=shop FOR UPDATE;
 IF NOT FOUND OR turn.reserved_credits<=0 OR turn.reserved_free_credits<>0 OR turn.reserved_paid_credits<>turn.reserved_credits
 THEN RAISE EXCEPTION 'AI_NOT_FOUND';END IF;
 IF turn.state<>'reserved' THEN RETURN;END IF;
 IF ok IS NULL OR jsonb_typeof(model_usage) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'AI_INPUT';END IF;
 IF ok AND (answer IS NULL OR length(answer)>12000 OR (turn.mode='studio' AND object_key IS NULL)) THEN RAISE EXCEPTION 'AI_OUTPUT';END IF;
 IF model_name IS NULL AND NOT ok AND NOT coalesce((model_usage->>'provider_attempted')::boolean,false) THEN
  cost:=0;bill:=0;
 ELSE
  cost:=public.ai_cost_nano_priced(model_name,turn.mode,model_usage,turn.pricing_rates);
  IF cost IS NULL THEN
   UPDATE public.ai_turns SET metering_review=true,model=model_name,usage=model_usage WHERE id=req AND store_id=shop;
   UPDATE public.ai_wallets SET blocked_at=coalesce(blocked_at,clock_timestamp()) WHERE store_id=shop;
   RETURN;
  END IF;
  bill:=greatest(50,ceil(cost::numeric*turn.pricing_fx_milli*turn.pricing_markup_milli/1000000000000)::bigint);
 END IF;
 IF bill>turn.reserved_paid_credits THEN
  UPDATE public.ai_turns SET metering_review=true,model=model_name,usage=model_usage,cost_nano_usd=cost WHERE id=req AND store_id=shop;
  UPDATE public.ai_wallets SET blocked_at=coalesce(blocked_at,clock_timestamp()) WHERE store_id=shop;
  RETURN;
 END IF;
 paid:=bill::integer;returned:=turn.reserved_paid_credits-paid;
 SELECT balance_cents*10+credit_remainder INTO STRICT balance FROM public.ai_wallets WHERE store_id=shop FOR UPDATE;
 UPDATE public.ai_wallets SET balance_cents=(balance+returned)/10,credit_remainder=((balance+returned)%10)::int WHERE store_id=shop;
 UPDATE public.ai_turns SET state=CASE WHEN ok THEN 'complete' ELSE 'failed' END,
 reply=CASE WHEN ok THEN answer ELSE NULL END,proposal=CASE WHEN ok THEN plan ELSE NULL END,
 image_key=CASE WHEN ok THEN object_key ELSE NULL END,model=model_name,usage=model_usage,finished_at=clock_timestamp(),
 cost_nano_usd=cost,free_credits=0,paid_credits=paid,metering_review=false WHERE id=req AND store_id=shop;
END $$;
CREATE OR REPLACE FUNCTION public.finance_ai_bulk_quote(shop uuid, actor uuid, operation text, quantity integer)
 RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg public.ai_config%rowtype; cap integer; available bigint; free_left bigint; used bigint;
 version text;
begin
 perform personalized_private.lock_shop(shop);
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 if operation not in ('photo','description') or quantity not between 1 and 5 then raise exception 'AI_INPUT'; end if;
 select * into cfg from public.ai_config where singleton for update;
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 if operation='photo' then
  cap:=ceil(6000::numeric*cfg.fx_milli*cfg.markup_milli/24000000*
    greatest((cfg.rates->>'image_text')::numeric/5000,(cfg.rates->>'image_input')::numeric/8000,(cfg.rates->>'image_output')::numeric/30000))::int;
 else
  cap:=ceil((16000::numeric*greatest((cfg.rates->>'text_input')::numeric,(cfg.rates->>'text_cached')::numeric,(cfg.rates->>'text_cache_30m')::numeric,(cfg.rates->>'text_cache_12h')::numeric)
      +1600::numeric*(cfg.rates->>'text_output')::numeric)*cfg.fx_milli*cfg.markup_milli/1000000000000)::int;
 end if;
 cap:=greatest(50,cap);
 if cap>1000000 then raise exception 'AI_LIMIT'; end if;
 version:='v4-'||cfg.fx_milli::text||'-'||cfg.markup_milli::text||'-'||md5(cfg.rates::text);
 insert into public.ai_wallets(store_id) values(shop) on conflict do nothing;
 select balance_cents*10+credit_remainder into available from public.ai_wallets where store_id=shop for update;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 free_left:=0;
 return jsonb_build_object('capEach',cap,'total',cap*quantity,'free',free_left,'balance',available,
   'affordable',free_left+case when cfg.paid_enabled then available else 0 end>=cap*quantity,'version',version);
end $function$;
create function public.finance_ai_bulk_reserve(shop uuid,actor uuid,batch uuid,operation text,content text,
 product_ids uuid[],expected_cap integer,expected_version text)
returns uuid language plpgsql security definer set search_path='' as $$
declare cfg public.ai_config%rowtype; quote jsonb; existing public.ai_bulk_batches%rowtype; item uuid; p public.products%rowtype;
 n integer:=cardinality(product_ids); cap integer; free_left bigint; balance bigint; free_part integer; paid_part integer;
 day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
 perform personalized_private.lock_shop(shop);
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 if n is null or n not between 1 and 5 or content is null or length(trim(content)) not between 1 and 500
   or (select count(distinct x) from unnest(product_ids) x)<>n then raise exception 'AI_INPUT'; end if;
 -- Same global config lock as ordinary AI requests; no partial reservations.
 select * into cfg from public.ai_config where singleton for update;
 select * into existing from public.ai_bulk_batches where id=batch;
 if found then
  if existing.store_id<>shop or existing.actor_id<>actor or existing.kind<>operation or existing.prompt<>trim(content)
    or existing.cap_each<>expected_cap or existing.pricing_version<>expected_version
    or (select array_agg(product_id order by product_id) from public.ai_bulk_items where batch_id=batch)
      is distinct from (select array_agg(x order by x) from unnest(product_ids) x) then raise exception 'AI_CONFLICT'; end if;
  return batch;
 end if;
 quote:=public.finance_ai_bulk_quote(shop,actor,operation,n);
 cap:=(quote->>'capEach')::int;
 if cap is distinct from expected_cap or quote->>'version' is distinct from expected_version then raise exception 'AI_QUOTE_CHANGED'; end if;
 if not (quote->>'affordable')::boolean then raise exception 'AI_CREDITS'; end if;
 if exists(select 1 from public.ai_turns where store_id=shop and state='reserved') then raise exception 'AI_BUSY'; end if;
 if (select count(*) from public.ai_turns where created_at>=day_start)+n>cfg.daily_global_limit
    or (operation='photo' and (select count(*) from public.ai_turns where mode='studio' and created_at>=day_start)+n>cfg.daily_image_limit)
    or (select count(*) from public.ai_turns where store_id=shop and created_at>=now()-interval '1 minute')+n>5 then raise exception 'AI_LIMIT'; end if;
 free_left:=(quote->>'free')::bigint;balance:=(quote->>'balance')::bigint;
 insert into public.ai_bulk_batches(id,store_id,actor_id,kind,prompt,cap_each,pricing_version)
 values(batch,shop,actor,operation,trim(content),cap,expected_version);
 foreach item in array product_ids loop
   select * into p from public.products where id=item and store_id=shop for share;
   if not found or (operation='photo' and (cardinality(p.photos)=0 or cardinality(p.photos)>=5)) then raise exception 'AI_TARGET'; end if;
   free_part:=0;paid_part:=cap-free_part;free_left:=free_left-free_part;balance:=balance-paid_part;
   if balance<0 or (paid_part>0 and not cfg.paid_enabled) then raise exception 'AI_CREDITS'; end if;
   declare turn_id uuid:=gen_random_uuid();
   begin
    insert into public.ai_turns(id,store_id,actor_id,conversation_id,mode,purpose,prompt,reserved_credits,reserved_free_credits,reserved_paid_credits,pricing_fx_milli,pricing_markup_milli,pricing_rates,pricing_version,bulk_batch_id)
     values(turn_id,shop,actor,batch,case when operation='photo' then 'studio' else 'assistant' end,
       case when operation='photo' then 'product' else 'chat' end,trim(content),cap,free_part,paid_part,cfg.fx_milli,cfg.markup_milli,cfg.rates,expected_version,batch);
    insert into public.ai_bulk_items(id,store_id,batch_id,product_id,original)
     values(turn_id,shop,batch,item,jsonb_build_object('name',p.name,'description',p.description,'photos',p.photos,'category_id',p.category_id,'price_cents',p.price_cents,'visible',p.visible));
   end;
 end loop;
 update public.ai_wallets set balance_cents=balance/10,credit_remainder=(balance%10)::int where store_id=shop;
 return batch;
end $$;
create function public.finance_ai_bulk_settle(shop uuid,item_id uuid,ok boolean,answer text,object_key text,model_name text,model_usage jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare item public.ai_bulk_items%rowtype; turn public.ai_turns%rowtype; operation text;
begin
 select * into item from public.ai_bulk_items where id=item_id and store_id=shop for update;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 if item.state not in ('running','uncertain') then return; end if;
 select kind into operation from public.ai_bulk_batches where id=item.batch_id and store_id=shop;
 if ok and ((operation='photo' and object_key is distinct from ('vitrina-bulk-ai/'||shop::text||'/'||item_id::text||'.webp'))
   or (operation='description' and (answer is null or length(answer) not between 1 and 3000))) then raise exception 'AI_OUTPUT'; end if;
 perform public.finance_ai_settle_operation(shop,item_id,ok,answer,null,object_key,model_name,model_usage);
 select * into turn from public.ai_turns where id=item_id and store_id=shop;
 update public.ai_bulk_items set state=case when turn.state='complete' then 'review' when turn.state='reserved' then 'uncertain' else 'failed' end,
   result_text=case when turn.state='complete' and operation='description' then answer else null end,
   expires_at=now()+interval '1 hour' where id=item_id;
end $$;
create or replace function public.ai_bulk_discard(shop uuid,actor uuid,batch uuid,item_id uuid default null)
returns void language plpgsql security definer set search_path='' as $$
declare item public.ai_bulk_items%rowtype;
begin
 if not exists(select 1 from public.stores where id=shop and owner_id=actor) then raise exception 'AI_ACCESS'; end if;
 perform 1 from public.ai_bulk_batches where id=batch and store_id=shop and actor_id=actor for update;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 perform personalized_private.lock_shop(shop);
 for item in select * from public.ai_bulk_items where store_id=shop and batch_id=batch and (item_id is null or id=item_id) and state in ('queued','review') for update loop
   if item.state='queued' then perform public.finance_ai_settle_operation(shop,item.id,false,null,null,null,null,'{}'::jsonb); end if;
   update public.ai_bulk_items set state='discarded',expires_at=now() where id=item.id;
 end loop;
end $$;
-- One monetary writer set; no legacy executable reserve/finish paths.
REVOKE ALL ON FUNCTION public.ai_reserve(uuid,uuid,uuid,uuid,text,text,text),
 public.ai_finish(uuid,uuid,boolean,text,jsonb,text,text,jsonb),
 public.ai_reserve_metered(uuid,uuid,uuid,uuid,text,text,text),
 public.ai_reserve_metered_v2(uuid,uuid,uuid,uuid,text,text,text,integer,integer),
 public.ai_finish_metered(uuid,uuid,boolean,text,jsonb,text,text,jsonb),
 public.ai_bulk_quote(uuid,uuid,text,integer),
 public.ai_bulk_reserve(uuid,uuid,uuid,text,text,uuid[],integer,text),
 public.ai_bulk_finish(uuid,uuid,boolean,text,text,text,jsonb)
 FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.finance_ai_reserve_operation(uuid,uuid,uuid,uuid,text,text,text,integer,integer),
 public.finance_ai_settle_operation(uuid,uuid,boolean,text,jsonb,text,text,jsonb),
 public.finance_ai_bulk_quote(uuid,uuid,text,integer),
 public.finance_ai_bulk_reserve(uuid,uuid,uuid,text,text,uuid[],integer,text),
 public.finance_ai_bulk_settle(uuid,uuid,boolean,text,text,text,jsonb)
 FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.finance_ai_reserve_operation(uuid,uuid,uuid,uuid,text,text,text,integer,integer),
 public.finance_ai_settle_operation(uuid,uuid,boolean,text,jsonb,text,text,jsonb),
 public.finance_ai_bulk_quote(uuid,uuid,text,integer),
 public.finance_ai_bulk_reserve(uuid,uuid,uuid,text,text,uuid[],integer,text),
 public.finance_ai_bulk_settle(uuid,uuid,boolean,text,text,text,jsonb) TO service_role;
COMMIT;
