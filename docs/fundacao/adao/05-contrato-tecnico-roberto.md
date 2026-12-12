# AGENTE ADÃO × ROBERTO — Contrato de integração da Missão 02

**Status:** interfaces reais de TypeScript, NÃO implantadas. Responsáveis: Adão (política/contratos/quotas), Roberto (Asaas, segurança financeira, persistência financeira, reconciliação). Nenhuma rota Asaas foi alterada.

## Dados mínimos obrigatórios

| Campo | Contrato | Observações |
|---|---|---|
| Identidade | `TrustedCommercialContext.storeId`, `actorId`, `authorized` | Auth/ACL server-only antes de qualquer quote ou consumo |
| Provedor | `ProviderScope.environment`, `accountId` | Entidade financeira exclusiva da Katáluu no Asaas, não a conta MP do lojista |
| Oferta | `CommercialOffer.id`, `serviceCode`, `priceVersion` | Código estável comercial, preço versionado, flags de venda |
| Cotação | `CommercialQuote.id`, `offerId`, `actorId`, `storeId`, `provider`, `issuedOn`, `expiresOn` | Recuperada de persistência confiável, nunca do corpo da requisição |
| Financeiro | `CommercialIntent.operationId`, `idempotencyKey`, `externalReference`, `amountCents`, `currency` | Idempotência por (env, conta, loja, chave), conflitos por fingerprint |
| Contrato | `ContractSnapshot.id` → `subscriptions.id`, `cycle`, `contractedCents`, `priceVersion` | Um contrato por adicional recorrente; avulsos sem assinatura |
| Cobertura | `CoveragePeriod.contractId`, `chargeId`, `[startOn,endExclusive)` e `provider` | Fonte de pagamento verificada, não `MAX(due_on)`; observar reversões |
| Estado | `FinancialState` vs `ContractStatus` vs `administrativeSuspended` vs `delinquent` | Três eixos distintos; não inferir acesso ou receita de um estado isolado |
| Cancelamento | `cancellationRequestedAt`, `renewalDisabledAt`, `cancellationEffectiveOn` | Preservar cobertura já paga até fim do período salvo reversão/bloqueio de segurança |
| Auditoria | `VerifiedPaymentEvidence` | Efeito monetário de evento Asaas validado, com estado/refund/conta, separado do acesso |
| Conciliar | `AcceptedOperation.state` | `reserved`, `pending`, `reconciling`, `confirmed`, `failed`; retry sempre recuperável |
| Consumo | `CommercialUsagePort` | Reserva/commit/release no mesmo limite transacional, não em JS em memória |

## Interfaces exportadas

- `CommercialReadPort`: `loadQuoteById`, `loadOfferById`, `loadContracts`, `loadGrants`, `loadUsage`, `loadCoverage`.
- `CommercialWritePort`: `findAcceptedByIdempotency`, `reserveAcceptedOperation`. Um único commit transacional impede duplicidade concorrente. Não retornar operação existente com fingerprint diferente.
- `CommercialFinancePort`: `prepareIntent` (idempotente no Asaas e no banco), `getVerifiedEvidence`; não é API HTTP.
- `CommercialUsagePort`: `reserveAtomic`, `commitAtomic`, `releaseAtomic` com transação SQL/locks, inclusive grants auditados.
- Casos de uso: `acceptCommercialQuote()`, `readCommercialAccess()`, `reserveCommercialUsage()`.
- Regras puras: `makeQuote`, `validateQuote`, `acceptQuote`, `evaluateAccess`, `assessChange`, `fromInclusiveCoverage`, `confirmedCashCents`.

## Fronteiras transacionais

1. **Criar quote:** backend Auth+tenant; leitura do preço publicado; `makeQuote`; INSERT de snapshot/version/validade; responder ID. Não chamar Asaas.
2. **Aceitar quote:** verificar `operationId`; transação reserva quote+fingerprint+contrato único; commit; **depois** chamar Roberto para preparar Asaas. Falha externa deixa estado `reconciling` retomável; não abrir outra assinatura.
3. **Confirmar pagamento:** receber inbox Asaas com 200 **após persistência**; consumidor verifica remoto, ambiente, conta, customer, contrato, valor, data; dentro de transação atualiza `billing_charges` e períodos + efeitos de entitlement em outbox; reversão é evento compensatório.
4. **Consultar direito:** carregar contratos, períodos e medidores do mesmo tenant e `ProviderScope`. Não confundir cancelamento programado com cobertura já paga. `paid_until` só como compatibilidade após verificação SQL existente.
5. **Criar/consumir recurso:** `evaluateAccess` somente pré-checagem; `reserveAtomic` obtém lock SQL do contador/contrato e verifica quota com reservas existentes; `commitAtomic` ou `releaseAtomic` idempotentes.
6. **Cancelar:** solicitar e auditar; desativar renovação somente após confirmação remota conforme política; período pago permanece. Bloqueio de segurança depende de evento administrativo, nunca do status de cobrança.
7. **Avulso:** `CommercialIntent.kind='one_time'`; Roberto cria cobrança avulsa Asaas e credita o `ai_ledger` ou ledger futuro uma vez após confirmação, sem `subscriptions`.

## Integrações e compatibilidade

- **Não trocar** `api.billing.*`, `src/lib/asaas.server.ts`, tabelas financeiras ou `apply_billing_snapshot` neste lote.
- O `commercial-core` é a interface de domínio **proposta** para novos fluxos. `store_access_allowed`, `upgrade_entitlement_allowed` e `personalized_private.billing_state` permanecem autoridade operacional atual até homologação diferencial.
- `subscriptions_legacy_store_unique` precisa de resolução antes de contrato recorrente independente real. Observar também `subscriptions_one_base_plan`, `subscriptions_one_open_upgrade` e `subscriptions_cycle_check`.
- Quotas de trial/piloto/cortesia precisam de identificador de grant auditado; **não misturar** com faturas pagas nem MRR.
- **NÃO IMPLEMENTAR** reconhecimento contábil a partir da resposta do motor de acesso. `confirmedCashCents` é recebimento líquido indicativo, `contractedMrrCents` é valor contratado recorrente; nenhum representa receita reconhecida por competência.
- Change policy desta missão: upgrade/downgrade novos **agendados para ciclo seguinte**, sem pró-rata; o fluxo antigo de upgrade continua intacto até validação de compatibilidade.

## Não negociáveis para a revisão conjunta

- Igualdade rigorosa de `ProviderScope`, `storeId`, `actorId`, quote ID, operação, valor, `priceVersion` e fingerprint.
- Repetição após timeout retorna **a mesma** operação. Reusar idempotencyKey com outro corpo gera conflito.
- Cobertura semiaberta, evidência verificada, reversões auditáveis; reembolso parcial só revoga direito após decisão explícita.
- Livrar a compra de novos serviços das constraints de `kind` **somente** quando uma integração real for comercializada e homologada.
- Implementar testes de concorrência reais no PostgreSQL antes de alegar atomicidade; fixtures de JS não bastam.
