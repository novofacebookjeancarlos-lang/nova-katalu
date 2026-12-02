-- Dados de OAuth nunca podem ser lidos por JWT de lojista.
-- Somente o backend service_role recebe acesso às tabelas.
create table public.commerce_connections (
  store_id uuid not null references public.stores(id) on delete cascade,
  provider text not null check(provider in ('mercadopago','melhorenvio')),
  encrypted_access text not null,
  encrypted_refresh text not null,
  expires_at timestamptz not null,
  connected_at timestamptz not null default now(),
  provider_user_id text,
  primary key (store_id,provider)
);
create table public.commerce_oauth_attempts (
  state_hash text primary key check (length(state_hash)=64),
  nonce_hash text not null check (length(nonce_hash)=64),
  store_id uuid not null references public.stores(id) on delete cascade,
  provider text not null check(provider in ('mercadopago','melhorenvio')),
  encrypted_verifier text,
  expires_at timestamptz not null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index commerce_oauth_attempts_expiry on public.commerce_oauth_attempts(expires_at);
create index commerce_oauth_attempts_store on public.commerce_oauth_attempts(store_id,provider);
alter table public.commerce_connections enable row level security;
alter table public.commerce_oauth_attempts enable row level security;
revoke all on public.commerce_connections, public.commerce_oauth_attempts from public,anon,authenticated;
grant select,insert,update,delete on public.commerce_connections, public.commerce_oauth_attempts to service_role;

-- Retorna apenas o estado de conexão, nunca tokens nem estado OAuth.
create function public.commerce_connection_status(shop uuid)
returns table(provider text,connected_at timestamptz,expires_at timestamptz)
language plpgsql stable security definer set search_path=''
as $$
begin
  if not public.owns_store(shop) then raise insufficient_privilege; end if;
  return query
    select c.provider,c.connected_at,c.expires_at
    from public.commerce_connections c where c.store_id=shop
    order by c.provider;
end $$;
revoke all on function public.commerce_connection_status(uuid) from public;
grant execute on function public.commerce_connection_status(uuid) to authenticated;
