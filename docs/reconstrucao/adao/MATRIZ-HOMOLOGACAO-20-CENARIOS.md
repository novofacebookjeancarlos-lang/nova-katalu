# Matriz de homologação comercial — 20 cenários, sem falso GO

Fonte: missão de fechamento da coordenação. Estado **por cenário**, NÃO confundir uma
cotação sintética com pagamento Asaas verificado. As simulações só utilizam PostgreSQL 17
descartável e arquivos em `tests/reconstrucao-adao*.pg17.sql`.

| Nº | Cenário | Evidência existente | Status |
|---:|---|---|---|
| 1 | Plano base pago | `reconstrucao-adao-financial.pg17.sql`, writer original Roberto e 3 itens | Candidato PG17 |
| 2 | Pacote adicional de produtos, Pix proporcional e ativação | composição/linha no `reconstrucao-adao-changes`; writer proporcional Roberto não integrado | **BLOQUEADO** |
| 3 | Fotos por produto, Pix proporcional e ativação | limite independente provado na contratação inicial; writer proporcional não integrado | **BLOQUEADO** |
| 4 | Domínio posteriormente | quote Control e operação sem direitos antes do pagamento | Parcial; pagamento bloqueado |
| 5 | Múltiplos addons simultâneos | operações independentes pendentes com assinatura única | Parcial; liquidação bloqueada |
| 6 | Duas operações de mesmo valor | dois `financial_quotes` de 600 centavos vinculados a operações distintas | Candidato PG17 negativo |
| 7 | Pagamentos fora de ordem | seleção por `provider_payment_id UNIQUE`, sem oldest fallback | Prova financeira positiva pendente |
| 8 | Proporcional duplicado | retry de aceite devolve mesma operação | Cobrança real duplicada pendente |
| 9 | Proporcional pago após expiração | trigger rejeita `observed_at > op.valid_until` | Positivo tardio pendente Roberto |
| 10 | Renovação da mensalidade consolidada | `payment_binding_lines`, mesma assinatura, nenhuma recriação indiscriminada | Integração financeira pendente |
| 11 | Cancelamento de addon | `operation_changes` com `remove`, agenda na renovação | Renovação financeira pendente |
| 12 | Redução sem excluir produto/foto | quote de redução programado, capacidade anterior preservada | Aplicação final na renovação pendente |
| 13 | Estorno somente de addon | `item_paid_at` verifica cobertura por item e job | Estorno de Pix adicional pendente Roberto |
| 14 | Estorno integral da assinatura | `reconstrucao-adao-refund.pg17.sql` via original `billing_apply_fenced_payment` | Candidato PG17 |
| 15 | 30 dias de trial e contratação posterior | `reconstrucao-adao-trial.pg17.sql` — concessão consentida, auditada, segunda negada | Candidato PG17; pagamento futuro pendente |
| 16 | Cotação adulterada | hash comercial+financeiro de servidor e teste de hash divergente | Candidato PG17 |
| 17 | Concorrência | lock `personalized_private.lock_shop`, revisão e conflito por item; quotes disjuntas | Necessita teste PG17 multi-sessão |
| 18 | Isolamento entre lojas | `owner_verified`, FKs de loja/conta e RLS, regressão inicial | Aumentar fixture financeiro multiloja |
| 19 | Autoridade única de limites | `commercial_private.rights`, `merchant_plan_limits`, `current_limits` | Candidato PG17 |
| 20 | Sem caminhos antigos executáveis | `05-retire-legacy-commercial`, APIs antigas 410, testes Node | Candidato estrutural |

**Critério de aprovação:** cada cenário deve ser executado e aprovado **no SHA final
da integração Eva**, com os writers reais (simulados em PG17, nunca dinheiro real) do
Roberto e Felipe, incluindo concorrência de sessões, rollback e tenant/ambiente. “Candidato”
não é aprovação até o GitHub Actions do SHA presente estar `success`.

## Bloqueios explícitos
1. PR Roberto #146 ainda não escreve `operation_payment_bindings` nem aceita cobrança proporcional em `billing_private.apply_fenced_payment`; o writer M09 exige valor mensal total. Logo **não** existe prova integrada de Pix proporcional. Não adaptar este writer em Adão.
2. Migrações 01–05 continuam propostas; Eva #144 deve produzir a migração real posterior ao histórico aplicado e confirmar que PostgREST/ACL/RLS não reabrem autorizações antigas.
3. Felipe #147 precisa demonstrar cotas de produtos/fotos, reservas, estoque e over-capacity em sessões paralelas com estorno no mesmo shop lock.
4. Miguel precisa usar somente `commercial_quote_details` e `commercial_access_snapshot`; `projectedItems` não são direito ativo.

**Sem merge ou publicação até os 20 cenários comprovados.**
