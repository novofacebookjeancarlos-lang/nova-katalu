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


## Continuidade P0 — 07/12/2026
- Release ca6f2ada40c3706991a5e3dc10487cacd8207736, diagnóstico natural [47850255073/job/146748121417](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47850255073/job/146748121417): às 15:30 UTC, billing_account, billing_wallet, durable_queue, incremental_scan = ok; internal_http = 200. Não afirmar disponibilidade contínua nem reparo individual.
- Nova consulta confirma 5 IDENTITY_MISMATCH (1 tentativa), 6 PAYMENT_RECONCILE (12 tentativas), 2 domain + 2 google_feed queued (0 tentativa).
- Investigação de vínculo sem retornar IDs, valores ou dados pessoais:
```sql
WITH q AS (
 SELECT j.last_error_code,j.environment,j.event_type,
  EXISTS(SELECT 1 FROM billing_private.accounts a
   WHERE a.environment=j.environment AND a.account_id::text=j.account_id::text) AS account_matches,
  EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b
   WHERE b.provider_payment_id=j.payment_id AND b.environment=j.environment AND b.account_id::text=j.account_id::text) AS canonical_payment_binding,
  EXISTS(SELECT 1 FROM commercial_private.operation_payment_bindings b
   WHERE b.provider_payment_id=j.payment_id AND (b.environment<>j.environment OR b.account_id::text<>j.account_id::text)) AS other_scope_binding,
  EXISTS(SELECT 1 FROM billing_private.observations o WHERE o.job_id=j.id) AS has_observation
 FROM billing_private.jobs j WHERE j.kind='payment' AND j.state='quarantined'
)
SELECT *, count(*) AS total FROM q GROUP BY 1,2,3,4,5,6,7 ORDER BY 1,2,3,4,5,6,7;
```
Todos os 11 em production: conta do job cadastrada no mesmo ambiente (true); vínculo em operation_payment_bindings do mesmo escopo false; vínculo nessa tabela de outro escopo false; observação durável por job false. Distribuição: IDENTITY_MISMATCH/OVERDUE 1, IDENTITY_MISMATCH/RECONCILE 4, PAYMENT_RECONCILE/RECONCILE 6. Esta ausência não prova pagamento órfão: outros caminhos de contrato/topup/legado devem ser examinados antes de decidir correção. A comparação textual dos IDs serve somente à auditoria, não altera contratos runtime. Primeira consulta somente leitura falhou por tipos text/uuid, corrigida com casts; nenhuma mutação.
- Próximos passos: correlacionar rotas canônicas de contratos e recarga com snapshot autenticado Asaas sem divulgar identificadores; classificar causa por grupo e reproduzir em PG17; só então propor PR de reparo e aprovação específica para replay. Não criar binding artificial, não reprocessar, não liberar venda, não alterar carteira.


## P1 — revisão individual (07/12/2026, somente leitura)
A flag `production_sales_approved=true` permanece intacta: o novo comando deixou o campo de decisão em branco. Não equivale a autorização para Pix. Há 1 grant histórico, 0 grants disponíveis não usados, 0 aceitos.

Consulta por job, sem divulgar IDs de pagamento/loja/cliente: 11/11 conta/ambiente conferem; 0/11 binding canônico de operação, cobertura comercial, observação durável, classificação de webhook ou topup correspondente. 10/11 possuem cobrança legada e assinatura do mesmo ambiente, mas 0/11 binding de contrato. Jobs podem repetir a mesma cobrança; não são 11 clientes distintos. `store_id=null` no job payment é requisito do contrato, não causa do erro. Data abaixo em UTC.

