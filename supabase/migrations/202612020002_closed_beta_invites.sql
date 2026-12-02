-- Beta fechado: cinco convites reais, sem misturar testes com cobranças Asaas.
-- SEG-02, SEG-03, DAD-02, SEG-18. Nunca criar pagamentos fictícios.
create table public.beta_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (length(email) between 5 and 254 and email=lower(btrim(email))),
  code_hash text not null unique check (length(code_hash)=64),
  issued_by uuid not null references auth.users(id),
  issued_at timestamptz not null default now(),
  redeem_before timestamptz not null default (now()+interval '14 days'),
  redeemed_by uuid unique references auth.users(id),
  redeemed_at timestamptz,
  check ((redeemed_by is null)=(redeemed_at is null))
);
create table public.beta_access_grants (
  store_id uuid primary key references public.stores(id) on delete cascade,
  owner_id uuid not null references auth.users(id),
  invitation_id uuid not null unique references public.beta_invites(id),
  valid_from timestamptz not null default now(),
  valid_until timestamptz not null,
  revoked_at timestamptz,
  check (valid_until>valid_from)
);
create index beta_access_grants_owner on public.beta_access_grants(owner_id);
alter table public.beta_invites enable row level security;
alter table public.beta_access_grants enable row level security;
grant select on public.beta_invites, public.beta_access_grants to authenticated;
grant all on public.beta_invites,public.beta_access_grants to service_role;

create policy beta_invites_admin_read on public.beta_invites
for select to authenticated using ((select public.is_platform_admin()));
create policy beta_grants_owner_or_admin on public.beta_access_grants
for select to authenticated using (owner_id=(select auth.uid()) or (select public.is_platform_admin()));

create function public.issue_beta_invite(invited_email text, invitation_code text)
returns void language plpgsql security definer set search_path=''
as $function$
declare normalized text := lower(btrim(invited_email));
begin
  if not public.is_platform_admin() then raise insufficient_privilege; end if;
  if normalized is null or length(normalized) not between 5 and 254
    or normalized !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'E-mail inválido';
  end if;
  if invitation_code is null or invitation_code !~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then raise exception 'Código inválido'; end if;
  -- A trava serializa solicitações simultâneas e impede a sexta vaga.
  perform pg_advisory_xact_lock(2026120205::bigint);
  if (select count(*) from public.beta_invites)>=5 then
    raise exception 'As cinco vagas do beta já foram preenchidas';
  end if;
  insert into public.beta_invites(email,code_hash,issued_by)
  values(normalized,encode(sha256(convert_to(invitation_code,'UTF8')),'hex'),(select auth.uid()));
end $function$;
revoke all on function public.issue_beta_invite(text,text) from public;
grant execute on function public.issue_beta_invite(text,text) to authenticated;

create function public.redeem_beta_invite(invitation_code text)
returns timestamptz language plpgsql security definer set search_path=''
as $function$
declare
  caller uuid := (select auth.uid());
  confirmed_email text;
  invite public.beta_invites%rowtype;
  shop uuid;
  existing_expiry timestamptz;
  expiry timestamptz;
begin
  if caller is null then raise insufficient_privilege; end if;
  select lower(email) into confirmed_email from auth.users
    where id=caller and email_confirmed_at is not null;
  if confirmed_email is null then raise exception 'Confirme seu e-mail antes de ativar o teste'; end if;
  if invitation_code is null or length(invitation_code)>80 then raise exception 'Convite inválido'; end if;
  select * into invite from public.beta_invites
    where code_hash=encode(sha256(convert_to(invitation_code,'UTF8')),'hex') for update;
  if not found or invite.email<>confirmed_email then raise exception 'Convite inválido para esta conta'; end if;
  select s.id into shop from public.stores s
    where s.owner_id=caller and s.sales_mode='catalog' and s.suspended_at is null;
  if shop is null then raise exception 'Crie primeiro seu catálogo WhatsApp'; end if;
  if invite.redeemed_by is not null then
    if invite.redeemed_by=caller then
      select valid_until into existing_expiry from public.beta_access_grants
      where store_id=shop and invitation_id=invite.id and revoked_at is null;
      if existing_expiry is not null then return existing_expiry; end if;
    end if;
    raise exception 'Este convite já foi utilizado';
  end if;
  if invite.redeem_before <= now() then raise exception 'Convite expirado'; end if;
  expiry := now()+interval '7 days';
  update public.beta_invites set redeemed_by=caller,redeemed_at=now() where id=invite.id;
  insert into public.beta_access_grants(store_id,owner_id,invitation_id,valid_until)
  values(shop,caller,invite.id,expiry);
  return expiry;
