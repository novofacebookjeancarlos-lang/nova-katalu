# Inventário de corte comercial — Nova Katáluu

**Escopo:** branch `reconstrucao/adao-comercial` baseada na main `de948c1e544663159453e8d522ef903213d4d36c`. Nenhum arquivo histórico de `supabase/migrations` foi reescrito. O banco oficial e a plataforma antiga `katalu.com.br` não foram tocados.

## Arquivos removidos efetivamente
- `src/features/platform-subscription/start-contract.server.ts` — cálculo de mensalidade e cobrança inicial conforme onboarding visual, supersedido por `commercial_quote_bundle` e `commercial_accept_bundle`.
- `src/features/platform-subscription/commercial-gateway.server.ts` — fluxo de assinatura Asaas por adicional e recuperação de contrato separado.
- `src/features/platform-subscription/upgrade-api.server.ts` — acesso e contratação de addons com vencimento próprio.
- `src/features/commercial-core/compatibility-shadow.ts`, `compatibility-shadow.server.ts`, `roberto-compat.server.ts` — shadow comparativo e antiga ponte financeira.
- `src/features/platform-subscription/personalized-pricing/pricing.v1.ts`, `pricing.v2.ts`, `pricing.config.ts`, `calculate-plan.ts` — todas as tabelas locais de preço, arredondamento, fotos e tiers.
- `src/features/platform-subscription/personalized-pricing/quote.server.ts`, `paid-upgrade.server.ts`, `unified-plan.server.ts`, `change-policy.ts`, `usage.server.ts` — cálculos/contratação anteriores.
- `src/features/platform-subscription/personalized-pricing/trial-confirmation.tsx` — painel de trial com preço presumido.
- `tests/commercial-mission03.test.mjs`, `commercial-mission04.test.mjs`, `commercial-transactional-closure.test.mjs` — antigos testes de shadow/dupla porta financeira.
- `tests/personalized-pricing.test.mjs`, `personalized-checkout-quote.test.mjs`, `personalized-usage-preflight.test.mjs` — testes do cálculo/quotes removidos.

## Substituições e consumidores fechados
- `billing-start-api.server.ts`: contrato antigo substituído por roteamento exclusivo a `commercialPost`.
- `billing-account-api.server.ts`: antigas ações de adicional e cotação personalizada retornam HTTP **410**, sem fallback por flag.
- `billing-account-read.server.ts`: preços obtidos de `commercial_catalog`, direitos de `commercial_access_snapshot`, sem `pricingConfig` ou `unifiedPlanSummary`.
- `control/financial-administration.server.ts`: comando antigo `schedule_upgrade` retorna 410. Fluxo de estorno **de Roberto foi preservado**.
- `control/plan-settings.tsx`, `control/subscription-operations.tsx`, `personalized-pricing/plan-builder-card.tsx`, `personalized-pricing/unified-plan-options.tsx`: sem preços locais, consultam ou exibem somente dados comerciais canônicos. Miguel fará a interface final.
- `src/routes/checkout.tsx`: remove preparação de trial/upgrade por cálculo no browser, bloqueio visual para contratar e formulário da rota antiga.
- `personalized-pricing/selection.ts`: transporte de modalidade, não valor; `preview-state.ts`: flag local de preço desabilitada.
- `commercial-core/index.ts`: exports antigos removidos.

