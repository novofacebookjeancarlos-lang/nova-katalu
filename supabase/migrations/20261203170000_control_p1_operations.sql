-- Control P1: bounded, read-only operational summaries; never expose integration credentials.
create function public.control_operations_overview() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 select jsonb_build_object(
 'generated_at',statement_timestamp(),
 'database_bytes',pg_database_size(current_database()),
 'accounts',(select count(*) from auth.users),
 'stores',(select count(*) from public.stores),
 'products',(select count(*) from public.products),
 'orders',(select count(*) from public.orders),
 'billing_environment',(select environment from public.platform_billing_environment where singleton=true),
 'billing_events_24h',(select count(*) from public.billing_events where observed_at>=now()-interval '24 hours'),
 'billing_last_event',(select max(observed_at) from public.billing_events),
 'storefront_events_24h',(select count(*) from public.storefront_payment_events where observed_at>=now()-interval '24 hours'),
 'storefront_last_event',(select max(observed_at) from public.storefront_payment_events),
 'payment_overdue',(select count(*) from public.billing_charges c join public.subscriptions b on b.id=c.entitlement_id and b.store_id=c.store_id join public.platform_billing_environment cfg on cfg.singleton and cfg.environment=b.provider_environment where c.status='late' or (c.status='pending' and c.due_on<(now() at time zone 'America/Sao_Paulo')::date)),
 'email_pending',(select count(*) from public.upgrade_email_outbox where sent_at is null and discarded_at is null),
 'email_retries',(select count(*) from public.upgrade_email_outbox where sent_at is null and discarded_at is null and attempts>0),
 'ai_review',(select count(*) from public.ai_turns where metering_review is true),
 'domains_pending',(select count(*) from public.store_custom_domains where detached_at is null and (not dns_ready or ssl_status is distinct from 'active')),
 'commerce_connections',(select count(*) from public.commerce_connections),
 'commerce_expired',(select count(*) from public.commerce_connections where expires_at<now())
 ) into result;
 return result;
end $$;
create function public.control_support_store(shop uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 select jsonb_build_object(
 'id',s.id,'slug',s.slug,'name',coalesce(nullif(s.draft->>'name',''),s.slug),
 'mode',s.sales_mode,'onboarding_step',s.onboarding_step,'published',s.published is not null,
 'suspended',s.suspended_at is not null,'account_blocked',exists(select 1 from control_private.account_blocks b where b.user_id=s.owner_id),
 'access_allowed',public.store_access_allowed(s.id),'owner_confirmed',(to_jsonb(u)->>'email_confirmed_at') is not null,
 'products',(select count(*) from public.products p where p.store_id=s.id),
 'orders',(select count(*) from public.orders o where o.store_id=s.id),
 'plan',(select jsonb_build_object('status',b.status,'paid_until',b.paid_until,'monthly_cents',b.monthly_cents,'environment',b.provider_environment,'has_provider',b.provider_id is not null) from public.subscriptions b where b.store_id=s.id and b.kind='plan'),
 'payments',coalesce((select jsonb_agg(to_jsonb(c)) from (select amount_cents,status,due_on,observed_at from public.billing_charges bc where bc.store_id=s.id order by due_on desc,provider_payment_id limit 10)c),'[]'::jsonb),
 'connections',coalesce((select jsonb_agg(to_jsonb(c)) from (select provider,environment,connected_at,expires_at from public.commerce_connections cc where cc.store_id=s.id order by provider)c),'[]'::jsonb),
 'domain',(select jsonb_build_object('hostname',d.hostname,'dns_ready',d.dns_ready,'ssl_status',d.ssl_status,'hostname_status',d.hostname_status,'last_checked',d.dns_checked_at) from public.store_custom_domains d where d.store_id=s.id and d.detached_at is null),
 'feed',(select jsonb_build_object('enabled',f.enabled,'status',f.status,'last_synced_at',f.last_synced_at,'revision',f.revision,'published_revision',f.published_revision) from public.google_feed_settings f where f.store_id=s.id),
 'notes',coalesce((select jsonb_agg(to_jsonb(n)) from (select a.id,a.reason,a.occurred_at,coalesce(op.email::text,'Administrador') actor_email from control_private.account_operations a left join auth.users op on op.id=a.actor_id where a.target_id=s.id and a.action='support_note' order by a.occurred_at desc,a.id limit 30)n),'[]'::jsonb)
 ) into result
 from public.stores s join auth.users u on u.id=s.owner_id where s.id=shop;
 return result;
end $$;
create function public.control_support_note(shop uuid,note text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 if coalesce(length(trim(note)),0) not between 5 and 300 then raise exception 'Nota inválida';end if;
 if not exists(select 1 from public.stores s where s.id=shop) then raise exception 'Loja não localizada';end if;
 insert into control_private.account_operations(actor_id,target_id,action,reason,outcome) values(auth.uid(),shop,'support_note',trim(note),'completed');
end $$;
-- Return counts only; no image paths or tenant data outside the Control gate.
create function public.control_r2_reference_counts(shop_ids uuid[]) returns table(store_id uuid,slug text,product_urls bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise insufficient_privilege;end if;
 if coalesce(cardinality(shop_ids),0)>500 then raise exception 'Limite de consulta';end if;
 return query select s.id,s.slug,coalesce((select count(distinct source.url) from (
   select unnest(p.photos) as url from public.products p where p.store_id=s.id
   union all select v.photo from public.variants v where v.store_id=s.id
 )source where source.url is not null and source.url<>''),0)
 from public.stores s where s.id=any(shop_ids);
end $$;
revoke all on function public.control_operations_overview(),public.control_support_store(uuid),public.control_support_note(uuid,text),public.control_r2_reference_counts(uuid[]) from public,anon;
grant execute on function public.control_operations_overview(),public.control_support_store(uuid),public.control_support_note(uuid,text),public.control_r2_reference_counts(uuid[]) to authenticated;
create index if not exists account_operations_support_idx on control_private.account_operations(target_id,occurred_at desc) where action='support_note';
create function public.katalu_control_p1_marker() returns text language sql immutable set search_path='' as $$select 'control-p1-20261203'::text$$;
grant execute on function public.katalu_control_p1_marker() to anon,authenticated;
