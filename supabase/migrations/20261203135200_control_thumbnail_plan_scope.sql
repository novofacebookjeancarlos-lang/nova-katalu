-- Extend the existing authorized Control response; preserve all permissions and limits.
create or replace function public.control_store_detail(store_slug text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare target uuid;
begin
  if not public.is_platform_admin() then raise exception 'Acesso administrativo obrigatório' using errcode='42501'; end if;
  select s.id into target from public.stores s where s.slug=store_slug;
  if target is null then return null; end if;
  return (
    select jsonb_build_object(
      'id',s.id,'slug',s.slug,'name',coalesce(nullif(s.draft->>'name',''),s.slug),'email',u.email,
      'createdAt',u.created_at,'published',s.published is not null,'suspendedAt',s.suspended_at,
      'step',s.onboarding_step,'mode',s.sales_mode,'usage',to_jsonb(a),
      'subscription',case when b.store_id is not null then jsonb_build_object('status',b.status,'paidUntil',b.paid_until,'monthlyCents',b.monthly_cents,'environment',b.provider_environment) end,
      'charges',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select provider_payment_id,store_id,status,due_on,amount_cents from public.billing_charges where store_id=target order by due_on desc,provider_payment_id limit 50) t),
      'events',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select id,store_id,actor_id,action,reason,occurred_at from public.admin_events where store_id=target order by occurred_at desc,id limit 50) t),
      'products',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from (select id,name,price_cents,sale_price_cents,visible,cardinality(p.photos) photos,coalesce(nullif(p.photos[1],''),(select v.photo from public.variants v where v.product_id=p.id and v.store_id=target and nullif(v.photo,'') is not null order by v.id limit 1)) photo_url from public.products p where p.store_id=target order by name,id limit 100) t)
    )
    from public.stores s join auth.users u on u.id=s.owner_id
    join control_private.store_usage(target) a on a.store_id=s.id
    left join public.subscriptions b on b.store_id=s.id and b.kind='plan' where s.id=target
  );
end;
$$;
