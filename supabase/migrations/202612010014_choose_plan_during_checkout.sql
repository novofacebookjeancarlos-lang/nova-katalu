-- A última etapa do onboarding é a escolha do plano: o lojista pode
-- selecionar catálogo ou loja virtual até a primeira cobrança ser emitida.
-- Depois disso, trocar modalidade requer fluxo de upgrade e reconciliação.
create or replace function public.choose_store_sales_mode(shop uuid, mode text)
returns void language plpgsql security definer set search_path=''
as $$
begin
  if not public.owns_store(shop) then
    raise exception 'Loja indisponível';
  end if;
  if mode not in ('catalog', 'storefront') then
    raise exception 'Modalidade inválida';
  end if;
  if exists (
    select 1 from public.subscriptions b
    where b.store_id=shop and (
      b.provider_id is not null or b.paid_until is not null
      or b.status<>'pending' or b.canceled_at is not null
      or b.creating_since is not null or b.customer_creating_since is not null
    )
  ) or exists (
    select 1 from public.billing_charges c where c.store_id=shop
  ) then
    raise exception 'Assinatura iniciada: alteração de plano requer suporte';
  end if;
  update public.stores set sales_mode=mode
  where id=shop and published is null and suspended_at is null
    and onboarding_step<=6;
  if not found then
    raise exception 'Plano não pode ser alterado após a publicação';
  end if;
end $$;
revoke all on function public.choose_store_sales_mode(uuid,text) from public;
grant execute on function public.choose_store_sales_mode(uuid,text) to authenticated;
