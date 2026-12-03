-- CANDIDATO: somente banco descartável, depois do schema personalizado.
-- PAG-01/02/03, DAD-03. Recebe dados APÓS consulta oficial no Asaas pelo servidor.
-- Não substitui o webhook atual, não solicita cobranças e só aceita sandbox.
begin;
create function public.record_personalized_invoice(
  shop uuid, contract uuid, terms uuid, subscription_key text,
  payment_key text, event_key text, amount integer, due date,
  outcome text, observation timestamptz
) returns boolean language plpgsql security definer set search_path=''
as $$
declare s public.subscriptions%rowtype; st public.personalized_contract_state%rowtype;
  t public.personalized_contract_terms%rowtype; c public.billing_charges%rowtype;
  had_charge boolean;
  expected_terms uuid;
begin
  if shop is null or contract is null or terms is null or subscription_key is null
    or payment_key is null or event_key is null or amount is null or amount<=0
    or due is null or outcome is null or observation is null
    or length(subscription_key) not between 1 and 150
    or length(payment_key) not between 1 and 150 or length(event_key) not between 1 and 250
    or outcome not in ('pending','paid','late','reversed','canceled') then return false; end if;
  -- Mesmo lock da proposta de contadores, antes de bloquear o contrato.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(shop::text,52713));
  select * into s from public.subscriptions x where x.id=contract and x.store_id=shop
    and x.provider_id=subscription_key and x.provider_environment='sandbox'
    and x.kind in ('plan','video') for update;
  if not found then return false; end if;
  select * into st from public.personalized_contract_state x
    where x.contract_id=contract and x.store_id=shop for update;
  if not found then return false; end if;
  select * into t from public.personalized_contract_terms x where x.id=terms
    and x.contract_id=contract and x.store_id=shop and x.kind=s.kind;
  if not found or amount is distinct from t.monthly_cents or due<t.effective_from then return false; end if;
  select * into c from public.billing_charges x where x.provider_payment_id=payment_key for update;
  had_charge:=found;
  if had_charge then
    -- Nunca reinterpretar uma cobrança antiga ou mudar a data/valor da fatura.
    if c.entitlement_id<>contract or c.store_id<>shop or c.amount_cents<>amount
      or c.due_on<>due or c.personalized_terms_id is distinct from terms then return false; end if;
  else
    -- Apenas revisão vigente ou proposta para a data da cobrança.
    -- Não aceitar uma nova fatura de revisão antiga após início da próxima.
    select x.id into expected_terms from public.personalized_contract_terms x
      where x.contract_id=contract and x.store_id=shop
        and x.id in (st.active_terms_id,st.pending_terms_id) and x.effective_from<=due
      order by x.effective_from desc,x.revision desc limit 1;
    if expected_terms is distinct from terms then return false; end if;
    if s.status='canceled' or s.cancellation_confirmed_at is not null then return false; end if;
  end if;
  insert into public.billing_events(event_id,provider_payment_id)
    values(event_key,payment_key) on conflict do nothing;
  if not found then
    return exists(select 1 from public.billing_events e join public.billing_charges x
      on x.provider_payment_id=e.provider_payment_id where e.event_id=event_key
      and e.provider_payment_id=payment_key and x.entitlement_id=contract and x.store_id=shop
      and x.personalized_terms_id=terms and x.amount_cents=amount and x.due_on=due);
  end if;
  insert into public.billing_charges as charge
    (provider_payment_id,store_id,amount_cents,due_on,status,observed_at,entitlement_id,personalized_terms_id)
  values(payment_key,shop,amount,due,outcome,observation,contract,terms)
  on conflict(provider_payment_id) do update set status=excluded.status,observed_at=excluded.observed_at
    where charge.entitlement_id=contract and charge.store_id=shop
      and charge.personalized_terms_id=terms and charge.amount_cents=amount and charge.due_on=due
      and charge.observed_at<=observation
      and (charge.status not in ('paid','reversed') or excluded.status='reversed'
        or (charge.status='paid' and excluded.status='paid'));
  if not exists(select 1 from public.billing_charges x where x.provider_payment_id=payment_key
    and x.entitlement_id=contract and x.store_id=shop and x.personalized_terms_id=terms
    and x.amount_cents=amount and x.due_on=due) then
    raise exception 'Cobrança pertence a outro contrato';
  end if;
  -- Este lote registra evidência, não concede direitos. Ativação, cobertura
  -- e mudança de termos serão uma transação própria revisada após testes.
  return true;
end $$;
revoke all on function public.record_personalized_invoice(uuid,uuid,uuid,text,text,text,integer,date,text,timestamptz)
  from public,anon,authenticated;
grant execute on function public.record_personalized_invoice(uuid,uuid,uuid,text,text,text,integer,date,text,timestamptz)
  to service_role;
commit;
