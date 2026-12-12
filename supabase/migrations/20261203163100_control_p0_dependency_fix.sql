create or replace function control_private.deletion_dependencies(parent_table regclass,target uuid,ignore_tables text[]) returns jsonb language plpgsql security definer set search_path='' as $$
declare f record; n bigint; result jsonb:='[]'::jsonb;
begin
 for f in select c.conrelid child,ns.nspname schema_name,cl.relname table_name,a.attname column_name,
 c.confdeltype delete_type
 from pg_constraint c join pg_class cl on cl.oid=c.conrelid join pg_namespace ns on ns.oid=cl.relnamespace
 join pg_attribute a on a.attrelid=c.conrelid and a.attnum=c.conkey[1]
 join pg_attribute ref on ref.attrelid=c.confrelid and ref.attnum=c.confkey[1]
 where c.contype='f' and c.confrelid=parent_table and cardinality(c.conkey)=1 and ref.attname='id'
 loop
  if (f.schema_name||'.'||f.table_name)=any(ignore_tables) then continue;end if;
  if parent_table='auth.users'::regclass and f.schema_name='auth' and f.delete_type in ('c','n') then continue;end if;
  execute format('select count(*) from %I.%I where %I=$1',f.schema_name,f.table_name,f.column_name) into n using target;
  if n>0 then result=result||jsonb_build_array(jsonb_build_object('relation',f.schema_name||'.'||f.table_name,'count',n));end if;
 end loop;
 return result;
end $$;
create or replace function control_private.courtesy_active(shop uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from control_private.store_courtesies g
 join public.stores s on s.id=g.store_id and s.suspended_at is null
 join auth.users u on u.id=s.owner_id
 join public.personalized_contract_terms t on t.id=g.terms_id and t.store_id=s.id and t.kind='plan' and t.sales_mode=s.sales_mode
 join public.personalized_contract_state st on st.store_id=s.id and st.active_terms_id=t.id
 join public.subscriptions b on b.id=st.contract_id and b.store_id=s.id and b.kind='plan'
 join public.platform_billing_environment cfg on cfg.singleton and cfg.environment=b.provider_environment
 where g.store_id=shop and g.revoked_at is null and g.valid_until >= (now() at time zone 'America/Sao_Paulo')::date
 and not exists(select 1 from control_private.account_blocks b where b.user_id=s.owner_id)
 and not coalesce((to_jsonb(u)->>'banned_until')::timestamptz>now(),false))
$$;
