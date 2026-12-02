-- PAG-01: uma loja antiga pode estar "ativa" localmente sem um pagamento
-- Asaas. O proprietário pode preparar o cadastro para contratar de verdade.
-- Nenhum pagamento, cliente ou histórico com vínculo ao Asaas é apagado.
create function public.prepare_unlinked_store_for_payment(shop uuid)
returns void language plpgsql security definer set search_path=''
as $function$
declare
  active_subscription public.subscriptions%rowtype;
  mode text;
begin
  if not public.owns_store(shop) then raise insufficient_privilege; end if;
  select environment into mode from public.platform_billing_environment
    where singleton=true;
  if mode is distinct from 'production' then
    raise exception 'A cobrança comercial não está configurada';
  end if;
  if not exists(
    select 1 from public.stores
    where id=shop and suspended_at is null and sales_mode='catalog'
  ) then raise exception 'Esta loja não pode regularizar assinatura automaticamente'; end if;

  select * into active_subscription from public.subscriptions
    where store_id=shop for update;
  if not found or active_subscription.provider_id is not null
      or active_subscription.customer_ref is not null
      or active_subscription.canceled_at is not null
      or active_subscription.creating_since is not null
      or active_subscription.customer_creating_since is not null
      or active_subscription.status not in ('active','suspended','pending')
      or exists(select 1 from public.billing_charges where store_id=shop)
  then raise exception 'Histórico financeiro existente: regularização requer suporte'; end if;

  if active_subscription.status='pending' and active_subscription.paid_until is null
     and active_subscription.provider_environment='production' then return; end if;

  update public.subscriptions
    set status='pending',paid_until=null,provider_environment='production'
    where store_id=shop;
  insert into public.admin_events(actor_id,store_id,action,reason)
    values((select auth.uid()),shop,'owner_payment_regularization',
      'Titular solicitou cobrança real para registro sem vínculo Asaas; dados da loja preservados');
end $function$;
revoke all on function public.prepare_unlinked_store_for_payment(uuid) from public;
grant execute on function public.prepare_unlinked_store_for_payment(uuid) to authenticated;
