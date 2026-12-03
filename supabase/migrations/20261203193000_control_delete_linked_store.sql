-- Control P0: first safe tranche of administrative deletion (unpaid stores).
-- Service-only boundary; the Worker verifies the Control session and bootstrap owner.
create table control_private.store_deletion_requests (
 store_id uuid primary key, target_id uuid not null, actor_id uuid not null,
 reason text not null check(length(trim(reason)) between 5 and 300),
 requested_at timestamptz not null default now(), removed_at timestamptz,
 canceled_provider_ids text[], canceled_charges jsonb
);
alter table control_private.store_deletion_requests enable row level security;
revoke all on control_private.store_deletion_requests from public,anon,authenticated,service_role;

create function control_private.assert_unpaid_deletion(p_shop uuid) returns void
language plpgsql set search_path='' as $$
begin
 if exists(select 1 from public.subscriptions b where b.store_id=p_shop and
 (b.paid_until is not null or b.creating_since is not null or b.customer_creating_since is not null
  or (b.provider_id is not null and b.customer_ref is null)))
 or exists(select 1 from public.billing_charges c where c.store_id=p_shop and c.status not in ('pending','late','canceled'))
 or exists(select 1 from public.legacy_lifetime_grants where store_id=p_shop)
 or exists(select 1 from public.ai_topups where store_id=p_shop)
 or exists(select 1 from public.ai_turns where store_id=p_shop)
 or exists(select 1 from public.ai_bulk_batches where store_id=p_shop)
 or exists(select 1 from public.ai_ledger where store_id=p_shop)
 or exists(select 1 from public.ai_wallets where store_id=p_shop and (balance_cents<>0 or credit_remainder<>0))
 or exists(select 1 from public.orders where store_id=p_shop and payment_status is distinct from 'pending')
 or exists(select 1 from public.storefront_payment_attempts where store_id=p_shop)
 or exists(select 1 from public.storefront_payment_events where store_id=p_shop)
 or exists(select 1 from public.storefront_shipments where store_id=p_shop)
 or exists(select 1 from public.store_custom_domains where store_id=p_shop)
 or exists(select 1 from public.google_feed_settings where store_id=p_shop)
 or exists(select 1 from public.commerce_connections where store_id=p_shop)
 or exists(select 1 from public.bling_connections where store_id=p_shop)
 or exists(select 1 from control_private.refund_requests where store_id=p_shop)
 then raise exception 'Exclusão exige conciliação financeira ou integração externa'; end if;
end $$;
revoke all on function control_private.assert_unpaid_deletion(uuid) from public,anon,authenticated,service_role;

create function public.control_prepare_store_deletion(p_actor uuid,p_target uuid,p_shop uuid,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.platform_admins where user_id=p_actor)
 or p_actor=p_target or exists(select 1 from public.platform_admins where user_id=p_target)
 or coalesce(length(trim(p_reason)),0) not between 5 and 300 then raise insufficient_privilege; end if;
 perform personalized_private.lock_shop(p_shop);
 perform 1 from public.stores where id=p_shop and owner_id=p_target for update;
 if not found then raise exception 'Loja não encontrada'; end if;
 perform 1 from public.subscriptions where store_id=p_shop for update;
 perform control_private.assert_unpaid_deletion(p_shop);
 insert into control_private.store_deletion_requests(store_id,target_id,actor_id,reason)
 values(p_shop,p_target,p_actor,trim(p_reason)) on conflict(store_id) do nothing;
 if not exists(select 1 from control_private.store_deletion_requests where store_id=p_shop and target_id=p_target and removed_at is null)
 then raise exception 'Solicitação divergente'; end if;
 update public.stores set suspended_at=coalesce(suspended_at,now()) where id=p_shop;
 return coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'kind',b.kind,'store_id',b.store_id,
   'provider_id',b.provider_id,'customer_ref',b.customer_ref,'provider_environment',b.provider_environment))
   from public.subscriptions b where b.store_id=p_shop),'[]'::jsonb);
end $$;

-- Do not allow new recurring contracts/reservations while a deletion is pending.
-- Row lock serializes this check with prepare. Status-only webhook updates remain allowed.
create function control_private.guard_deleting_subscription() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or new.provider_id is distinct from old.provider_id
 or new.customer_ref is distinct from old.customer_ref
 or new.creating_since is distinct from old.creating_since
 or new.customer_creating_since is distinct from old.customer_creating_since
 or new.monthly_cents is distinct from old.monthly_cents then
  perform 1 from public.stores where id=new.store_id for key share;
  if exists(select 1 from control_private.store_deletion_requests where store_id=new.store_id and removed_at is null)
  then raise exception 'Loja em exclusão'; end if;
 end if;
 return new;
