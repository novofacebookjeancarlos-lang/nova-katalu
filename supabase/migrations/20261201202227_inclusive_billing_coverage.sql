-- A versão anterior gravava (vencimento + 1 mês) como limite EXCLUSIVO.
-- paid_until agora é o último dia INCLUSIVO: (vencimento + 1 mês - 1 dia).
-- Backfill somente de assinaturas cuja data corresponde exatamente ao
-- limite calculado a partir das cobranças pagas (não mexer em datas manuais).
update public.subscriptions s
set paid_until = s.paid_until - 1
where s.paid_until is not null
  and exists (
    select 1 from public.billing_charges c
    where c.store_id = s.store_id and c.status = 'paid'
  )
  and s.paid_until = (
    select max((c.due_on + interval '1 month')::date)
    from public.billing_charges c
    where c.store_id = s.store_id and c.status = 'paid'
  );

create or replace function public.apply_billing_snapshot(
 event_key text, subscription_key text, payment_key text, amount integer,
 due date, outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path=''
as $$
declare shop uuid; coverage date; expected integer;
begin
 select store_id,monthly_cents into shop,expected
 from public.subscriptions where provider_id=subscription_key for update;
 if shop is null or amount is distinct from expected then return false; end if;
 insert into public.billing_events(event_id,provider_payment_id)
 values(event_key,payment_key) on conflict do nothing;
 if not found then return true; end if;
 insert into public.billing_charges as charge
 values(payment_key,shop,amount,due,outcome,observation)
 on conflict(provider_payment_id) do update
 set status=excluded.status, observed_at=excluded.observed_at
 where charge.store_id=excluded.store_id
   and charge.observed_at<=excluded.observed_at
   and (charge.status not in ('paid','reversed')
        or excluded.status='reversed'
        or (charge.status='paid' and excluded.status='paid'));
 select max((due_on + interval '1 month')::date - 1)
 into coverage from public.billing_charges
 where store_id=shop and status='paid';
 update public.subscriptions set paid_until=coverage,status=case
  when canceled_at is not null then 'canceled'
  when coverage >= (now() at time zone 'America/Sao_Paulo')::date then 'active'
  when coverage is not null then 'suspended'
  when exists(select 1 from public.billing_charges
              where store_id=shop and status='late') then 'late'
  else 'pending' end
 where store_id=shop;
 return true;
end $$;

revoke all on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) from public;
grant execute on function public.apply_billing_snapshot(text,text,text,integer,date,text,timestamptz) to service_role;
