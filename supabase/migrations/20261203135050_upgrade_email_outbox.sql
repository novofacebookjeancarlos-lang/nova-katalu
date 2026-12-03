-- Transactional billing notifications. No email call inside payment/webhook transactions.
create table public.upgrade_email_outbox(
 id uuid primary key default gen_random_uuid(), event_key text not null unique,
 store_id uuid not null references public.stores(id), entitlement_id uuid not null,
 environment text not null check(environment in ('sandbox','production')),
 kind text not null check(kind in ('contracted','invoice','late','suspended','reactivated')),
 due_on date, amount_cents integer not null,
 created_at timestamptz not null default now(),
 attempts integer not null default 0, first_attempt_at timestamptz,
 next_attempt_at timestamptz not null default now(), sent_at timestamptz,
 discarded_at timestamptz, provider_id text,
 foreign key(entitlement_id,store_id) references public.subscriptions(id,store_id)
);
create index upgrade_email_queue on public.upgrade_email_outbox(environment,next_attempt_at)
 where sent_at is null and discarded_at is null;
alter table public.upgrade_email_outbox enable row level security;
revoke all on public.upgrade_email_outbox from public,anon,authenticated;
grant select,insert,update on public.upgrade_email_outbox to service_role;

create function public.queue_upgrade_contract_email()
returns trigger language plpgsql security definer set search_path='' as $$
declare event_kind text; notice_key text;
begin
 if new.kind='plan' or new.provider_id is null then return new; end if;
 if old.provider_id is null and new.provider_id is not null then
  event_kind:='contracted'; notice_key:=new.id::text||':contracted';
 elsif new.status='suspended' and old.status is distinct from new.status then
  event_kind:='suspended'; notice_key:=new.id::text||':suspended:'||coalesce(new.renewal_due_on::text,new.first_due_on::text,'unknown');
 elsif new.status='active' and old.status in ('suspended','late') and new.paid_until is not null then
  event_kind:='reactivated'; notice_key:=new.id::text||':reactivated:'||new.paid_until::text;
 end if;
 if event_kind is not null then
  insert into public.upgrade_email_outbox(event_key,store_id,entitlement_id,environment,kind,due_on,amount_cents)
   values(notice_key,new.store_id,new.id,new.provider_environment,event_kind,new.renewal_due_on,new.monthly_cents)
   on conflict(event_key) do nothing;
 end if;
 return new;
end $$;
revoke all on function public.queue_upgrade_contract_email() from public,anon,authenticated;
create trigger upgrade_contract_email after update of provider_id,status on public.subscriptions
 for each row execute function public.queue_upgrade_contract_email();

create function public.queue_upgrade_charge_email()
returns trigger language plpgsql security definer set search_path='' as $$
declare contract public.subscriptions%rowtype; event_kind text;
begin
 if new.status not in ('pending','late') then return new; end if;
 if tg_op='UPDATE' then if old.status=new.status then return new; end if; end if;
 select * into contract from public.subscriptions where id=new.entitlement_id and store_id=new.store_id and kind<>'plan';
 if not found or contract.provider_id is null then return new; end if;
 event_kind:=case when new.status='late' then 'late' else 'invoice' end;
 insert into public.upgrade_email_outbox(event_key,store_id,entitlement_id,environment,kind,due_on,amount_cents)
 values(new.provider_payment_id||':'||event_kind,new.store_id,new.entitlement_id,contract.provider_environment,event_kind,new.due_on,new.amount_cents)
 on conflict(event_key) do nothing;
 return new;
end $$;
revoke all on function public.queue_upgrade_charge_email() from public,anon,authenticated;
create trigger upgrade_charge_email after insert or update of status on public.billing_charges
 for each row execute function public.queue_upgrade_charge_email();

create function public.claim_upgrade_email(requested_environment text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare selected public.upgrade_email_outbox%rowtype; email_address text; label text; contract public.subscriptions%rowtype;
begin
 if not exists(select 1 from public.platform_billing_environment where singleton and environment=requested_environment) then raise exception 'BILLING_ENVIRONMENT'; end if;
 select * into selected from public.upgrade_email_outbox o
 where o.environment=requested_environment and o.sent_at is null and o.discarded_at is null
  and o.created_at>now()-interval '7 days' and o.next_attempt_at<=now()
  and o.attempts<5 and (o.first_attempt_at is null or o.first_attempt_at>now()-interval '23 hours')
 order by o.next_attempt_at,o.id limit 1 for update skip locked;
 if not found then return null; end if;
 select u.email into email_address from public.stores s join auth.users u on u.id=s.owner_id
 where s.id=selected.store_id and u.email_confirmed_at is not null;
 select * into contract from public.subscriptions where id=selected.entitlement_id and store_id=selected.store_id;
 select name into label from public.addon_catalog where kind=contract.kind;
 if email_address is null or label is null
    or (selected.kind='suspended' and contract.status<>'suspended')
    or (selected.kind='reactivated' and contract.status<>'active')
    or (selected.kind in ('invoice','late') and not exists(select 1 from public.billing_charges c where c.entitlement_id=contract.id and c.due_on=selected.due_on and c.status in ('pending','late'))) then
  update public.upgrade_email_outbox set discarded_at=now() where id=selected.id;
  return jsonb_build_object('discarded',true);
 end if;
 update public.upgrade_email_outbox set attempts=attempts+1,first_attempt_at=coalesce(first_attempt_at,now()),next_attempt_at=now()+interval '10 minutes' where id=selected.id;
 return jsonb_build_object('id',selected.id,'email',email_address,'kind',selected.kind,'label',label,'amount',selected.amount_cents,'dueOn',selected.due_on);
end $$;
revoke all on function public.claim_upgrade_email(text) from public,anon,authenticated;
grant execute on function public.claim_upgrade_email(text) to service_role;
