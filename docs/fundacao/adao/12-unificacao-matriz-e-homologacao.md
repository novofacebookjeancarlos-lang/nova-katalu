# ADÃO M04 — matriz de integração e homologação (CANDIDATO; sem deploy)

Base Adão `c8d0e32a9fcfaaf5661f60a8a9adfe741e3bebbf`; referências verificadas em 04/12/2026: Roberto `49fa902a80a54cd5f1ed43811c550f92477b548e`, Eva `9cbaf799df688ca84480054c0adf3592339a5f4a`, Felipe `960d4894489044748d0a9eb7db2a6f4899932b42`. Antes da integração, reconfirmar os quatro SHAs.

## Ordem definitiva e responsáveis
1. **Eva** reconstrói esquema oficial/ledger no PostgreSQL 17 isolado, resolve divergências, grants, políticas e teste de restauração; sem alterações no Supabase oficial.
2. **Roberto** aplica no isolado, após revisão, `billing-durable.proposed.sql`, `billing-reconciliation.proposed.sql` e `billing-control.proposed.sql`. Comprovar conta/ambiente, lease, observations e integração financeira.
3. **Adão** propõe `07-commercial-core.pg17.candidate.sql` + `11-commercial-finalization.candidate.sql` nessa ordem, com ofertas desativadas e dados sintéticos. `09-subscriptions-index-replacement.candidate.sql` SOMENTE depois da auditoria estrutural e de todas as consultas legadas.
4. **Felipe** integra medidores ao cadastro efetivo de produtos: criação e confirmação de reserva dentro do MESMO BEGIN/COMMIT; Adão não mexe em `variants.stock`.
5. **Coordenador/Eva** comparam silenciosamente RPCs antigas e novo direito; realizam teste PG17 com conexões independentes, provas de reembolso e concorrência; aprovam sequência de ativação sem mudar direitos antigos.
6. **CI do SHA exato** na branch de Adão, usando workflow isolado de Eva. Nenhum merge/deploy antes de aprovação e homologação.

## Matriz por componente

| Arquivo/componente | Roberto | Felipe | Eva | SQL | Teste | Antigo substituível | Rollback |
|---|---|---|---|---|---|---|---|
| `contracts.ts`, `offers.ts` | Identidade de conta/evidência | — | tenant/Auth | 07 + 11 | quote/estado | precificação dispersa só após paridade | suspender aceite, manter termos |
| `persistence.server.ts` | contrato e fatos verificados | reserva consumo | grants, ACL | 07 + 11 | leitura/escopo/concorrência | consultas paralelas após paridade | manter RPCs legadas |
| `roberto-compat.server.ts` | recovery, source job, idempotência | — | fila/outbox | 11 | timeout, replay, fraudes | não substitui Asaas | desligar projeção |
| `compatibility-shadow.server.ts` | situação financeira | acesso loja | telemetry/PII | RPCs antigas | diferenças real vs novo | acessos SQL somente após homologar | modo leitura desligado |
| `merchant-view.ts` | vencimento, faturas | UI compartilhada | a11y/design | nenhum | moeda/status | read models futuros | tela antiga |
| `07-commercial-core.pg17.candidate.sql` | conta/ambiente | — | ACL | etapa 3 | PG17 | nenhuma tabela produtiva | descartar base isolada |
| `11-commercial-finalization.candidate.sql` | jobs/observations autoritativos | produto/medidor | RLS/security | etapa 3 | PG17, duas conexões | direito novo só após paridade | desligar adoção |
| `09-subscriptions-index-replacement.candidate.sql` | provider, cancelamento | — | pg_index, backup | ÚLTIMO | vários adicionais/legado | índice global legado | rollback por flag; recriar índice só se possível |

## Garantias e fronteiras de transação

**Ofertas:** preço imutável em `commercial_private.offers`; estado operacional em `offer_availability` ligado a `addon_catalog`. Mudar versão atual/pausar venda nunca altera contratos pagos.

**Cotação e aceite:** `commercial_create_quote` autentica loja/ator, carrega preço no banco sob lock; `commercial_accept_quote` trava quote e unicidade de operação. Duas chaves para o mesmo aceite devem recuperar a mesma operação ou gerar conflito; uma confirmação não pode criar duas assinaturas. Nenhum preço vindo da UI é autoridade.

**Financeiro:** a branch de Roberto expõe `FinancialFact`/`FinancialFactConsumer` e fila de observações, mas não fornece ainda operação universal `prepareCommercialIntent` utilizável por Adão. `RobertoCommercialGateway` é porta de adaptação, NÃO um segundo cliente Asaas nem uma implementação financeira já operacional. A resposta perdida exige busca por referência externa antes de POST.

**Projeção:** origem econômica obrigatória `billing_private.observations(job_id)` + `billing_private.jobs` + `billing_charges`. `contract_bindings` prova ambiente/conta por cobrança real. `commercial_private.financial_observations` é projeção vinculada ao job; sem job verificado = sem cobertura. Disputas e reembolsos parciais ficam em revisão quando a política financeira não estiver homologada. Jamais forjar receita.

**Direitos legados:** `paid_until` inclusivo só é elegível por prova contratual individual (`commercial_verify_legacy_contract`). Contratos sem prova de conta permanecem nas RPCs antigas; não atribuir automaticamente titularidade da conta atual.

**Consumo:** reserva revalida autorização, conta, assinatura, cobertura, medidor e quantidade sob lock. `commercial_commit_product_usage` exige o produto criado na própria transação SQL. HTTP posterior não garante atomicidade. Excluir/corrigir produto não consome novas unidades; foto/vídeo/armazenamento exigem adapters e unidades aprovadas antes de permitir novas reservas.

**Índice legado:** `subscriptions_legacy_store_unique` está válido/ativo e impede múltiplos contratos por loja. Índices parciais existentes `subscriptions_one_base_plan` e `subscriptions_one_open_upgrade` exigem verificação de pg_index, indkey, predicado, dependências e prova PG17; só então remover o legado. Verificadas consultas de plano por `kind='plan'` em `api.billing.account.ts` e `api.billing.start.ts`; adicionais em `upgrade-api.server.ts` usam kind/status. Varrer TODAS as RPCs/rotas antes da remoção.

**CI e banco:** 108 testes isolados não são homologação de PG17/checkout financeiro. Executar `npm ci`, `npm run check`, `npm test`, `npm run build` no repositório completo e testes com 2 conexões em banco descartável. Não executar DDL no Supabase oficial.

## Cenários para prova de concorrência

Aceite simultâneo e chaves diferentes; retorno perdido do gateway; preço atualizado; cancelamento/recontratação; vários add-ons com datas independentes; última unidade; produto não criado (rollback), confirmação simultânea e abandono; suspensão/expiração/revogação concorrentes; reversão/reembolso/disputa favorável; cobrança futura com lacuna; cross-tenant; contrato sem prova de conta.

## UX e rollback

Não foram alteradas telas. `merchant-view.ts` é um contrato puro para português, preço e status. Futuras telas Meu plano, Serviços e Pagamentos dependem dos dados reconciliados de Roberto; qualquer tela exige design system, revisão real mobile/desktop e acessibilidade. Para rollback parar APENAS novas vendas e materialização comercial, manter webhook, filas, cobranças, conciliação e períodos já pagos. Não descartar histórico nem tentar recriar índice global com múltiplos contratos existentes.
