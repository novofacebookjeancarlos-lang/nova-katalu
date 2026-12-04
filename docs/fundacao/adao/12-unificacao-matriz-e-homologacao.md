# ADÃO — Matriz final de unificação (somente candidato)

Base Adão: `9462c2b7e3f550588fc497ef53afb02b009727ba`. Integrações analisadas, sem modificar as branches: Roberto `66d8075e405dfdd4027d36c62502cfcac8db2be3`; Eva `7b8df8724d304b154d6fa7a8c54fde73feee964f`; Felipe `5c3e3fd8125ae78018ed11746052373513e958d3`. Revalidar os SHAs antes da unificação.

## Ordem obrigatória no PostgreSQL 17 descartável

1. Eva reconstrói migrações e valida paridade, RLS, ACLs, gravação/restituição e isolamento.
2. Roberto: `billing-durable.proposed.sql`, `billing-reconciliation.proposed.sql`, `billing-ai-adjustments.proposed.sql`, `billing-cancellation.proposed.sql` e `billing-control.proposed.sql`.
3. Adão: `07-commercial-core.pg17.candidate.sql`.
4. **Roberto**: `billing-commercial-integration.proposed.sql`, cuja trigger é a única escritora da projeção comercial de cobertura/observação.
5. Adão: `11-commercial-finalization.candidate.sql`; consultar `commercial_read_contracts`, `commercial_read_coverage`, `commercial_read_grants`, `commercial_read_usage` e evidência corrente.
6. Após auditoria estrutural e concorrência, aplicar `09-subscriptions-index-replacement.candidate.sql` **apenas no banco descartável**; testar três assinaturas de loja e unicidade por serviço.
7. Coordenação Felipe: usar `commercial_save_catalog_product_cost` apenas para criação nova com reserva, na mesma transação do cadastro. Edição de produto existente permanece permitida; estoque físico pertence a Felipe.
8. Eva executa suíte completa no SHA exato; coordenador aprova ou bloqueia. Nenhum merge/DDL no oficial.

## Matriz de dependências e rollback

| Arquivo/módulo | Roberto | Felipe | Eva | Teste | Antigo substituível | Rollback |
|---|---|---|---|---|---|---|
| `contracts.ts`, `offers.ts`, `use-cases.ts` | intent/identidade da conta | nenhum | autenticação | quote, chave duplicada, timeout | fluxos de contratação após paridade | parar novos aceites |
| `persistence.server.ts` | jobs, contrato, evidência | medidores | service_role/RLS | RPCs por loja/ambiente | consultas `.single()` por store após auditoria | read-only/shadow |
| `roberto-compat.server.ts` | financeiro **único** | nenhum | fila/circuit breaker | recuperar após POST incerto | nenhuma economia Asaas | manter inbox/reconciliador |
| `entitlements.ts`, `coverage.ts` | observação serializada | read-only de quotas | comparação silenciosa | revisão recente, reembolso, descontinuidade | RPCs de autorização só após paridade | manter `store_access_allowed` |
| `07` / `11` SQL | `billing_private.observations` e trigger única | salvar produto numa chamada | grants/DDL/fingerprint | PG17, concorrência, identidade | nenhum contrato/fatura paralelo | interromper habilitação |
| `09` SQL | múltiplos contratos com pagamento próprio | nenhum | índices estruturais e dependências | planos e addons históricos | índice legado global | NÃO recriar se cardinalidade mudou |
| `merchant-view.ts` | faturas e datas | futura interface | UI/UX/a11y | estado e leitura | nenhum frontend nesta rodada | manter telas atuais |

## Invariantes de integração

- **Autoridade econômica única:** `billing_private.observations` de Roberto + `billing_charges`; `commercial_private.financial_observations` é apenas a projeção com FK `source_job_id` e sequência `observation_sequence`. O Adão **não grava** fatos financeiros. A última observação em revisão não é ignorada: acesso depende de adjudicação atual.
- **Vínculo de conta histórico:** `contract_bindings` exige prova individual por job, cobrança, contrato, loja, conta e ambiente. Não presumir que contratos legados pertencem automaticamente à conta corrente.
- **Cobertura:** períodos `[inicio, fim)` vêm de cobrança **confirmada** e termos; verificar anchor, vencimento mês curto, estorno, disputa, lacunas e pagamento antecipado com Roberto. `paid_until` inclusivo só com verificação por contrato.
- **Consumo:** reserva serializa loja/medidor; criação só após entitlement atualizado, inserção e confirmação no mesmo `BEGIN/COMMIT`; sem consumo falso para aprovar testes. Nunca confundir `products` com `variants.stock`.
- **Cancelamento:** renovação desativada preserva período pago; suspensão administrativa legítima e reversão podem bloquear, conforme autoridade atual.
- **Paridade:** `compareLiveCommercialAuthority` não modifica a autorização antiga. Não comercializar novos serviços até aprovação.
- **UI/UX:** nenhuma tela modificada, sem screenshots conceituais; se houver futura interface, aplicar design system e validar desktop/mobile.
- **Recuperação:** parar novas vendas, não parar recepção e conciliação de cobranças; preservar coberturas e provas. Não apagar histórico para fazer rollback.

## Testes esperados

Acompanhar execução da branch Adão pelo workflow de Eva e job `pg17-commercial`: `npm ci`, `npm run check`, `npm test`, `npm run build`, PG17 com duas sessões independentes no mesmo quote, índice estruturado e múltiplos adicionais. A homologação de produto/consumo com Felipe e o gateway de contratação Asaas são fases conjuntas, **não declarar aprovadas sem execução**.
