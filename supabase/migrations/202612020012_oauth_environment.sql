-- Segurança das credenciais OAuth: um token de Sandbox nunca pode
-- ser usado automaticamente para receber cobranças ou gerar fretes reais.
alter table public.commerce_connections
 add column environment text not null default 'sandbox'
 check(environment in ('sandbox','production'));
create index commerce_connections_provider_user_environment_idx
 on public.commerce_connections(provider,provider_user_id,environment);
