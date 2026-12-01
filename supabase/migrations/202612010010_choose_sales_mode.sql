-- Permite escolher a modalidade antes da contratação sem abrir UPDATE direto
-- da coluna sales_mode pelo navegador. Depois da assinatura, troca assistida.
create function public.choose_store_sales_mode(shop uuid, mode text)
returns void
language plpgsql security definer set search_path = ''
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
    where b.store_id = shop
      and (b.provider_id is not null or b.paid_until is not null
        or b.status <> 'pending' or b.canceled_at is not null)
  ) then
    raise exception 'Assinatura iniciada: alteração do plano requer suporte';
  end if;
  update public.stores
  set sales_mode = mode
  where id = shop
    and published is null
    and suspended_at is null
    and onboarding_step <= 5;
  if not found then
    raise exception 'Modalidade não pode ser alterada após a pré-configuração';
  end if;
end $$;

revoke all on function public.choose_store_sales_mode(uuid,text) from public;
grant execute on function public.choose_store_sales_mode(uuid,text) to authenticated;
