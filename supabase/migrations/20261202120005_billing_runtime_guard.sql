-- PAG-01, SEG-04: o lançamento comercial exige cobrança real e vigente.
-- Nunca converter assinaturas antigas/sem comprovante em pagamento de produção.
create table public.platform_billing_environment (
 singleton boolean primary key default true check(singleton),
 environment text not null default 'production' check(environment in ('sandbox','production')),
 switched_at timestamptz not null default now()
);
insert into public.platform_billing_environment(singleton,environment)
values(true,'production');
alter table public.platform_billing_environment enable row level security;
revoke all on public.platform_billing_environment from anon,authenticated;
grant select,update on public.platform_billing_environment to service_role;

-- A origem de autorização do produto é uma assinatura confirmada e
-- vinculada a Asaas, não uma oferta, um convite ou um clique no navegador.
create or replace function public.store_access_allowed(shop uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select exists(
    select 1
    from public.stores s
    join public.subscriptions b on b.store_id=s.id
    join public.platform_billing_environment cfg on cfg.singleton=true
    where s.id=shop and s.suspended_at is null
      and b.status='active'
      and b.provider_id is not null
      and b.provider_environment=cfg.environment
      and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
      and exists (
        select 1 from public.billing_charges c
        where c.store_id=s.id and c.status='paid'
          and ((c.due_on + interval '1 month')::date - 1)
            >= (now() at time zone 'America/Sao_Paulo')::date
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
    raise exception 'Confirme o pagamento real da assinatura antes de publicar';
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

-- O painel nunca decide sozinho que o lojista pagou: consulta a autorização do banco.
create function public.merchant_paid_access(shop uuid)
returns boolean language sql stable security definer set search_path=''
as $function$
  select public.owns_store(shop) and public.store_access_allowed(shop)
$function$;
revoke all on function public.merchant_paid_access(uuid) from public;
grant execute on function public.merchant_paid_access(uuid) to authenticated;
