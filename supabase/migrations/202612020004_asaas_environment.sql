-- PAG-01, ARQ-06: não reutilizar IDs da conta Sandbox na conta Asaas de produção.
-- Dados já existentes pertencem ao Sandbox, inclusive cobranças em homologação.
alter table public.subscriptions add column provider_environment text not null
  default 'sandbox' check (provider_environment in ('sandbox','production'));
comment on column public.subscriptions.provider_environment is
  'Provedor Asaas da assinatura; IDs e clientes não são intercambiáveis entre ambientes';
