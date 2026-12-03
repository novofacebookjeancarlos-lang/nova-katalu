-- F3/F4, DAD-01, SEG-02/07: preflight quotas and expose existing contract terms.
begin;
create function public.personalized_plan_usage(shop uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('products',count(*)::int,'photos',coalesce(max(personalized_private.photo_count(shop,p.id)),0))
 from public.products p where p.store_id=shop
$$;
revoke all on function public.personalized_plan_usage(uuid) from public,anon,authenticated;
grant execute on function public.personalized_plan_usage(uuid) to service_role;
create or replace function public.control_store_courtesy(shop uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then raise insufficient_privilege; end if;
 select jsonb_build_object('eligible',t.id is not null and s.suspended_at is null,
 'products',t.max_products,'photos',t.max_photos_per_product,'monthly_cents',coalesce(t.monthly_cents,b.monthly_cents),'mode',s.sales_mode,
 'valid_until',g.valid_until,'active',control_private.courtesy_active(s.id),'reason',g.reason,
 'paid_until',b.paid_until,'access_state',personalized_private.billing_state(s.id),
 'next_due_on',coalesce((select min(c.due_on) from public.billing_charges c where c.entitlement_id=b.id and c.status in ('pending','late')),b.renewal_due_on,b.paid_until+1,b.first_due_on),
 'usage',public.personalized_plan_usage(s.id),
 'trial',case when tr.store_id is not null then jsonb_build_object('ends_at',tr.ends_at,'first_due_on',tr.first_due_on,'billing_ready',tr.billing_ready_at is not null,'revoked',tr.revoked_at is not null) end,
 'selection',case when nt.id is not null then jsonb_build_object('products',nt.max_products,'photos',nt.max_photos_per_product,'monthly_cents',nt.monthly_cents,'mode',nt.sales_mode,'effective_on',nt.effective_from,'status',coalesce(req.status,case when tr.billing_ready_at is not null then 'trial' else 'reserved' end)) end
 ) into result
 from public.stores s left join public.subscriptions b on b.store_id=s.id and b.kind='plan'
 left join public.personalized_contract_state st on st.contract_id=b.id and st.store_id=s.id
 left join public.personalized_contract_terms t on t.id=st.active_terms_id and t.store_id=s.id and t.sales_mode=s.sales_mode
 left join public.personalized_contract_terms nt on nt.id=st.pending_terms_id and nt.store_id=s.id and nt.kind='plan'
 left join public.personalized_paid_upgrade_requests req on req.terms_id=nt.id and req.store_id=s.id and req.status<>'applied'
 left join public.personalized_trials tr on tr.contract_id=b.id and tr.store_id=s.id
 left join control_private.store_courtesies g on g.store_id=s.id where s.id=shop;
 return result;
end $$;
revoke all on function public.control_store_courtesy(uuid) from public,anon;
grant execute on function public.control_store_courtesy(uuid) to authenticated;
create or replace function public.katalu_personalized_release_marker() returns text language sql stable set search_path='' as $$ select 'personalized-photos-v4'::text $$;
commit;
