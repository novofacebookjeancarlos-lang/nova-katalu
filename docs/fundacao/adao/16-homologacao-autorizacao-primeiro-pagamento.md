# Adão — correção final do primeiro pagamento (somente candidato)

Base inicial: `45bd4fe7ec86bddd8936aa559adcccd440ed45f8`, branch exclusiva `fundacao/adao-commercial-core`. 
**Não modificar a migração histórica** `20261203164000_personalized_trial_lifecycle.sql`. Patch candidato: `15-commercial-paid-access-first-cycle.candidate.sql`.
Nenhuma proposta aqui foi aplicada no Supabase oficial nem na plataforma antiga. Sem deploy, pagamentos ou ativação.

## Falha e autoridade

`personalized_private.billing_state` tinha `coalesce(paid_until+1,first_due_on)`. A primeira mensalidade podia ficar em `grace_public`, `grace_panel` e `support_locked` sem sequer existir `billing_charges.status='paid'`. O histórico não é reescrito. O patch passa a exigir cobrança liquidada, ligada a `entitlement_id` da mesma loja, com período conferido por vencimento para `current` e primeiro dia de carência `paid_until+1` **após uma liquidação anterior**, nunca a partir de `first_due_on`.

A origem econômica permanece Roberto (`billing_private.observations`, `billing_private.project_commercial_observation`). Uma linha sintética `billing_charges.paid` no **fixture descartável** apenas testa o predicado; não certifica Asaas. Estorno de fatura `reversed` revoga o acesso mesmo que `paid_until` esteja obsoleto. Sem uma linha paga, nenhum direito mensal ou reserva é autorizado.

## Direitos e consumidores

| Origem | Condição mínima | Acesso e limite |
| --- | --- | --- |
| Primeiro pagamento | Cobrança `paid` do mesmo contrato/loja, provedor ligado, ambiente correto e período vigente | `current`, limites de termos **ativos** |
| Renovação em atraso | Último período pago coincide exatamente com `paid_until` | Dias 1–3 `grace_public`; 4–7 `grace_panel`; depois `support_locked`, sem cancelamento na renovação |
| Trial legítimo | Trial não revogado, dentro do prazo, `billing_ready_at`, `provider_id`, cliente Asaas vinculado e titular da loja | `trial`, limites da revisão da trial (sem fingir pagamento) |
| Cortesia explícita | `control_private.courtesy_active` (termos ativos, dono, prazo, revogação e bloqueios) | `courtesy`, limites do grant |
| Vitalício explícito | `legacy_lifetime_grants` não revogado, prova administrativa, modo de venda compatível, loja/dono válidos | `lifetime`, limites específicos |
| Sem pagamento e sem concessão | Nunca usar `first_due_on`, `provider_id` ou `paid_until` isoladamente | `preparing` ou `unavailable`; criar produto, IA, painel e vitrine **negados** |

`store_access_allowed` é a superfície pública: não permite `grace_panel`.
`merchant_paid_access`, `ai_private.merchant_access` e os fluxos de quotas compartilham `personalized_private.panel_entitled` ou `billing_state`, sem listas divergentes.
`personalized_private.current_limits` exige termo de origem comprovada; jamais usa termo `pending` em contrato pago. `merchant_plan_limits` bloqueia lojas inadimplentes.
`personalized_private.mark_support_lock` e `expire_personalized_plans` não criam lock por vencimento inaugural sem ciclo pago.
`commercial_private.reserve_product_creation` valida direito sob lock da loja e do medidor e revalida em reenvio; `commit_product_usage` permanece privado. A única operação de produto continua sendo a de Felipe: `save_catalog_product_cost → save_catalog_product`.

## Evidências / gates obrigatórios

- `scripts/fundacao/adao-pg17-isolated.sh`: reconstrução das migrações canônicas + Adão 07/11 + Roberto 68d3 + Adão 15, banco PG17 temporário sem rede externa; valida FK financeira, writer único, aceite concorrente, índice e direitos negados.
- `tests/commercial-pg17-first-payment-rights.sql`: primeiro boleto pendente, `paid_until` falso, isolamento loja/ambiente, trial não preparado e trial confirmado, cortesia, vitalício, revogação, replay de reserva, cobrança sintética liquidada/revertida, carência de renovação, cancelamento e bloqueio aos 7 dias.
- `tests/commercial-paid-access-first-cycle.test.mjs`: travas de regressão de proveniência, autorização, titulares, termos, reenvio e ingressos.
- `npm ci`, `npm run check`, `npm test`, `npm run build` e análise do CI reutilizável Eva para o SHA exato. Falhas de dependência ou Semgrep compartilhadas **não podem ser escondidas**.

## Auditoria estrutural de domínio

- `evaluateAccess` (53 linhas e CC estimada 48 no inventário antigo Eva) foi decomposta em quatro decisões semanticamente separadas: `requestedAccess`, `selectedAuthority`, `unavailableDecision` e `decideQuantity`. Os testes de contrato, observações financeiras, trials, limites e isolamento continuam sendo o gate de paridade.
- O wrapper de produto redundante `commercial_save_catalog_product_atomic` e o adaptador `CommercialAtomicProductAdapter` já estavam removidos no candidato base. Não foi criado terceiro caminho nem segundo escritor econômico.
- `tests/commercial-core.test.mjs` ultrapassa 300 linhas por reunir cenários independentes que exercitam uma fixture comum; revisado, **não removido nem comprimido por métrica** para preservar cobertura. Os demais módulos do núcleo `src/features/commercial-core` não ultrapassam 300 linhas no candidato anterior.
- Manter a substituição dos leitores legados por direitos `coverage/grants` em **shadow** até prova integrada de paridade, proveniência financeira e estoque com Felipe. Não executar cutover nem excluir funções históricas neste candidato.

## Aceite para a Eva

Coordenar as quatro branches em CI descartável (Roberto é escritor financeiro, Felipe é escritor de produtos/estoque, Eva valida). Instalar Adão 15 depois de 07/11 e gateway Roberto, antes dos testes de consumo de Felipe. Provar cobrança simulada com observação cercada, direitos revogados, primeira mensalidade sem pagamento, plano cancelado, concorrência na última vaga e ingresso de IA. Sem essa prova **não declarar** produção homologada.
