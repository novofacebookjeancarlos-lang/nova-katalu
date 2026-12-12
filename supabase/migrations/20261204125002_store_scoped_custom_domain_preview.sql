alter table public.store_addon_pilots add column if not exists allow_domain_preview boolean not null default false;

CREATE OR REPLACE FUNCTION public.upgrade_entitlement_allowed(shop uuid, requested_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.store_access_allowed(shop) and exists(
    select 1 from public.addon_catalog a
    where a.kind=requested_kind
    and (
      exists(select 1 from public.store_addon_pilots p
             where p.store_id=shop and p.kind=a.kind and p.expires_at>now()
               and (a.feature_enabled or (a.kind='domain' and p.allow_domain_preview)))
      or (a.feature_enabled and exists(
        select 1 from public.subscriptions s
        join public.platform_billing_environment cfg on cfg.singleton=true
        where s.store_id=shop and s.kind=a.kind
          and s.provider_environment=cfg.environment and s.provider_id is not null
          and s.canceled_at is null and s.status in ('active','late')
          and exists(select 1 from public.billing_charges c
                     where c.entitlement_id=s.id and c.store_id=shop and c.status='paid')
          and (
            s.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
            or (
              not s.cancel_at_period_end and s.renewal_due_on=s.paid_until+1
              and s.grace_until=s.renewal_due_on+3
              and s.grace_until >= (now() at time zone 'America/Sao_Paulo')::date
            )
          )
      ))
    )
  );
$function$;
