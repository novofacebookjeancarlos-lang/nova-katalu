-- Bulk AI pilot, same wallet, pricing snapshots and cost ledger as Katálu IA.
-- No new commercial price. Explicit feature/pilot access required.
create table public.ai_bulk_batches (
 id uuid primary key, store_id uuid not null references public.stores(id),
 actor_id uuid not null references auth.users(id), kind text not null check(kind in ('photo','description')),
 prompt text not null check(length(prompt) between 1 and 500),
 cap_each integer not null check(cap_each between 50 and 1000000),
 pricing_version text not null, created_at timestamptz not null default now(),
 unique(store_id,id)
);
alter table public.ai_turns add column bulk_batch_id uuid;
alter table public.ai_turns add constraint ai_turns_bulk_batch_fk foreign key(store_id,bulk_batch_id) references public.ai_bulk_batches(store_id,id);
create index ai_turns_bulk_batch_idx on public.ai_turns(bulk_batch_id) where bulk_batch_id is not null;
create table public.ai_bulk_items (
 id uuid primary key, store_id uuid not null, batch_id uuid not null,
 product_id uuid not null, original jsonb not null, state text not null default 'queued'
   check(state in ('queued','running','review','failed','uncertain','applied','discarded','expired')),
 result_text text, expires_at timestamptz, started_at timestamptz, cleaned_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(store_id,batch_id) references public.ai_bulk_batches(store_id,id),
 foreign key(store_id,id) references public.ai_turns(store_id,id),
 unique(batch_id,product_id)
);
-- Product may be deleted later; immutable snapshot remains for audit, no cascade into money records.
create index ai_bulk_items_queue on public.ai_bulk_items(state,created_at);
create index ai_bulk_items_cleanup on public.ai_bulk_items(expires_at) where cleaned_at is null;
create index ai_bulk_batches_store on public.ai_bulk_batches(store_id,created_at desc);
alter table public.ai_bulk_batches enable row level security;
alter table public.ai_bulk_items enable row level security;
revoke all on public.ai_bulk_batches,public.ai_bulk_items from public,anon,authenticated;
grant select,insert,update on public.ai_bulk_batches,public.ai_bulk_items to service_role;

