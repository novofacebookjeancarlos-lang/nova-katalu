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

## Anexo — diagnóstico financeiro somente leitura (07/12/2026)

### Evidência de produção consultada
- `billing_private.jobs`: 3 `done`, 5 `quarantined/IDENTITY_MISMATCH`, 6 `quarantined/PAYMENT_RECONCILE`, 2 `queued` (domínio e Google Shopping, tentativas 0). Todas as linhas examinadas pertencem ao ambiente `production`.
- Quarentena de identidade: 4 dos 5 payment IDs têm `public.billing_charges` correspondente; **nenhum** dos 5 está em `commercial_private.operation_payment_bindings`. Há duas cobranças com status local de recebido/pago; isso **não permite afirmar pagamento real versus teste** sem leitura autorizada do Asaas.
- Quarentena de conciliação: 6 cobranças locais encontradas, todas sem binding canônico, com 12 tentativas. Não reaplicar nem mudar status com base apenas nesses dados.
- Jobs em quarentena não possuem uma linha em `billing_private.observations` que discrimine o campo divergente. O código `IDENTITY_MISMATCH` pode derivar de `BILLING_IDENTITY_MISMATCH`, `BILLING_UNLINKED_PAYMENT`, `BILLING_LATE_PROPORTIONAL_PAYMENT`, `AI_TOPUP_MISMATCH`, `BILLING_INVALID_SNAPSHOT` ou `BILLING_INVALID_REFUNDS`. **Campo específico não comprovado.**
- No último diagnóstico de cron conhecido, o log de execução registrou `billing_wallet=ok`, `durable_queue=failed (reported_failure)`, `incremental_scan=ok`, `internal_http=failed httpStatus=503`. O handler em `billing-reconcile-api.server.ts` retorna HTTP 503 quando `failures>0`; assim o 503 é **consequência da falha agregada**, não prova de rede/DNS ou do campo exato que divergiu.
- A verificação da carteira via GET `/wallets/` e correspondência de wallet registrada `ok` pelo cron não substitui homologação do processamento e conciliação das cobranças.

### Proposta segura de correção (sem execução até aprovação vermelha)
1. Diagnóstico observacional sanitizado, sem IDs, tokens ou payloads, com **subcategorias técnicas não sensíveis** em ambiente de homologação; não alterar classificador de quarentena em produção inadvertidamente.
2. Comparar em leitura isolada o snapshot **real e autenticado** do Asaas com binding, customer, subscription, externalReference, amount e ambiente dos jobs **sem registrar dados pessoais**. Proteger acesso por perfil autorizado.
3. Revisar motivo do job que falha e comportamento idempotente; preparar migração/schema somente se comprovadamente necessária, com PG17 restaurado e rollback.
4. Validar `drainBillingQueue` em homologação e confirmar wallet, scanner, fila, reconciliação e cron `200` usando provas reais autorizadas, preservando quarentena.
5. Solicitar aprovação explícita separada **antes** de reprocessar jobs, reclassificar/quebrar quarentena, alterar cobrança, flags, wallet, credenciais ou schema.

Nada foi liberado ou reprocessado nesta auditoria.

## Consumidores identificados para a futura troca de rota (leitura estática)

| Consumidor | Endpoint atual | Destino pretendido |
| --- | --- | --- |
| `src/features/custom-domain/domain-settings.tsx` | `/api/billing/account?domain=1` | `/api/integrations/domain` |
| `src/features/google-feed/feed-workspace.tsx` | `?google_feed=1&page=` | `/api/integrations/google-feed` |
| `src/features/erp-export/bling-workspace.tsx` | `?bling=1` | `/api/integrations/bling` |
| `src/features/erp-export/accountant-settings.tsx` | `?accountant=1` | `/api/integrations/accountant` |
| `src/features/erp-export/export-workspace.tsx` | `?erp_export=1` | `/api/integrations/erp-export` |
| `src/features/platform-subscription/billing-cron.server.ts` | `?google_feed_job=1`, `?bling_sync_job=1`, `?accountant_job=1` | Endpoints protegidos de job em `/api/integrations/*` com os mesmos headers/tokens |
| `src/features/erp-export/bling-provider.ts` | OAuth `https://app.kataluu.com.br/api/billing/account?bling_callback=1` | `/api/integrations/bling/callback` **e atualizar URL permitida no aplicativo OAuth Bling** |
| `src/features/erp-export/accountant.server.ts` | E-mail enviado contém link assinado `/api/billing/account?accountant_report=...&sig=...` | Nova rota de download; **verificar prazo de expiração dos links já enviados antes de remoção sem alias** |
| `src/features/commercial-ui/client.ts` | Dois acessos `/api/billing/account?canonical=1` | `/api/commercial?view=finance`, mantendo auth, ownership e snapshot canônico |
| `src/features/platform-subscription/billing-account-read.server.ts` | Ainda serve `plans`, `canonical`, `payment`, `invoice` e leitura de visão legada | Migrar consumidores para `/api/commercial`, revisar entitlement e status sem mudar preço nem cobrança |

**Bloqueadores de remoção sem alias:** callback OAuth externo do Bling e links de contador previamente emitidos têm URLs absolutas permanentes no código atual. Não apagar `api.billing.account` até comprovar troca da URL permitida no Bling, expiração ou substituição dos links enviados e teste de contrato nos clientes. A instrução de não manter alias é preservada; não mascarar quebra com redirect silencioso.

**Testes exigidos por recurso:** usuário sem autenticação (401), loja de outro dono (403), sem direito comercial (403), com direito ativo (200/resultado seguro), recurso desligado (negativa), job token incorreto (401), callback OAuth com state inválido (negativa), signed report com `sig` inválida (negativa). Nenhuma dessas provas foi executada na conta real nesta auditoria.