end $function$;
revoke all on function public.redeem_beta_invite(text) from public;
grant execute on function public.redeem_beta_invite(text) to authenticated;

create function public.revoke_beta_access(shop uuid, reason text)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.is_platform_admin() then raise insufficient_privilege; end if;
  if coalesce(length(btrim(reason)),0) not between 5 and 250 then
    raise exception 'Informe o motivo da revogação';
  end if;
  update public.beta_access_grants set revoked_at=now()
    where store_id=shop and revoked_at is null;
  if not found then raise exception 'Concessão de teste não encontrada'; end if;
  insert into public.admin_events(actor_id,store_id,action,reason)
  values((select auth.uid()),shop,'beta_revoked',btrim(reason));
end $function$;
revoke all on function public.revoke_beta_access(uuid,text) from public;
grant execute on function public.revoke_beta_access(uuid,text) to authenticated;

-- A concessão válida se aplica somente ao catálogo, nunca ao checkout online.
create function public.store_access_allowed(shop uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select exists(
    select 1 from public.stores s where s.id=shop and s.suspended_at is null
      and (
        exists(select 1 from public.subscriptions b where b.store_id=s.id
          and b.status='active' and b.paid_until >=
          (now() at time zone 'America/Sao_Paulo')::date)
        or (s.sales_mode='catalog' and exists(
          select 1 from public.beta_access_grants g
          where g.store_id=s.id and g.owner_id=s.owner_id
            and g.revoked_at is null and g.valid_from<=now() and g.valid_until>now()
        ))
      )
  )
$function$;
revoke all on function public.store_access_allowed(uuid) from public;

create or replace function public.shop_available(store uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select exists(select 1 from public.stores s
    where s.id=store and s.published is not null
      and public.store_access_allowed(s.id))
$function$;
revoke all on function public.shop_available(uuid) from public;
grant execute on function public.shop_available(uuid) to anon,authenticated;

create or replace function public.publish_store(shop uuid)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if not public.store_access_allowed(shop) then
    raise exception 'Confirme a assinatura ou ative um convite válido antes de publicar';
  end if;
  if not exists(select 1 from public.products where store_id=shop and visible) then
    raise exception 'Cadastre o primeiro produto visível';
  end if;
  update public.stores set published=draft,onboarding_step=7
  where id=shop and onboarding_step>=6
    and length(trim(coalesce(draft->>'name','')))>0;
  if not found then raise exception 'Conclua a configuração da loja'; end if;
end $function$;
revoke all on function public.publish_store(uuid) from public;
grant execute on function public.publish_store(uuid) to authenticated;

-- Uma concessão ativa impede alternar para a modalidade não homologada.
create or replace function public.choose_store_sales_mode(shop uuid, mode text)
returns void language plpgsql security definer set search_path=''
as $function$
begin
  if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
  if mode not in ('catalog','storefront') then raise exception 'Modalidade inválida'; end if;
  if exists(select 1 from public.beta_access_grants where store_id=shop)
    or exists(select 1 from public.subscriptions b where b.store_id=shop
      and (b.provider_id is not null or b.paid_until is not null
        or b.status<>'pending' or b.canceled_at is not null
        or b.creating_since is not null or b.customer_creating_since is not null))
    or exists(select 1 from public.billing_charges where store_id=shop)
  then raise exception 'Assinatura ou teste iniciado: alteração de plano requer suporte'; end if;
  update public.stores set sales_mode=mode where id=shop
    and published is null and suspended_at is null and onboarding_step<=6;
  if not found then raise exception 'Plano não pode ser alterado após a publicação'; end if;
end $function$;
revoke all on function public.choose_store_sales_mode(uuid,text) from public;
grant execute on function public.choose_store_sales_mode(uuid,text) to authenticated;
