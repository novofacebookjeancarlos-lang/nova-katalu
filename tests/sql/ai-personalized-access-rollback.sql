-- Run against migrated database inside a transaction; always roll back, requires trial fixture.
begin;
set local role service_role;
do $$
declare s record; req uuid:=gen_random_uuid(); convo uuid:=gen_random_uuid(); before_free integer; before_paid bigint; result jsonb;
begin
 select st.id,st.owner_id into s from public.stores st
 where ai_private.merchant_access(st.id,st.owner_id)
 and public.ai_trial_remaining(st.id)>=750
 and not exists(select 1 from public.subscriptions b where b.store_id=st.id and b.kind='plan' and b.status='active' and b.paid_until>=(now() at time zone 'America/Sao_Paulo')::date and b.canceled_at is null)
 and not exists(select 1 from public.ai_turns t where t.store_id=st.id and t.state='reserved') limit 1;
 if not found then raise exception 'no eligible trial fixture'; end if;
 if ai_private.merchant_access(s.id,gen_random_uuid()) then raise exception 'cross-tenant access'; end if;
 before_free:=public.ai_trial_remaining(s.id);
 select coalesce((select balance_cents*10+credit_remainder from public.ai_wallets where store_id=s.id),0) into before_paid;
 begin
   perform public.ai_reserve_metered_v2(s.id,gen_random_uuid(),req,convo,'assistant','chat','fixture',100,100);
   raise exception 'unexpected wrong-owner reservation';
 exception when raise_exception then if sqlerrm<>'AI_ACCESS' then raise;end if;end;
 result:=public.ai_reserve_metered_v2(s.id,s.owner_id,req,convo,'assistant','chat','fixture',100,100);
 if result->>'reserved'<>'true' then raise exception 'reservation failed'; end if;
 if public.ai_trial_remaining(s.id)>=before_free then raise exception 'trial not reserved';end if;
 if (select balance_cents*10+credit_remainder from public.ai_wallets where store_id=s.id)<>before_paid then raise exception 'paid balance changed';end if;
 begin
  perform public.ai_apply_creation(s.id,s.owner_id,gen_random_uuid());
  raise exception 'unexpected creation';
 exception when raise_exception then if sqlerrm<>'AI_NOT_FOUND' then raise;end if;end;
 begin
  perform public.ai_apply_image(s.id,s.owner_id,gen_random_uuid(),s.id);
  raise exception 'unexpected image apply';
 exception when raise_exception then if sqlerrm<>'AI_NOT_FOUND' then raise;end if;end;
end $$;
reset role;
rollback;