## RPCs desativadas por contrato SQL 05
A proposta `05-retire-legacy-commercial.pg17.sql` revoga `PUBLIC,anon,authenticated,service_role` para:
`reserve_upgrade_contract`, `ensure_plan_contract`, `commercial_create_quote`, `commercial_accept_quote`, `commercial_read_quote`, `commercial_read_offer`, `commercial_read_contracts`, `commercial_read_grants`, `commercial_read_usage`, `commercial_read_coverage`, `commercial_read_observations`, `commercial_read_operation`, `commercial_transition_operation`, `commercial_verify_legacy_contract`, `commercial_bind_verified_contract`, `commercial_quote_target`, `billing_quote_target`, `billing_quote_evidence`, `reserve_personalized_initial`, `start_personalized_trial`, `prepare_personalized_trial_conversion`, `upgrade_personalized_trial`, `reserve_paid_plan_upgrade`, `confirm_paid_plan_upgrade`, `confirm_trial_billing`, `control_set_store_courtesy`, `control_upgrade_pilot`, `control_set_personalized_trial_campaign`.
`reserve_upgrade_contract` também recebe corpo de negação. `merchant_paid_access`, `store_access_allowed`, `personalized_trial_access`, `personalized_private.current_limits`, `ai_private.merchant_access`, `upgrade_entitlement_allowed`, `merchant_plan_limits` são **substituídas** por leitores da mesma função `commercial_private.rights`. Não revogar as RPCs que Felipe usa para produto nem os escritores financeiros de Roberto.

## Tabelas/índices/flags antigos: consolidação Eva
Mantidos no histórico físico **apenas** para não falsificar migrações aplicadas; não são fontes de preço/direito:
`public.addon_catalog`, `public.personalized_contract_terms`, `public.personalized_contract_state`, `public.personalized_trials`, `public.personalized_paid_upgrade_requests`, `public.personalized_trial_campaign`, `control_private.store_courtesies`, `public.legacy_lifetime_grants`, índices de assinatura por `(store_id,kind)`, antigas `billing_charges` de addon não financeiro. As tabelas econômicas `billing_private.observations`, `commercial_private.coverage` e `financial_observations` pertencem ao contrato Roberto e **não** devem ser eliminadas. `public.personalized_usage_counters` pertence ao escritor Felipe e continua sendo o contador canônico transacional.
As flags antigas `VITE_PERSONALIZED_PLAN_PREVIEW`, `ENABLE_PERSONALIZED_PLAN_QUOTE` e preços de `.env` não são consultadas pelos caminhos novos. Eva removerá configurações antigas **após** corte integrado. Deixar tabelas sem consumer não constitui fallback, mas impedir novos writers no banco é obrigatório.

## Esquema novo, sem estados redundantes
- `commercial_private.offer_definitions`: identidade e metadados; `offers`: revisões imutáveis em centavos.
- `quotes` e `quote_items`: intenção completa, hash e preço aceitos; `operations`: aceitação idempotente e mudança programada.
- `public.subscriptions(kind='plan')`: **uma assinatura por loja**, mesma referência remota; `subscription_items`: itens vigentes, com fonte de operação e job financeiro.
- `grants`: trial/cortesia/vitalício auditados; `coverage/financial_observations`: prova financeira Roberto; `usage_reservations`: consumo Felipe.
Nenhuma tabela separada para cobrança de domínio/Bling/Google/TikTok; inclusão de preços depende do Control.

## Gatilhos de bloqueio para Eva
1. Não aceitar dados comerciais anteriores sem `preflight` do esquema 01; não há migração de contratos reais na nova Katáluu.
2. Não liberar pagamento até Roberto implementar **uma única assinatura Asaas** que reflita os itens e valor consolidados e prove ativação/reversão integrada do trigger `zz_adao_activate_verified_bundle`.
3. Não habilitar Control/Miguel Turbine sem provar emissão/aceitação autenticadas e quote imutável; Felipe deve provar estoque/cadastro com mesma transação e limites extras.
4. Não subir a produção ou alterar a main nesta branch; PR de integração é para Eva.

## Testes substitutos
`tests/reconstrucao-adao.pg17.sql` executa plano, pacote de produtos, fotos, preço configurado somente em teste, cotação imutável, replay, uma assinatura, trial/cortesia, limite, revogação e negação sem pagamento em um PostgreSQL 17 sem rede. `tests/reconstrucao-adao.test.mjs` protege o contrato de imports e ausência de fallback. `scripts/reconstrucao/adao-pg17.sh` reconstrói baseline+M09 antes de compilar as propostas 01–05.

