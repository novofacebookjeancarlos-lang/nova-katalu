# Contrato entre Adão e Roberto + migração proposta (SEM EXECUTAR)

## Interfaces exportadas

`src/features/commercial-core/index.ts` exporta `CommercialOffer`, `CommercialQuote`, `QuoteAcceptance`, `CommercialIntent`, `ContractSnapshot`, `CoveragePeriod`, `AccessGrant`, `AccessDecision`, `CommercialReadPort`, `CommercialFinancePort` e funções puras `validateOffer`, `makeQuote`, `acceptQuote`, `makeContractIntent`, `evaluateAccess`, `assessChange`, `validateTransition`.

**Responsabilidades Adão:** tipos, regras de preço, cotação, elegibilidade, transições propostas, limites e decisão de direitos. **Responsabilidades Roberto:** Asaas exclusivo de receitas Katáluu, idempotência transacional, vínculo de pagador, assinatura por adicional, webhook/inbox/outbox, reversões, confirmação remota, gravação de períodos de cobertura, fatura e reconciliação. Os métodos de port são contratos, não implementações: **não ligá-los ao banco real antes da revisão conjunta.**

### Fluxo proposto

1. Backend autentica usuário, valida titularidade da loja e carrega `CommercialOffer` de catálogo servidor; `validateOffer` verifica status, preço e limites.
2. Backend cria `CommercialQuote` imutável (`makeQuote`) com quantidade, versão, valor em centavos e validade, **persistindo-a com constraints de tenant e expiração**. O contrato de cotação não é certificado por `Object.freeze`; a autoridade vem da persistência e autorização do servidor.
3. Comprador confirma ID/preço/versão. Backend **recarrega** quote e oferta, chama `acceptQuote`, verifica plan/current contracts e cria `CommercialIntent` com chave de idempotência estável.
4. Roberto aplica reserva transacional única por `(environment, store_id, service_code, idempotency_key)`; encontra assinatura Asaas existente por referência antes de POST e registra efeitos em inbox/outbox.
5. Roberto reconcilia pagamento, valida `provider_payment_id`, ambiente, valor e período, persiste em transação `billing_charges` e período(s) `settled`; estorno gera `reversed`, jamais apaga histórico.
6. Avaliador `evaluateAccess` recebe snapshots server-only, contratos da loja, período confirmado, concessões auditadas e medidores de uso; responde status e limites. Backend **enforce** a decisão e guarda `store_access_allowed` durante adaptação. UI só exibe.
7. Para um serviço avulso (recarga IA): `CommercialIntent.kind='one_time'`, `separateSubscription=false`; pagamento confirmado credita ledger da carteira uma vez por ID de pagamento.

### Migrações propostas, não implementadas nesta missão

- **A.** `commercial_quotes` ou tabela em schema privado com ID/tenant/version, instantâneo monetário, validade, integridade, `created_at` e aceite; definir com Roberto se persistir quote junto a provider_operation para evitar duas fontes de verdade.
- **B.** `contract_coverage_periods`: `contract_id` FK `subscriptions`, `store_id`, `period_start`, `period_end`, `provider_payment_id`, ambiente, estado, UNIQUE de efeito financeiro e constraints por período; fase 1 backfill por faturas pagas verificadas. `paid_until` continua leitura compatível até conciliação histórica.
- **C.** Ofertas/preços: avaliar versionar `addon_catalog` e `personalized_contract_terms` antes de tabelas novas. Não reabrir contracts legados automaticamente; histórico de preço permanece imutável.
- **D.** `subscriptions.kind` e `addon_catalog.kind` são CHECKs fechados; migrar quando adicionar serviço futuro real, com aprovação comercial. Não liberar novos códigos apenas no TS.
- **E.** Não remover `personalized_private` nem RPCs antigas antes de comparar decisões reais por loja, período, ambiente e trials.
- **F.** Concessões e cortesias: adaptar `legacy_lifetime_grants`, `store_addon_pilots`, trials e `control_private.store_courtesies` com origem e auditoria, não criar pagamentos sintéticos.

### Testes de integração necessários com Roberto

- Cotação vencida/alterada e dupla tentativa concorrente; verificação de tenant, loja e referência externa.
- PIX/assinatura Asaas: POST timeout, webhook duplicado, evento fora de ordem, pagamento reverso, renovação sem cobertura contínua, fatura futura e chargeback.
- Dois contratos (`plan` e `domain`) com valores e vencimentos independentes sem compartilhar `provider_id`; novo adicional não altera o plano.
- Concessão gratuita não insere receita; addon pago não é liberado por existência isolada de fatura pending.
- Domínio vencido com 3 dias de carência: roteamento off via outbox, vitrine padrão intacta e volta após regularização.

**Bloqueio explícito:** nenhum `apply_migration`, SQL DDL, `supabase db push`, edição de `api.billing.*`, Cloudflare ou deploy fazem parte deste commit. Compilar/testar o domínio isolado não significa end-to-end homologado.