| Job | Ambiente | Recebido UTC | Erro/tentativas | Cobrança local / contrato | Recebido no Asaas | Impacto e procedimento proposto |
|---|---|---|---|---|---|---|
| 1 | production | 05/12 01:01 | IDENTITY_MISMATCH / 1 | sem cobrança nem assinatura vinculada | NÃO VERIFICADO | A: risco alto de vínculo indevido; identificar origem antes de agir |
| 2 | production | 06/12 22:00 | PAYMENT_RECONCILE / 12 | pending, prazo local vencido/ausente, sem binding | NÃO VERIFICADO | B: risco de acesso indevido ou negado; observar e classificar |
| 3 | production | 06/12 22:00 | PAYMENT_RECONCILE / 12 | pending, prazo local vencido/ausente, sem binding | NÃO VERIFICADO | B |
| 4 | production | 06/12 22:00 | IDENTITY_MISMATCH / 1 | pending, prazo local vigente, sem binding | NÃO VERIFICADO | B |
| 5 | production | 06/12 22:00 | IDENTITY_MISMATCH / 1 | paid, prazo local vigente, sem binding | NÃO VERIFICADO | C: prioridade alta, pagamento local sem cobertura comercial |
| 6 | production | 06/12 22:15 | IDENTITY_MISMATCH / 1 | paid, prazo local vigente, sem binding | NÃO VERIFICADO | C |
| 7 | production | 06/12 22:30 | PAYMENT_RECONCILE / 12 | pending, prazo local vencido/ausente, sem binding | NÃO VERIFICADO | B |
| 8 | production | 06/12 22:30 | PAYMENT_RECONCILE / 12 | pending, prazo local vencido/ausente, sem binding | NÃO VERIFICADO | B |
| 9 | production | 06/12 22:45 | IDENTITY_MISMATCH / 1 | pending, prazo local vigente, sem binding | NÃO VERIFICADO | B |
| 10 | production | 06/12 23:15 | PAYMENT_RECONCILE / 12 | pending, prazo local vencido/ausente, sem binding | NÃO VERIFICADO | B |
| 11 | production | 07/12 00:30 | PAYMENT_RECONCILE / 12 | pending, prazo local vencido/ausente, sem binding | NÃO VERIFICADO | B |

Nenhuma loja encontrada pela cobrança está administrativamente suspensa; direito efetivo e perda de acesso ainda NÃO VERIFICADOS. Não confundir paid_until com direitos comerciais. IDs 5 e 6 podem referir-se à mesma cobrança. Campo remoto divergente NÃO VERIFICADO para todos: o código IDENTITY_MISMATCH agrupa múltiplas causas e PAYMENT_RECONCILE é fallback de retry. Não há conector autenticado Asaas nesta sessão. Solicitar exportação sanitizada do GET /payments/{id} na conta produtiva via operador autorizado (status, ambiente, matches de customer/contrato/externalReference/valor, sem IDs ou PII). A função `applyPaymentJob` já faz GET autenticado antes da RPC fenced; não chamar o worker ou a RPC para obter evidência, pois aplicam efeitos.

Procedimentos (propostas, não executados):
- A: classificar se pagamento pertence a operação legítima, recarga ou legado; se não houver vínculo verificável, não fabricar. Comparar snapshot com autoridade do contrato; preservar quarentena.
- B: verificar customer, ambiente, conta, valor, contrato, referência, estado e histórico do provedor; reproduzir falha em PG17 isolado; se identidade válida, propor correção do fluxo canônico e teste de observação fenced. Não criar binding por SQL manual.
- C: priorizar verificação de pagamento efetivo, cobertura e direito. `commercial_bind_verified_contract` exige observação aplicada para o mesmo job, contrato, cobrança, loja, ambiente e conta; não pode reparar estes casos diretamente (nenhuma observação). `commercial_verify_legacy_contract` é STABLE, exige binding existente, cobrança paid, cobertura vigente, última projeção confirmed/retain e ausência de observação posterior; não é função de concessão nem bypass. Só depois de prova e autorização específica usar o caminho canônico existente; medir direito antes/depois.
- Distinguir falhas de cobrança real e testes com fonte autenticada. Reprocessamento, estorno ou concessão manual proibidos até aprovação.

