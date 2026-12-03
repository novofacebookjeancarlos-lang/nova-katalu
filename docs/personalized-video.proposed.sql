-- Candidato de homologação: instalar após schema, invoice, coverage, checkout e usage.
-- Reserva de armazenamento, franquia por ciclo, autorização e conciliação.
begin;
create table personalized_private.video_grants (
  id uuid primary key default gen_random_uuid(),store_id uuid not null,cycle_id uuid not null,video_id uuid not null,
  session_hash text not null check(session_hash ~ '^[0-9a-f]{64}$'),
  ip_hash text not null check(ip_hash ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz not null default now(),expires_at timestamptz not null,
  viewed_at timestamptz,
  foreign key(store_id,cycle_id) references public.personalized_video_cycles(store_id,id),
  foreign key(store_id,video_id) references public.personalized_videos(store_id,id)
);
create index video_grants_rate_ip on personalized_private.video_grants(store_id,ip_hash,issued_at desc);
create index video_grants_rate_session on personalized_private.video_grants(store_id,session_hash,issued_at desc);
create index video_grants_cycle on personalized_private.video_grants(cycle_id,issued_at desc);
alter table personalized_private.video_grants enable row level security;
revoke all on personalized_private.video_grants from public,anon,authenticated,service_role;

create function personalized_private.video_right(shop uuid, require_paid_cycle boolean)
returns public.personalized_contract_terms language plpgsql security definer set search_path='' as $$
declare t public.personalized_contract_terms%rowtype;
  today date:=(now() at time zone 'America/Sao_Paulo')::date;
begin
  if not exists(select 1 from public.stores x where x.id=shop and x.suspended_at is null) or
    not (public.store_access_allowed(shop) or exists(select 1 from public.legacy_lifetime_grants l where l.store_id=shop and l.revoked_at is null))
    then raise exception 'Plano base indisponível'; end if;
  select terms.* into t from public.subscriptions s
    join public.personalized_contract_state st on st.contract_id=s.id and st.store_id=s.store_id
    join public.personalized_contract_terms terms on terms.id=st.active_terms_id and terms.contract_id=s.id and terms.store_id=s.store_id
    join public.platform_billing_environment cfg on cfg.singleton=true and cfg.environment=s.provider_environment
    where s.store_id=shop and s.kind='video' and s.provider_id is not null and s.status in ('active','late')
      and s.paid_until is not null and (s.paid_until>=today or
        (not require_paid_cycle and not s.cancel_at_period_end and s.grace_until>=today))
      and exists(select 1 from public.billing_charges c where c.entitlement_id=s.id and c.store_id=shop
        and c.personalized_terms_id=terms.id and c.status='paid' and c.due_on<=today);
  if not found then raise exception 'Pacote de vídeo sem cobertura'; end if;
  return t;
end $$;
revoke all on function personalized_private.video_right(uuid,boolean) from public,anon,authenticated,service_role;

create function personalized_private.ensure_video_cycle(shop uuid, contract uuid) returns void
language plpgsql security definer set search_path='' as $$
declare s public.subscriptions%rowtype; t public.personalized_contract_terms%rowtype; due date;
begin
  perform personalized_private.lock_shop(shop);
  select * into s from public.subscriptions x where x.id=contract and x.store_id=shop and x.kind='video';
  if not found or s.status<>'active' or s.paid_until is null then return; end if;
  select terms.* into t from public.personalized_contract_state st join public.personalized_contract_terms terms
    on terms.id=st.active_terms_id where st.contract_id=contract and st.store_id=shop;
  if not found then return; end if;
  select max(c.due_on) into due from public.billing_charges c where c.entitlement_id=contract and c.store_id=shop
    and c.personalized_terms_id=t.id and c.status='paid' and c.due_on<=(now() at time zone 'America/Sao_Paulo')::date;
  if due is null or due>s.paid_until then return; end if;
  insert into public.personalized_video_cycles(store_id,contract_id,terms_id,period_start,period_end,max_views)
    values(shop,contract,t.id,due,s.paid_until,t.max_views_per_cycle)
    on conflict(contract_id,period_start) do update set period_end=excluded.period_end
      where personalized_video_cycles.terms_id=excluded.terms_id;
end $$;
revoke all on function personalized_private.ensure_video_cycle(uuid,uuid) from public,anon,authenticated,service_role;

create function public.reserve_personalized_video(shop uuid,actor uuid,product uuid,reservation uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare t public.personalized_contract_terms%rowtype; n int;
begin
  perform personalized_private.lock_shop(shop);
  if reservation is null or not exists(select 1 from public.stores x where x.id=shop and x.owner_id=actor)
    or not exists(select 1 from public.products p where p.id=product and p.store_id=shop)
    then raise exception 'Produto indisponível'; end if;
  t:=personalized_private.video_right(shop,true);
  if exists(select 1 from public.personalized_videos x where x.id=reservation)
    then raise exception 'Reserva já iniciada; consulte o status'; end if;
  select count(*)::int into n from public.personalized_videos v where v.store_id=shop and v.status<>'deleted';
  if n>=t.max_videos then raise exception 'Limite de vídeos: % de %',n,t.max_videos; end if;
  -- Reserva única antes da chamada externa. Resposta incerta mantém a vaga.
  insert into public.personalized_videos(id,store_id,product_id,status,upload_expires_at)
    values(reservation,shop,product,'uploading',now()+interval '30 minutes');
  insert into public.personalized_usage_counters(store_id,video_slots) values(shop,n+1)
    on conflict(store_id) do update set video_slots=excluded.video_slots,updated_at=now();
  return reservation;
end $$;
revoke all on function public.reserve_personalized_video(uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.reserve_personalized_video(uuid,uuid,uuid,uuid) to service_role;

create function public.mark_personalized_video_deleted(shop uuid,video uuid,remote_uid text)
returns void language plpgsql security definer set search_path='' as $$
declare n int;
begin
  perform personalized_private.lock_shop(shop);
  update public.personalized_videos v set status='deleted',updated_at=now()
    where v.store_id=shop and v.id=video and v.cloudflare_uid=remote_uid
      and v.status in ('deleting','rejected','deleted');
  if not found then raise exception 'Exclusão não confirmada'; end if;
  select count(*)::int into n from public.personalized_videos v where v.store_id=shop and v.status<>'deleted';
  update public.personalized_usage_counters set video_slots=n,updated_at=now() where store_id=shop;
end $$;
revoke all on function public.mark_personalized_video_deleted(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.mark_personalized_video_deleted(uuid,uuid,text) to service_role;

-- O servidor retorna só token assinado. O UID não é exposto nas APIs públicas.
create function public.reserve_personalized_playback(shop uuid,video uuid,session_key text,ip_key text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.personalized_contract_terms%rowtype; c public.personalized_video_cycles%rowtype;
  v public.personalized_videos%rowtype; today date:=(now() at time zone 'America/Sao_Paulo')::date;
  official bigint; tail bigint; issued bigint; grant_id uuid; expires timestamptz;
begin
  perform personalized_private.lock_shop(shop);
  if session_key is null or session_key !~ '^[0-9a-f]{64}$' or ip_key is null or ip_key !~ '^[0-9a-f]{64}$'
    then raise exception 'Sessão inválida'; end if;
  begin t:=personalized_private.video_right(shop,true);
  exception when raise_exception then return jsonb_build_object('coverOnly',true); end;
  select * into v from public.personalized_videos x where x.store_id=shop and x.id=video and x.status='ready';
  if not found or not exists(select 1 from public.products p join public.stores s on s.id=p.store_id
    where p.id=v.product_id and p.store_id=shop and p.visible and s.published is not null and s.onboarding_step=7)
    then return jsonb_build_object('coverOnly',true); end if;
  select * into c from public.personalized_video_cycles x where x.store_id=shop and x.contract_id=t.contract_id
    and x.terms_id=t.id and x.period_start<=today and x.period_end>=today order by x.period_start desc limit 1 for update;
  if not found then return jsonb_build_object('coverOnly',true); end if;
  if (select count(*) from personalized_private.video_grants g where g.store_id=shop and g.ip_hash=ip_key and g.issued_at>now()-interval '1 minute')>=30
    or (select count(*) from personalized_private.video_grants g where g.store_id=shop and g.session_hash=session_key and g.issued_at>now()-interval '1 minute')>=10
    then return jsonb_build_object('coverOnly',true); end if;
  official:=ceil(c.official_delivered_seconds::numeric/12)::bigint;
  select count(*) into tail from personalized_private.video_grants g where g.cycle_id=c.id and g.viewed_at is not null
    and g.viewed_at>coalesce(c.official_synced_at,'-infinity'::timestamptz);
  -- Reserva temporária reduz abuso entre coletas; não é view real nem cobrança.
  select count(*) into issued from personalized_private.video_grants g where g.cycle_id=c.id and g.viewed_at is null
    and g.expires_at>now();
  if official+tail+issued>=c.max_views then return jsonb_build_object('coverOnly',true); end if;
  expires:=least(now()+interval '60 seconds',((c.period_end+1)::timestamp at time zone 'America/Sao_Paulo'));
  if expires<=now() then return jsonb_build_object('coverOnly',true); end if;
  insert into personalized_private.video_grants(store_id,cycle_id,video_id,session_hash,ip_hash,expires_at)
    values(shop,c.id,video,session_key,ip_key,expires) returning id into grant_id;
  return jsonb_build_object('coverOnly',false,'grantId',grant_id,'uid',v.cloudflare_uid,'expiresAt',expires);
end $$;
revoke all on function public.reserve_personalized_playback(uuid,uuid,text,text) from public,anon,authenticated;
grant execute on function public.reserve_personalized_playback(uuid,uuid,text,text) to service_role;

create function public.record_personalized_view(grant_id uuid,session_key text,ip_key text)
returns boolean language plpgsql security definer set search_path='' as $$
declare g personalized_private.video_grants%rowtype;
begin
  select * into g from personalized_private.video_grants x where x.id=grant_id;
  if not found or g.session_hash is distinct from session_key or g.ip_hash is distinct from ip_key then return false; end if;
  perform personalized_private.lock_shop(g.store_id);
  update personalized_private.video_grants x set viewed_at=now() where x.id=grant_id and x.viewed_at is null
    and x.issued_at<=now()-interval '3 seconds' and x.expires_at>=now()
    returning * into g;
  if not found then return false; end if;
  insert into public.personalized_video_usage(store_id,cycle_id,video_id,estimated_views)
    values(g.store_id,g.cycle_id,g.video_id,1) on conflict(store_id,cycle_id,video_id) do update
      set estimated_views=personalized_video_usage.estimated_views+1;
  update public.personalized_video_cycles set estimated_views=estimated_views+1 where id=g.cycle_id and store_id=g.store_id;
  return true;
end $$;
revoke all on function public.record_personalized_view(uuid,text,text) from public,anon,authenticated;
grant execute on function public.record_personalized_view(uuid,text,text) to service_role;

-- Snapshot integral de minutos entregues desde início do ciclo até watermark.
-- Jobs reenviados não somam duas vezes; falhas de paginação não gravam valores.
create function public.reconcile_personalized_video_usage(shop uuid,cycle uuid,through_at timestamptz,observations jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare c public.personalized_video_cycles%rowtype; entry record; total_seconds bigint;
begin
  perform personalized_private.lock_shop(shop);
  select * into c from public.personalized_video_cycles x where x.store_id=shop and x.id=cycle for update;
  if not found or through_at is null or through_at>now() or through_at<(c.period_start::timestamp at time zone 'America/Sao_Paulo')
    or through_at>((c.period_end+1)::timestamp at time zone 'America/Sao_Paulo')
    or (c.official_synced_at is not null and through_at<=c.official_synced_at)
    or jsonb_typeof(observations) is distinct from 'array' or jsonb_array_length(observations)>1000 then return false; end if;
  if exists(select 1 from jsonb_to_recordset(observations) x(uid text,seconds bigint)
    left join public.personalized_videos v on v.store_id=shop and v.cloudflare_uid=x.uid
    where v.id is null or x.seconds is null or x.seconds<0)
    or exists(select 1 from jsonb_to_recordset(observations) x(uid text,seconds bigint) group by uid having count(*)>1)
    then raise exception 'Métricas divergentes'; end if;
  update public.personalized_video_usage set official_delivered_seconds=0,official_synced_at=through_at where store_id=shop and cycle_id=cycle;
  insert into public.personalized_video_usage(store_id,cycle_id,video_id,official_delivered_seconds,official_synced_at)
    select shop,cycle,v.id,x.seconds,through_at from jsonb_to_recordset(observations) x(uid text,seconds bigint)
      join public.personalized_videos v on v.store_id=shop and v.cloudflare_uid=x.uid
    on conflict(store_id,cycle_id,video_id) do update set official_delivered_seconds=excluded.official_delivered_seconds,official_synced_at=excluded.official_synced_at;
  select coalesce(sum(x.seconds),0)::bigint into total_seconds from jsonb_to_recordset(observations) x(uid text,seconds bigint);
  update public.personalized_video_cycles set official_delivered_seconds=total_seconds,official_synced_at=through_at where id=cycle and store_id=shop;
  return true;
end $$;
revoke all on function public.reconcile_personalized_video_usage(uuid,uuid,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.reconcile_personalized_video_usage(uuid,uuid,timestamptz,jsonb) to service_role;
commit;
