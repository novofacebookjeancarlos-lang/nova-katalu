# Financeiro — prioridade P0, diagnóstico somente leitura 07/12/2026
Base Git c63d640757eef7cae53902b223afbcb6b1af1e1b. Frente separada de marketplaces. Nenhum secret consultado, nenhuma operação financeira disparada, nenhum job reaberto.

## Evidência SQL (produção; somente agregado)
```sql
SELECT kind,state,last_error_code,count(*) AS total,
 min(attempts) AS min_attempts,max(attempts) AS max_attempts
 FROM billing_private.jobs WHERE state IN ('queued','processing','quarantined','retry')
 GROUP BY kind,state,last_error_code ORDER BY state,kind,last_error_code;
```
| kind | state | code | count | attempts |
|---|---|---|---:|---|
| payment | quarantined | IDENTITY_MISMATCH | 5 | 1–1 |
| payment | quarantined | PAYMENT_RECONCILE | 6 | 12–12 |
| domain | queued | null | 2 | 0–0 |
| google_feed | queued | null | 2 | 0–0 |

A contagem histórica de três não corresponde mais à consulta atual. Quatro jobs sem tentativa são projeções, não pagamentos. Não inferir que a causa seja cron 503 sem correlação. Não reabrir os onze jobs em quarentena.

## Contratos e causa ainda não determinada
- [billing-durable-queue.server.ts L13–44](../../src/features/platform-subscription/billing-durable-queue.server.ts#L13-L44): accountContext verifica ambiente, schema, correspondência conta/carteira no banco e resposta autenticada de /wallets/ (lista de uma carteira). Falha nessa etapa pode ser configuração, HTTP, transporte, payload ou account_verification. Não trocar comparação por fallback.
- [billing-durable-queue.server.ts L63–79](../../src/features/platform-subscription/billing-durable-queue.server.ts#L63-L79): obtém snapshot autenticado e aplica RPC fenced; erros de identidade e outros dados inválidos não são aceitos.
- [billing-durable-policy.ts L12–22](../../src/features/platform-subscription/billing-durable-policy.ts#L12-L22): IDENTITY_MISMATCH agrupa várias causas (inclusive unlinked payment, snapshot/refund inválido, AI topup mismatch). A contagem não prova carteira divergente.
- [billing-durable-policy.ts L60–85](../../src/features/platform-subscription/billing-durable-policy.ts#L60-L85): projeções e drain dependem de controles distintos; não habilitar flags de vendas como reparo.
- [observe-production-billing-cron.mjs](../../scripts/fundacao/observe-production-billing-cron.mjs): já existe observação sanitizada do cron natural e gate de wallet/fila/scan. Reutilizar, não criar rotina paralela.
- Health público no run [47823065779](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47823065779/job/146642252209) em 07/12: domínio principal, app e Control responderam com SHA 14f9813da0c9784086e06bbec97f8be303caa79b. Isso não prova cron financeiro saudável.

## Próximos passos (P0)
1. Operador do Worker nova-katalu verificar somente presença e correspondência da identidade de conta/carteira de produção, usando os gates existentes, sem mostrar valores. Conferir nomes ASAAS_PLATFORM_ACCOUNT_ID, ASAAS_PLATFORM_WALLET_ID e flags de drain/reconcile/effects; nenhum valor ou segredo precisa ser enviado no chat.
2. Capturar diagnóstico sanitizado do cron natural (correlationId, routine, stage, category, status, durationMs, result) do SHA publicado. Localizar primeiro estágio que falhou; distinguir wallet, durable_queue, incremental_scan e internal_http. Não disparar jobs financeiros manualmente. Este ambiente não dispõe de ação Cloudflare tail autenticada; sem essa evidência não atribuir causa ao 503 atual.
3. Para pagamentos em quarentena, revisão individual por operador autorizado, comparar no ambiente de produção os vínculos de pagamento, cliente, contrato, conta, valor e snapshot; exportar apenas códigos/contagens/booleans. Com evidência, corrigir causa em PR financeiro separado, ensaio PG17, não reabrir job nem criar cobrança sem autorização. Provar cron natural e reconciliação, manter bloqueio comercial.

Estado: PARCIAL / diagnóstico. Nenhum reparo da carteira, cron ou fila foi comprovado. Nenhum deploy.