### Projeções 14/15/20/21
Todos due, conta correta, loja existe, nenhum job concorrente processing, zero tentativas. `drainBillingQueue` só chama projeções quando BILLING_EXTERNAL_EFFECTS_ENABLED=true; domínio requer também KATALU_CUSTOM_DOMAINS_ENABLED=true e BILLING_DOMAIN_PROJECTION_APPROVED=true; Google requer feedEnabled() e BILLING_GOOGLE_PROJECTION_APPROVED=true. Isso explica um caminho de não claim, mas flags efetivas do Worker não verificadas nesta sessão. Conferir exclusivamente nomes/booleanos no painel Cloudflare e logs naturais; não habilitar. Cooldown financeiro não bloqueia projeções em billing_claim_job. Não concluir que cron OK prova projeções OK.

### Cron/alerta
Último cron comprovado em release 47850255073/job/146748121417, 15:30 UTC: HTTP 200 e estágios OK. Causa histórica exata do 503 NÃO VERIFICADA sem log falho correlacionado. O observador existente scripts/fundacao/observe-production-billing-cron.mjs valida SHA publicado, observa cron natural */15, exige wallet/account/queue/scan/internal_http e falha se parcial, ausente ou erro. Reutilizar este gate. Configurar alerta Cloudflare/observabilidade sobre scheduled_job routine=billing com result=failed/partial ou internal_http status>=500; ausência de execução por duas janelas também alerta. Não criar cron financeiro paralelo. A configuração persistente do alerta ainda não foi executada; não prometer garantia. Não disparar drain manual.

### Roteiro do primeiro Pix (operador proprietário; ainda NÃO AUTORIZADO)
1. Definir explicitamente manter/desligar vendas; confirmar oferta, titular, loja e preço aprovados e janela curta. Grant atual não está disponível. Não reutilizar grant vencido/usado.
2. Conferir conta/carteira produtiva, webhook e cron natural no SHA publicado; conferir ausência de operação inicial concorrente e flags de controlled initial sale. Autorizar grant único por fluxo administrativo documentado, nunca acesso global por SQL improvisado.
3. Titular entra na própria conta de teste controlada, escolhe oferta aprovada, revisa valor e validade no checkout; emitir apenas uma cobrança Pix depois de autorização escrita, registrar ID internamente.
4. Proprietário paga pessoalmente se concordar. Conferir recebimento no Asaas, webhook autêntico, observação fenced, vínculo operação/contrato, cobertura, direitos e painel, inclusive atualização por cron; não simular confirmação nem reenviar pagamento.
5. Conferir dedup e ausência de nova cobrança, evidência sanitizada, revogação/expiração da concessão e condição de venda após teste. Falha: parar; não estornar/reprocessar sem ordem.

### Zona vermelha — pedido de aprovação (5 linhas)
1. Informe MANTER LIGADO ou DESLIGAR AGORA para production_sales_approved.
2. Forneça consulta/exportação sanitizada dos pagamentos no Asaas produtivo, sem credenciais/PII.
3. Aprove correção/replay individual somente após prova do contrato e do direito afetado.
4. Confirme titular/loja/oferta/valor e janela de uma contratação Pix real, antes de emitir.
5. Autorize separadamente eventual alteração de efeitos externos, restituição ou ação em cliente real.

Estado P1: PARCIAL; diagnóstico individual local concluído, remoto e alerta persistente bloqueados. Nenhuma operação, flag, migration ou deploy.

### Complemento — origem do HTTP 503
A auditoria E5 já integrada (docs/reconstrucao/eva/E5-financial-legacy-consumers.md) registra log anterior wallet=ok, durable_queue=failed/reported_failure, incremental_scan=ok, internal_http=503. O handler billing-reconcile-api.server.ts retorna 503 quando failures>0; portanto causa imediata foi falha agregada de processamento, não necessariamente rede/carteira. A recuperação observada para 200 não prova qual mudança eliminou a falha, nem resolução das quarentenas. Não foi localizado nesta sessão o log primário correlacionado nem o diff causal; manter alerta como pendência operacional.
