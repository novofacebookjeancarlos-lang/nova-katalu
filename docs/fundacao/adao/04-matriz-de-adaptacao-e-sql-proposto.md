# Missão 02 — Matriz de adaptação e SQL **PROPOSTO, NÃO APLICADO**

Fonte: consulta de leitura ao Supabase `kzimrbknxnmczssirguu` em 04/12/2026 e código da branch Adão. O texto é especificação de migração para revisão conjunta com Roberto e coordenação. **Não é migration executada, não está em `supabase/migrations/`.**

## Matriz de autoridades atuais

| Autoridade atual | Estado real verificado | Proposta | Migração/gate |
|---|---|---|---|
| `subscriptions` | `plan`, `domain`, `bulk_ai`, `google_feed`, `erp_export`, `video`; `MONTHLY`, `BRL`; `paid_until` inclusivo, `provider_environment`, vencimento próprio, estados | **Preservar** como única autoridade do contrato recorrente; estender código estável/identidade de preço quando um recurso real for aprovado | Rever índices únicos e CHECKs; nunca reescrever `provider_id` ou `vitrina-*` históricos |
| `subscriptions_legacy_store_unique` | **Índice UNIQUE global em `(store_id)`**, presente no banco | **Bloqueio real de múltiplas assinaturas por loja** apesar do índice de upgrades | Verificar `pg_index.indisvalid`, dependências e contratos; planejar remoção COMPATÍVEL em migration de Roberto antes de cadastrar novo adicional. Não executar neste lote |
| `subscriptions_one_base_plan` | UNIQUE `(store_id)` WHERE `kind='plan'` | Preservar um plano base por loja, inclusive após cancelamento conforme política existente | Se mudança futura, revisão do legado e dos consumidores |
| `subscriptions_one_open_upgrade` | UNIQUE `(store_id,kind)` WHERE `kind<>'plan' AND status<>'canceled'` | Preservar prevenção de dois adicionais abertos do mesmo tipo; ambiente precisa fazer parte de unicidade **após** decidir coexistência sandbox/prod | Tratar ambiente fiscalmente; migrar com comparação dos dados |
| `billing_charges` | `provider_payment_id` PK, `store_id`, `entitlement_id`, `due_on`, `amount_cents`, `status`, `personalized_terms_id` | **Preservar** autoridade da cobrança; adicionar vínculo operacional/conta do provedor/intervalo só se Roberto exigir, sem duplicar fatura | Cobrança não se infere do acesso; reversões/chargebacks auditáveis |
| `billing_events` | dedupe `(event_id,provider_payment_id,observed_at)` | Preservar; Roberto define inbox/outbox durável | Não mudar aqui |
| `addon_catalog` | `domain` 499 centavos; `bulk_ai`, `erp_export`, `google_feed` sem preço; flags não liberam venda | **Preservar** como catálogo legado; ampliar versionamento da oferta, preço, regras e ciclo; `serviceCode` estável | CHECK fechado para quatro `kind`; migrar apenas quando iniciar comercialização real de novo código |
| `personalized_contract_terms` | snapshots com revisão, versão e preço decomposto, `kind in ('plan','video')` | **Preservar** termos imutáveis; adapter mapeia para `limits`, `priceVersion` | Não criar paralelo nem recalcular preço antigo |
| `personalized_contract_state` | `active_terms_id`, `pending_terms_id`, bloqueio suporte | **Preservar** ponte de termos atuais/pendentes | Respeitar tenant/contract FK |
| `personalized_paid_upgrade_requests` | solicitações de troca, agendamento e estado | **Preservar** fila transacional existente | `next_cycle` no novo domínio é proposta; não mudar upgrade real atual sem compatibilizar |
| `personalized_trials`, `personalized_trial_campaign`, `ai_trial_grants` | trials separados de pagamento | **Preservar** como `AccessGrant` explícito, com início/fim/revogação | Benefícios não geram `billing_charges.paid` |
| `store_addon_pilots`, `legacy_lifetime_grants`, `control_private.store_courtesies` | piloto/cortesia/lifetime | **Preservar** e mapear com auditoria/tenant/escopo | Concessões não viram receita nem são agregadas automaticamente |
| `personalized_usage_counters`, `personalized_product_photo_usage` | medidores de produtos/fotos | **Preservar** autoridade do consumo e montar medição server-only | Introduzir reserva atômica para criação concorrente, sem criar 2 contadores rivais |
| `personalized_video_cycles`, `personalized_video_usage` | consumo por ciclo | **Preservar** | Sem limite implícito; alinhar período fechado/aberto na adaptação |
| `ai_wallets`, `ai_ledger`, `ai_topups` | carteira/ledger/recargas avulsas | **Preservar** operação monetária independente da permissão de recurso | Efeito de crédito idempotente confirmado por Roberto |
| `store_access_allowed`, `merchant_paid_access`, `merchant_plan_limits`, `upgrade_entitlement_allowed`, `personalized_private.billing_state` | regras SQL de acesso vigentes | **Preservar** até testes diferenciais por loja e ambiente; `commercial-core` inicialmente é shadow/novo fluxo | Nunca substituir RPCs financeiras/control sem revisão |

