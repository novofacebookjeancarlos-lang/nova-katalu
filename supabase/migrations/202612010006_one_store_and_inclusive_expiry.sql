-- V1: uma conta possui exatamente um catálogo/loja. Criar outras lojas é tarefa
-- futura, dependente de um contrato explícito de múltiplas lojas.
-- Falha intencionalmente se houver duplicatas: verificar antes do deploy.
create unique index stores_owner_unique_v1 on public.stores(owner_id);
-- O novo índice único substitui o índice simples original.
drop index if exists public.stores_owner;

-- paid_until é inclusivo. O fuso de faturamento da plataforma é São Paulo.
create or replace function public.shop_available(store uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
 select exists(
   select 1 from public.stores s
   join public.subscriptions b on b.store_id = s.id
   where s.id = store and s.published is not null and s.suspended_at is null
     and b.status = 'active'
     and b.paid_until >= (now() at time zone 'America/Sao_Paulo')::date
 )
$$;

create or replace function public.publish_store(shop uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
 if not public.owns_store(shop) then raise exception 'Loja indisponível'; end if;
 if not exists(
   select 1 from public.subscriptions
   where store_id = shop and status = 'active'
     and paid_until >= (now() at time zone 'America/Sao_Paulo')::date
 ) then raise exception 'Confirme a assinatura antes de publicar'; end if;
 if not exists(
   select 1 from public.products where store_id = shop and visible
 ) then raise exception 'Cadastre o primeiro produto visível'; end if;
 update public.stores set published = draft, onboarding_step = 7
 where id = shop and onboarding_step >= 6
   and length(trim(coalesce(draft->>'name', ''))) > 0;
 if not found then raise exception 'Conclua a configuração da loja'; end if;
end
$$;

revoke all on function public.shop_available(uuid), public.publish_store(uuid) from public;
grant execute on function public.shop_available(uuid) to anon, authenticated;
grant execute on function public.publish_store(uuid) to authenticated;
