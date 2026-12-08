# E4 — Matriz de consumidores premium (somente leitura)

**Estado: PARCIAL · 06/12/2026 · fonte `main` 05f8100 · Supabase `kzimrbknxnmczssirguu`.**

## Autoridade efetiva

`commercial_private.rights(shop)` é a fonte atual de direitos pagos, concessões e serviços, obtida a partir de `commercial_private.subscription_items`, `offer_definitions` e cobertura verificada. **Não confundir** `upgrade_entitlement_allowed` com concessão piloto: sua definição atual já consulta `commercial_private.rights`. Nenhuma mudança ou aprovação de venda foi feita.

Os serviços oferecidos no banco existem como `addon.bling`, `addon.custom_domain`, `addon.google_shopping`, `addon.tiktok_shop` e `service.ai.usage`, todos com `status='draft'` na leitura de 06/12. Não se pode declarar essas ferramentas disponíveis para contratação real.

| Ferramenta | Entrada na aplicação | Fonte de decisão | Resíduo do legado / risco |
|---|---|---|---|
| IA em lote | `src/features/bulk-ai/bulk-api.server.ts` | `operationalDecision(...,'ai.bulk')` + reserva financeira canônica | Validar consumo de créditos, corrida e integridade de `ai_bulk_batches`; não liberar sem pagamento comprovado |
| Google Shopping | `src/features/google-feed/feed-api.server.ts`; `feed-storage.server.ts` | `operationalDecision(...,'integration.google_shopping')` + RPC `google_feed_access` | RPC ainda calcula `validUntil` com `subscriptions(kind='google_feed')` e `store_addon_pilots`; migração necessária |
| ERP/contador | `src/features/erp-export/export-api.server.ts`; `accountant.server.ts` | `erp_export_snapshot` + `upgrade_entitlement_allowed` | Mapeamento `erp_export → bling` na RPC; confirmar se a oferta é compartilhada ou deve ser separada antes de alterar preço/direitos |
| Domínio próprio | `src/features/custom-domain/domain-api.server.ts`; `domain-routing.server.ts` | `operationalDecision(...,'integration.custom_domain')` + `custom_domain_route_snapshot` | Snapshot ainda usa `subscriptions(kind='domain')` e `store_addon_pilots` para `validUntil`; mudança afeta roteamento/SSL |

## Dependências SQL reais (consulta `pg_get_functiondef` em leitura)

As funções com referência direta a `store_addon_pilots` incluem `commercial_read_grants`, `control_upgrade_overview`, `control_upgrade_pilot`, `custom_domain_route_snapshot` e `google_feed_access`. A função `commercial_private.check_offer_policy` referencia `addon_catalog`, assim como `claim_upgrade_email`, `control_upgrade_overview` e `katalu_upgrades_release_marker`. Nenhuma das duas tabelas tem prova de zero uso.

Contagens **observadas** (não exportar valores ou pessoas): `addon_catalog=4`, `store_addon_pilots=6`, `legacy_lifetime_grants=0`, `personalized_paid_upgrade_requests=1`, `ai_weekly_credit_exclusions=1`. O fato de uma tabela estar vazia não autoriza DROP. A última precisa de exportação privada da única linha e de backup antes de sua remoção preautorizada.

## Plano sem mudança financeira nesta rodada

1. Preservar as verificações já centralizadas em `commercial_private`; não adicionar fallbacks de `store_addon_pilots`.
2. Preparar migrações **aditivas e reversíveis** para remover a dependência de prazo antigo das duas RPCs de domínio/feed, mantendo o escopo da loja, status do contrato e limites de cobertura realmente pagos. Comparar cada saída sob contrato válido, vencido e sem assinatura.
3. Reconciliar explicitamente a decisão do produto para `erp_export` versus `bling`; **não criar oferta, preço, flag ou cobrança por inferência**.
4. Validar em PostgreSQL 17 isolado, tenant isolado e cenários de pagamento/estorno; gerar backup real/restauro antes de promover. O Worker só recebe código dependente **depois** da migração.
5. Registrar por sete dias evidências de zero uso em Git, RPC, triggers, views, policies, `pg_stat_user_functions` e logs; **somente então** revisar DROP pré-autorizado um objeto por vez, sem CASCADE.

**Rollback:** restaurar as definições originais das RPCs e o backup verificado se houver alterações persistentes; não alterar endpoints financeiros nem reprocessar jobs em quarentena. O código e o banco de produção continuam inalterados.