create function public.ai_bulk_access(shop uuid,actor uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select public.upgrade_entitlement_allowed(shop,'bulk_ai')
  and exists(select 1 from public.stores where id=shop and owner_id=actor and onboarding_step>=6 and suspended_at is null)
  and exists(select 1 from public.ai_config c where singleton and enabled and metered_enabled
    and (not c.pilot_only or exists(select 1 from public.ai_pilot_stores p where p.store_id=shop)))
$$;

-- Quote and reserve use identical arithmetic, ledger units, config snapshot and wallet locks.
create function public.ai_bulk_quote(shop uuid,actor uuid,operation text,quantity integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; cap integer; available bigint; free_left bigint; used bigint;
 version text; week_start timestamptz:=date_trunc('week',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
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
 select coalesce(sum(case when state='reserved' then reserved_free_credits else free_credits end),0) into used
 from public.ai_turns where store_id=shop and created_at>=week_start and state in ('reserved','complete') and reserved_credits>0;
 free_left:=case when exists(select 1 from public.ai_weekly_credit_exclusions where store_id=shop) then 0 else greatest(0,cfg.weekly_credits-used) end;
 return jsonb_build_object('capEach',cap,'total',cap*quantity,'free',free_left,'balance',available,
   'affordable',free_left+case when cfg.paid_enabled then available else 0 end>=cap*quantity,'version',version);
end $$;

create function public.ai_bulk_reserve(shop uuid,actor uuid,batch uuid,operation text,content text,
 product_ids uuid[],expected_cap integer,expected_version text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare cfg public.ai_config%rowtype; quote jsonb; existing public.ai_bulk_batches%rowtype; item uuid; p public.products%rowtype;
 n integer:=cardinality(product_ids); cap integer; free_left bigint; balance bigint; free_part integer; paid_part integer;
 day_start timestamptz:=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo';
begin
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
 quote:=public.ai_bulk_quote(shop,actor,operation,n);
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
   free_part:=least(cap,free_left)::int;paid_part:=cap-free_part;free_left:=free_left-free_part;balance:=balance-paid_part;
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

-- Item claim is idempotent and serial per shop; a lost response is never automatically retried.
create function public.ai_bulk_claim(shop uuid,actor uuid,batch uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare item public.ai_bulk_items%rowtype;
begin
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 perform 1 from public.ai_bulk_batches where id=batch and store_id=shop and actor_id=actor for update;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 if exists(select 1 from public.ai_wallets where store_id=shop and blocked_at is not null) then raise exception 'AI_WALLET_REVIEW'; end if;
 if exists(select 1 from public.ai_bulk_items where store_id=shop and state in ('running','uncertain')) then raise exception 'AI_BUSY'; end if;
 select * into item from public.ai_bulk_items where batch_id=batch and store_id=shop and state='queued' order by created_at,id limit 1 for update skip locked;
 if not found then return null; end if;
 update public.ai_bulk_items set state='running',started_at=now() where id=item.id;
 return to_jsonb(item);
end $$;

-- Finish and settlement in a single transaction using the existing metered ledger.
create function public.ai_bulk_finish(shop uuid,item_id uuid,ok boolean,answer text,object_key text,model_name text,model_usage jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare item public.ai_bulk_items%rowtype; turn public.ai_turns%rowtype; operation text;
begin
 select * into item from public.ai_bulk_items where id=item_id and store_id=shop for update;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 if item.state not in ('running','uncertain') then return; end if;
 select kind into operation from public.ai_bulk_batches where id=item.batch_id and store_id=shop;
 if ok and ((operation='photo' and object_key is distinct from ('vitrina-bulk-ai/'||shop::text||'/'||item_id::text||'.webp'))
   or (operation='description' and (answer is null or length(answer) not between 1 and 3000))) then raise exception 'AI_OUTPUT'; end if;
 perform public.ai_finish_metered(shop,item_id,ok,answer,null,object_key,model_name,model_usage);
 select * into turn from public.ai_turns where id=item_id and store_id=shop;
 update public.ai_bulk_items set state=case when turn.state='complete' then 'review' else 'failed' end,
   result_text=case when turn.state='complete' and operation='description' then answer else null end,
   expires_at=now()+interval '1 hour' where id=item_id;
end $$;

create function public.ai_bulk_discard(shop uuid,actor uuid,batch uuid,item_id uuid default null)
returns void language plpgsql security invoker set search_path='' as $$
declare item public.ai_bulk_items%rowtype;
begin
 if not exists(select 1 from public.stores where id=shop and owner_id=actor) then raise exception 'AI_ACCESS'; end if;
 perform 1 from public.ai_bulk_batches where id=batch and store_id=shop and actor_id=actor for update;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 for item in select * from public.ai_bulk_items where store_id=shop and batch_id=batch and (item_id is null or id=item_id) and state in ('queued','review') for update loop
   if item.state='queued' then perform public.ai_finish_metered(shop,item.id,false,null,null,null,null,'{}'::jsonb); end if;
   update public.ai_bulk_items set state='discarded',expires_at=now() where id=item.id;
 end loop;
end $$;

create function public.ai_bulk_apply(shop uuid,actor uuid,item_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare item public.ai_bulk_items%rowtype; p public.products%rowtype; operation text; asset text;
begin
 if not public.ai_bulk_access(shop,actor) then raise exception 'AI_ACCESS'; end if;
 select i.* into item from public.ai_bulk_items i join public.ai_bulk_batches b on b.id=i.batch_id and b.store_id=i.store_id
   where i.id=item_id and i.store_id=shop and b.actor_id=actor for update of i;
 if not found then raise exception 'AI_NOT_FOUND'; end if;
 if item.state='applied' then return; end if;
 if item.state<>'review' or item.expires_at<=now() then raise exception 'AI_STALE'; end if;
 select * into p from public.products where id=item.product_id and store_id=shop for update;
 if not found or jsonb_build_object('name',p.name,'description',p.description,'photos',p.photos,'category_id',p.category_id,'price_cents',p.price_cents,'visible',p.visible) is distinct from item.original then raise exception 'AI_STALE'; end if;
 select kind into operation from public.ai_bulk_batches where id=item.batch_id and store_id=shop;
 if operation='photo' then
   if cardinality(p.photos)>=5 then raise exception 'AI_TARGET'; end if;
   asset:='https://kataluu.com.br/api/media?key=vitrina-media%2F'||shop::text||'%2Fproduct%2F'||item_id::text||'.webp';
   update public.products set photos=array_append(photos,asset) where id=p.id and store_id=shop;
 else
   update public.products set description=item.result_text where id=p.id and store_id=shop;
 end if;
 update public.ai_turns set applied_at=now(),applied_id=p.id where id=item_id and store_id=shop;
 update public.ai_bulk_items set state='applied',expires_at=now() where id=item_id;
end $$;

revoke all on function public.ai_bulk_access(uuid,uuid),public.ai_bulk_quote(uuid,uuid,text,integer),
 public.ai_bulk_reserve(uuid,uuid,uuid,text,text,uuid[],integer,text),public.ai_bulk_claim(uuid,uuid,uuid),
 public.ai_bulk_finish(uuid,uuid,boolean,text,text,text,jsonb),public.ai_bulk_discard(uuid,uuid,uuid,uuid),
 public.ai_bulk_apply(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.ai_bulk_access(uuid,uuid),public.ai_bulk_quote(uuid,uuid,text,integer),
 public.ai_bulk_reserve(uuid,uuid,uuid,text,text,uuid[],integer,text),public.ai_bulk_claim(uuid,uuid,uuid),
 public.ai_bulk_finish(uuid,uuid,boolean,text,text,text,jsonb),public.ai_bulk_discard(uuid,uuid,uuid,uuid),
 public.ai_bulk_apply(uuid,uuid,uuid) to service_role;