end $$;
revoke all on function control_private.guard_deleting_subscription() from public,anon,authenticated,service_role;
create trigger control_guard_deleting_subscription before insert or update on public.subscriptions
 for each row execute function control_private.guard_deleting_subscription();

create function public.control_finish_store_deletion(p_actor uuid,p_target uuid,p_shop uuid,p_canceled text[]) returns void
language plpgsql security definer set search_path='' as $$
declare expected text[];
begin
 if not exists(select 1 from public.platform_admins where user_id=p_actor)
 or p_actor=p_target or exists(select 1 from public.platform_admins where user_id=p_target) then raise insufficient_privilege; end if;
 perform personalized_private.lock_shop(p_shop);
 perform 1 from public.stores where id=p_shop and owner_id=p_target and suspended_at is not null for update;
 if not found then raise exception 'Loja não encontrada ou não suspensa'; end if;
 if not exists(select 1 from control_private.store_deletion_requests where store_id=p_shop and target_id=p_target and removed_at is null)
 then raise exception 'Solicitação ausente'; end if;
 perform 1 from public.subscriptions where store_id=p_shop for update;
 perform control_private.assert_unpaid_deletion(p_shop);
 select coalesce(array_agg(provider_id order by provider_id),'{}'::text[]) into expected
 from public.subscriptions where store_id=p_shop and provider_id is not null;
 if expected is distinct from (select coalesce(array_agg(x order by x),'{}'::text[]) from unnest(p_canceled) x)
 then raise exception 'Cancelamento não confirmado'; end if;
 update control_private.store_deletion_requests set canceled_provider_ids=expected,
 canceled_charges=(select coalesce(jsonb_agg(jsonb_build_object('payment',provider_payment_id,'amount_cents',amount_cents,'due_on',due_on,'status_before_deletion',status)),'[]'::jsonb) from public.billing_charges where store_id=p_shop)
 where store_id=p_shop;
 -- Known, explicitly scoped dependencies in FK order. Paid history is never removed by this tranche.
 delete from control_private.store_courtesies where store_id=p_shop;
 delete from public.personalized_paid_upgrade_requests where store_id=p_shop;
 delete from public.personalized_trials where store_id=p_shop;
 delete from public.personalized_contract_state where store_id=p_shop;
 delete from public.personalized_video_usage where store_id=p_shop;
 delete from public.personalized_video_cycles where store_id=p_shop;
 delete from public.personalized_videos where store_id=p_shop;
 delete from public.upgrade_email_outbox where store_id=p_shop;
 delete from public.billing_charges where store_id=p_shop;
 delete from public.personalized_contract_terms where store_id=p_shop;
 delete from public.subscriptions where store_id=p_shop;
 delete from public.storefront_stock_reservations where store_id=p_shop;
 delete from public.orders where store_id=p_shop;
 delete from public.storefront_shipping_quotes where store_id=p_shop;
 delete from public.customers where store_id=p_shop;
 delete from public.stock_adjustments where store_id=p_shop;
 delete from public.catalog_imports where store_id=p_shop;
 delete from public.products where store_id=p_shop;
 delete from public.categories where store_id=p_shop;
 delete from personalized_private.enforced_stores where store_id=p_shop;
 delete from public.personalized_usage_counters where store_id=p_shop;
 delete from public.ai_pilot_stores where store_id=p_shop;
 delete from public.ai_wallets where store_id=p_shop;
 -- Preserve admin audit history, with the same actor, target and reason.
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome,occurred_at)
 select actor_id,p_shop,'edit_store',reason,'completed',occurred_at from public.admin_events where store_id=p_shop;
 delete from public.admin_events where store_id=p_shop;
 delete from public.stores where id=p_shop and owner_id=p_target;
 if not found then raise exception 'Loja não removida'; end if;
 if jsonb_array_length(control_private.deletion_dependencies('auth.users'::regclass,p_target,
 array['public.store_members','control_private.account_blocks','control_private.code_attempts','public.ai_trial_grants']))<>0
 then raise exception 'Vínculos de autenticação exigem conciliação'; end if;
 update control_private.store_deletion_requests set removed_at=now() where store_id=p_shop;
end $$;
revoke all on function public.control_prepare_store_deletion(uuid,uuid,uuid,text),public.control_finish_store_deletion(uuid,uuid,uuid,text[]) from public,anon,authenticated;
grant execute on function public.control_prepare_store_deletion(uuid,uuid,uuid,text),public.control_finish_store_deletion(uuid,uuid,uuid,text[]) to service_role;
