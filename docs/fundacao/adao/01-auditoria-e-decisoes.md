# AGENTE ADÃO — Auditoria comercial (Missão 01)

Base: `main` SHA `b976c0f821c559b7ad1d2e4eb842b3004447890c`; Supabase `kzimrbknxnmczssirguu`. Inspeção de leitura; nenhum DDL, cobrança ou edição de produção. **Este código não substitui autorização SQL atual.**

## Mapeamento verificável

| Conceito | Código/DB atual | Decisão |
|---|---|---|
| Oferta base | `personalized-pricing/pricing.v1.ts`, `pricing.v2.ts`, `pricing.config.ts`; `pricing.server.ts`, `catalog-price.ts` | Reutilizar preços publicados/versionados; `commercial-core` valida versões e centavos. |
| Simulação | `calculate-plan.ts`, `quote.server.ts`, `selection.ts`, `unified-plan.server.ts` | Manter cálculo server-side; quote canônica exige repositório do servidor, ID, validade e aceite explícito. |
| Contratos | `subscriptions` com `kind`, `provider_environment`, `monthly_cents`, `paid_until`, `renewal_due_on`; `personalized_contract_terms` e `personalized_contract_state` | Reutilizar, sem tabela concorrente; manter preço imutável por versão e cobertura explícita proposta. |
| Upgrade plano | `change-policy.ts`, `paid-upgrade.server.ts`, `personalized_paid_upgrade_requests` | Manter reserva/reconciliação e agendamento; generalizar regras puras sem modificar Asaas nesta missão. |
| Add-ons | `addon_catalog`, `upgrade-policy.ts`, `upgrade-api.server.ts`, `upgrade-provider.server.ts` | `domain`, `bulk_ai`, `google_feed`, `erp_export` já estão no schema; cada um tem assinatura independente. |
| Limites/uso | `merchant_plan_limits`, `personalized_plan_usage`, `personalized_usage_counters`, `personalized_product_photo_usage`, `personalized_video_cycles`, `personalized_video_usage`, `ai_wallets`/`ai_ledger` | Port de leitura tenant-scoped, jamais uso informado pelo browser. |
| Acesso | `store_access_allowed`, `merchant_paid_access`, `upgrade_entitlement_allowed`, `personalized_trial_access`, `personalized_private.billing_state` | Adotar engine de decisão como alvo, com convivência/validação contra RPCs atuais. |
| Cortesia/trial | `personalized_trials`, `store_addon_pilots`, `legacy_lifetime_grants`, tabelas privadas Control | Fonte gratuita auditável e separada de receita. |
| Cobranças | `billing_charges`, `billing_events`, RPC `apply_billing_snapshot`, Asaas em `src/lib/asaas.server.ts` | Responsabilidade Roberto; esta entrega não escreve nessas tabelas. |

## Problemas observados

1. Duplicidade de decisões entre `access-status.ts` (`status active`+`paid_until`), `upgrade-policy.ts` (carência 3 dias e base), `store_access_allowed` (SQL), `merchant_paid_access` (SQL) e `upgrade_entitlement_allowed` (SQL). Uma API futura deve verificar os mesmos estados efetivos, **sem retirar permissões antigas prematuramente**.
2. `upgrade-api.server.ts`: venda condicionada a `mode === 'sandbox'`; catálogo possui `domain` 499 centavos, demais preços nulos, todas vendas públicas desligadas. **Não autorizar contratação** de preços nulos.
3. `upgrade_entitlement_allowed` usa existência de cobrança paga e `paid_until`/`grace_until`; máximo de datas pode mascarar lacunas. `CoveragePeriod` explícito exige janela validada; fallback legado somente após RPC verificada.
4. `subscriptions` restringe `kind` a `plan,domain,bulk_ai,google_feed,erp_export,video`, ciclo a `MONTHLY` e preço a >0; `addon_catalog` restringe quatro kinds. **Não gravar futuros serviços sem migração aprovada**.
5. `personalized_contract_terms` já versiona contrato e valida soma de componentes; não duplicar histórico de preço em tabela nova sem necessidade.
6. Trial e courtesy aparecem como acesso válido na lógica existente; não criar `billing_charges.paid` fictícios para tais acessos.
7. `paid-upgrade.server.ts` tem reserva, validação remota e `updatePendingPayments:false`. Não editar esse fluxo até contrato de integração com Roberto.
8. Contratações independentes estão modeladas pelos `kind` de `subscriptions`, mas o controle de duplicidade é responsabilidade **transacional do banco/Roberto**, não apenas verificação da coleção em memória.
9. `pricing.server.ts` aceita preço fixo de vitrine de variável de ambiente, enquanto planos personalizados usam tabela versionada; reconciliar catálogo comercial futuro sem mudar contratos legados.
10. Regra de domínio: vencimento e carência 3 dias existe em `upgrade-policy.ts`; desligamento da rota deve ser efeito posterior reconciliável, jamais exclusão da loja.

## Invariantes da implementação desta branch

- O código é **puro**, não importa banco, Asaas, navegador ou framework; não cria assinatura nem lança crédito.
- `CommercialQuote` nunca é obtida diretamente do request. Deve ser **lida de repositório servidor por `(storeId, quoteId)`**; o cliente envia só ID, preço esperado, versão e aceite. O aceite compara e pode recusar preço desatualizado.
- `ContractSnapshot` é leitura a partir de `subscriptions` e termos vigentes, com `providerEnvironment` conferido na camada de infraestrutura.
- Pagamento aprovado **somente** com `CoveragePeriod.state='settled'` vinculado a cobrança validada; períodos futuros não consertam lacunas passadas; `reversed` invalida mesmo `chargeId`.
- Fallback `paidUntil` só com `legacyPaidUntilVerified=true` vindo da RPC atual **e se não houver períodos explícitos**.
- Uma permissão não é receita: trial, courtesy, piloto e lifetime nunca contam como faturamento.
- `makeContractIntent` previne duplicação na fotografia recebida, mas precisa de UNIQUE + transação idempotente na integração; pagamento pendente nunca libera direito.

## Decisões abertas para o coordenador

1. Política de validade da cotação após publicação de uma tabela nova: padrão `requireCurrentVersion=true` (recusa preço antigo); exceções requerem autorização comercial explícita.
2. Canais pagos anualmente/PIX Automático/cartão: o banco atual só aceita `MONTHLY`; não habilitar no motor financeiro sem versionamento e migração.
3. Regras de downgrade prorata, reajuste e tributos: **não inferir**; por ora downgrade apenas próximo ciclo, aumento após confirmação financeira.
4. Limites acumulados de serviços múltiplos, concessões simultâneas e planos família: em conflito emitir erro de conciliação, sem somar silenciosamente.
5. Fonte oficial de cobertura histórica para contratos legados; modelo de `contract_coverage_periods` fica **apenas em proposta** até Roberto validar transição.
6. Identidade do lojista ao aceitar: repositório deve verificar tenant/owner/roles; não confiar em `storeId` vindo do browser.
7. Nome/código de futuros serviços e suas flags: propor códigos estáveis (`marketplace.tiktok_shop`, `messaging.whatsapp_business` etc.) **sem mudar constraints atuais**.