**Achado impeditivo:** o índice global `subscriptions_legacy_store_unique` é logicamente incompatível com múltiplos contratos independentes para a mesma loja. Não foi removido; precisa de plano de transição, revisão de dependências e reconciliação. O índice `subscriptions_one_open_upgrade` já existe, mas não corrige o impedimento do índice global. Reconsultar `pg_index` e comparar com `pg_get_indexdef` ao iniciar migração.

## SQL de arquitetura-alvo (rascunho ilustrativo; **NÃO RODAR EM PRODUÇÃO**)

A proposta abaixo demonstra constraints, índices, isolamento e reservas. Roberto e o coordenador deverão definir os nomes finais, a criação de schema privado e a inclusão das migrações oficiais. **Não execute este bloco sem revisão e testes de restore em ambiente descartável.**

```sql
-- DOCUMENTAÇÃO / PROPOSTA APENAS; NÃO CONECTADA À PRODUÇÃO.
-- A) Dados canônicos de cotação e aceite, sem assinatura/contrato paralelos.
create schema if not exists commercial_private;
revoke all on schema commercial_private from public, anon, authenticated;

create table commercial_private.quotes (
  id uuid primary key,
  store_id uuid not null references public.stores(id),
  actor_id uuid not null references auth.users(id),
  offer_code text not null,
  offer_id uuid not null,
  price_version text not null,
  environment text not null check(environment in ('sandbox','production')),
  provider_account_id text not null,
  currency text not null default 'BRL' check(currency='BRL'),
  cycle text not null check(cycle in ('MONTHLY','ONE_TIME')),
  quantity integer not null check(quantity between 1 and 10000),
  unit_cents integer not null check(unit_cents > 0),
  total_cents integer not null check(total_cents > 0),
  limits jsonb not null,
  issued_on date not null,
  expires_on date not null,
  created_at timestamptz not null default now(),
  check(total_cents::bigint=unit_cents::bigint*quantity::bigint),
  check(expires_on >= issued_on)
);
create index quotes_lookup on commercial_private.quotes
  (store_id,actor_id,environment,provider_account_id,expires_on);

-- B) Estado da aceitação; sem repetir o objeto contrato de subscriptions.
create table commercial_private.accepted_operations (
  id uuid primary key, -- operationId estável; não depender da referência externa do Asaas
  idempotency_key uuid not null,
  quote_id uuid not null references commercial_private.quotes(id),
  store_id uuid not null references public.stores(id),
  actor_id uuid not null references auth.users(id),
  environment text not null check(environment in ('sandbox','production')),
  provider_account_id text not null,
  fingerprint text not null,
  external_reference text not null,
  state text not null check(state in ('reserved','pending','reconciling','confirmed','failed')),
  created_at timestamptz not null default now(),
  unique(environment,provider_account_id,store_id,idempotency_key),
  unique(environment,provider_account_id,external_reference)
);
-- O corpo da RPC deve recarregar quote autenticada, travar no banco, comparar fingerprint,
-- reusar a mesma operationId e rejeitar chave reusada com payload diferente.

-- C) Períodos semifechados [início,fim), ligando cobranças existentes.
create table commercial_private.coverage_periods (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id),
  contract_id uuid not null references public.subscriptions(id),
  payment_id text not null references public.billing_charges(provider_payment_id),
  environment text not null check(environment in ('sandbox','production')),
  provider_account_id text not null,
  start_on date not null,
  end_exclusive date not null,
  financial_state text not null,
  disposition text not null check(disposition in ('retain','revoke','review')),
  evidence_verified boolean not null default false,
  created_at timestamptz not null default now(),
  check(start_on<end_exclusive),
  unique(environment,provider_account_id,contract_id,payment_id,start_on,end_exclusive,financial_state,disposition)
);
create index coverage_by_contract_date on commercial_private.coverage_periods
  (store_id,environment,provider_account_id,contract_id,start_on,end_exclusive);
-- Também precisa de trigger ou RPC para provar que payment/contract pertencem à mesma loja,
-- ambiente e conta: FK simples acima NÃO GARANTE esse cruzamento.

-- D) Reservas atômicas de medição, sem substituir contadores canônicos já existentes.
create table commercial_private.usage_reservations (
  id uuid primary key default gen_random_uuid(),
  operation_id uuid not null,
  store_id uuid not null references public.stores(id),
  environment text not null check(environment in ('sandbox','production')),
  provider_account_id text not null,
  contract_id uuid references public.subscriptions(id),
  grant_id text,
  resource text not null,
  requested_quantity integer not null check(requested_quantity>0),
  status text not null check(status in ('reserved','committed','released')),
  created_at timestamptz not null default now(),
  check(num_nonnulls(contract_id,grant_id)=1),
  unique(environment,provider_account_id,store_id,operation_id,resource)
);
create index usage_reservation_pending on commercial_private.usage_reservations
  (store_id,environment,provider_account_id,resource,status);

-- E) A RPC deve SERIALIZAR por (store,scope,resource,period):
-- BEGIN; SELECT metered_count,active_reserved FROM canonical_meter FOR UPDATE;
-- conferir UNIQUE de operation_id, quota atual, tenant e entitlement; calcular usado+reservado+pedido;
-- INSERT reservation; UPDATE canonical meter or reservation aggregation; COMMIT;
-- Repetição da mesma operationId retorna a reserva existente; diferente payload => conflito.
-- Não fazer SELECT e UPDATE em chamadas independentes via JS.

-- F) Segurança em schema NÃO exposto: restringir RPCs e exigir service-role/autorização.
alter table commercial_private.quotes enable row level security;
alter table commercial_private.accepted_operations enable row level security;
alter table commercial_private.coverage_periods enable row level security;
alter table commercial_private.usage_reservations enable row level security;
revoke all on all tables in schema commercial_private from public, anon, authenticated;
-- Funções SECURITY DEFINER futuras devem ter search_path='', grants explícitos
-- e checar actor/store/environment/provider_account em todas as operações.

-- G) ATENÇÃO: revisar dependências antes de remover o índice legada que bloqueia add-ons:
-- drop index concurrently public.subscriptions_legacy_store_unique; -- SOMENTE APÓS APROVAÇÃO
-- A criação de UNIQUE por (store_id,kind,environment) exige política sobre coexistência
-- de sandbox/produção, e preservação do índice one_base_plan.
```

### Testes SQL de concorrência propostos

- Dois clientes em `READ COMMITTED` tentam reservar o último SKU/crédito; só **uma transação** confirma.
- Duas requisições usam a **mesma** `operation_id`, mesmo fingerprint; ambas recebem ID único existente.
- Mesma chave com quote/actor/scope/cents distintos deve dar erro de conflito, sem debitar saldo.
- Tenant A tenta reservar quota para store B; negar em SQL, mesmo se front-end enviar UUID válido.
- Sandbox e produção com a mesma loja e referência não misturam cobranças, cotação, reserva ou acesso.
- Timeout na API Asaas depois do INSERT de operação; retomada usa mesma operação e busca por referência antes de POST.
- Estorno, disputa e reembolso parcial geram mudança auditável do período; não apagar o intervalo anterior.

**Condição para integração:** manter `subscriptions` como contrato único; `billing_charges` como cobrança única; `commercial_private` somente registra quote/operação/período/reserva, sem segunda autoridade financeira.