## Fechamento por item e cobrança proporcional — complemento 05/dez/2026

A regra de agendar **todos** os upgrades para a próxima renovação foi revogada. O SQL `03-commercial-authority.pg17.sql` não procura mais a operação pendente mais antiga por contrato, data ou valor: identifica o pagamento pelo ID imutável em `operation_payment_bindings`, verifica `billing_private.observations(job_id)` e a cobertura financeira Roberto antes de inserir `item_coverage`. O addon pago tem origem financeira individual; uma reversão não invalida a fonte distinta do plano-base ou de outros adicionais.

Novas estruturas indispensáveis para Adão/Roberto, ainda **propostas**, não criadas no banco oficial: `commercial_private.financial_quotes`, `financial_quote_lines`, `operation_payment_bindings`, `payment_binding_lines`, `item_coverage`, `operation_changes` (diff de operação; não outro contrato), colunas de revisão de `public.subscriptions` e da cotação. O índice `commercial_one_pending_subscription_change` da primeira proposta foi substituído por verificação transacional de conflitos por código de oferta. As assinaturas de adicionais continuam removidas; não se cria substituto no Asaas.

O escritor financeiro M09 **permanece Roberto**: o PR #146 ainda deve reconhecer `charge_cents` proporcional e `coverage_until_exclusive` até a próxima renovação, registrar vínculo da operação antes do primeiro job, processar estornos individuais e fazer conciliação de valor na assinatura única. Sem isso, cotação comercial de mudança falha fechado, e não se afirma ativação proporcional integrada.

O contrato do frontend Control/Meu Plano/Turbine está em `DTO-INTEGRACAO-FELIPE-MIGUEL-EVA.md`: `quoteDetails` aguarda `financeState=ready` (Roberto) antes de retornar hash para aceite; `state.activeItems` são direitos verificados; `state.projectedItems` são apenas intenções pendentes. Nenhum valor proporcional é calculado no navegador.

Não reativar `pricing.v1`, `pricing.v2`, `commercial-gateway.server.ts`, `personalized-pricing/quote.server.ts`, nem rotas `upgrade-api`. Não derrubar os escritores de catálogo/estoque de Felipe ou o writer `billing_private.apply_fenced_payment` de Roberto.


## Fechamento da restrição M09 e dos ciclos (05/dez/2026)

Origem comprovada no M09 imutável `supabase/migrations/20261204200015_m09_roberto_16.sql`:
`CREATE UNIQUE INDEX commercial_operation_contract_once ON commercial_private.operations(contract_id)`.
O objeto é **índice**, não a unicidade da assinatura nem uma constraint da tabela.
A proposta **01** retira esse único índice indevido e cria o filtro
`commercial_initial_operation_once` para no máximo uma operação de aceitação
inicial por assinatura. Permanecem PK de operação, UNIQUE de cotação, índice
idempotente com conta/ambiente/loja, FK contratual e revisão serializada pela
função `commercial_accept_bundle`. `operation_changes` impede duas operações
pendentes que alterem o mesmo `offer_code`.

Correções complementares: `item_paid_at` consulta a **última disposição** da
`coverage` verificada, sem exigir que a reobservação mantenha o mesmo job da
aquisição original; a aquisição guarda seu `source_job_id` imutável.
`next_renewal` passa a admitir `additional` e `increase`; seu vencimento
operacional é o ciclo futuro e não a validade curta do consentimento inicial.
A cotação financeira de Roberto é gerada em `commercialPost(action=quote)`
por `public.billing_price_bundle` apenas se `financeQuoteRequired=true`, sem
criar cobrança ou precificar no browser.

**Dependências não demonstradas por esta branch:** agrupamento de várias
operações agendadas na mesma renovação, cobrança/estorno proporcional via
writer definitivo de Roberto, lock cruzado com operações de Felipe e
`quoteDetails` completo na UI final Miguel/Eva. Declarar isso no gate, nunca
criar segundo escritor/precificador.
