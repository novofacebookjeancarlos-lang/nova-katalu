# Auditoria separada — dependências financeiras e legados (somente leitura)

Base: main `244e095c`, 07/12/2026. **Nenhum código financeiro, banco, webhook, permissão ou cobrança alterado.**

## Fonte canônica demonstrada no código
- `src/routes/api.commercial.ts` possui apenas import de `../features/commercial-core/canonical-api.server.ts` e delega GET/POST. Não importa nenhum `upgrade-*` ou `personalized-pricing/*`. **O handler HTTP comercial é canônico.**
- `src/features/commercial-core/canonical-api.server.ts` importa `billing-durable-queue.server.ts`, `billing-control.server.ts`, `billing-environment.server.ts` e `billing-durable-policy.ts`. A presença de auxiliares de cobrança **não cria nova autoridade de preço** por si só. Rastrear o chamador até SQL e provedor antes de declarar conformidade completa.

## Legados: uso encontrado ou não demonstrado
| Arquivo | Evidência estática concreta | Decisão |
| --- | --- | --- |
| `upgrade-marketplace.tsx` | Componente de interface que importa `../commercial-ui/client` para `catalog/state/quote/accept/merchantFinance`, `upgrade-catalog` e um tipo de `upgrade-policy` | **Não excluir:** UI de ferramentas/contratação ainda tem consumidores que devem ser rastreados |
| `upgrade-catalog.ts` | Catálogo descritivo exibido pelo marketplace; `legacyUpgrade` traduz nomes históricos | UI/depreciação precisa ser provada separadamente |
| `upgrade-policy.ts` | Define `UpgradeKind`, cálculo de grace/coverage; tipo importado por marketplace e pelo provider | Há consumo estático, mas função de cobertura tem de ser auditada |
| `upgrade-provider.server.ts` | Define `ensureUpgradeProvider`, referencia `upgrade-policy` e `billing-durable-policy` | Produção **não verificada**: testar logs/chamadores e provas de não uso antes de apagar |
| `upgrade-cancellation-provider.ts` | Importa `upgradeReference` do provider antigo e integra cancelamento remoto | **Não apagar** sem provar zero uso; risco de cobrança/estorno |
| `upgrade-email-policy.ts` | `upgradeNotice` gera mensagens de evento | Logs/chamadores ainda não verificados |
| `personalized-pricing/index.ts` | Reexporta `selectionForMode`, `decodeSelection` | `selection.ts` contém marcador `kataluu.retired-plan-preview`, mas consumidores não foram exauridos |
| `personalized-pricing/usage.ts` | `planUsageIssue` e `minimumForUsage` dependem de `PlanSelection` | Necessita rastrear uso no onboarding e testes |
| `personalized-pricing/upgrade-errors.ts` | Mapa de erros legíveis | Não misturar exclusão com UX, migrar consumidores se houver |

## `api.billing.account` — NÃO remover flags agora
`src/routes/api.billing.account.ts` delega ao `billing-account-api.server.ts`. O método POST possui encaminhamento real para **`bling_sync_job`, `bling`, `accountant_job`, `accountant`, `erp_export`, `google_feed_job`, `google_feed`, `domain`**. O GET aceita `bling_callback`, `bling`, `accountant_report`, `accountant`, `google_feed`, `domain`, `plans`, `canonical`, `payment`, `invoice`. Essas flags não são apenas sobras textuais: **o router ainda as despacha**, então eliminá-las quebraria clientes se existirem. O próximo PR financeiro deve migrar a API dos integradores para rotas dedicadas com autenticação equivalente e testar consumidores antes de remover flags.

## Prova exigida para futura remoção
1. `git grep` e AST de importação em `src/tests/scripts/workflows`, incluindo imports dinâmicos.
2. Inventário de URLs e flags de roteamento acessadas em produção por 7 dias, sem registrar dados pessoais.
3. Testes reais PG17/Asaas e rollback; nenhum pagamento sintético autoriza apagar serviço.
4. Migrar clientes para `commercial-core` onde for de fato cobrança SaaS, **não** transportar ERP, domínio ou Google Shop para uma rota de pagamentos.
5. Só excluir com prova zero chamadores e aprovação das zonas pertinentes; migrar em PR isolado, CI e healthcheck.

**Estado:** PARCIAL (auditoria de código), uso runtime ainda NÃO VERIFICADO. Não executar DROP nem retirar flags neste PR.
