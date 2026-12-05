# Financeiro único — contrato de integração (candidato, NO-GO)

Asaas SaaS only. Mercado Pago lojistas fora do escopo. Não recuperar histórico de teste; nenhuma exclusão automática executada. Base de trabalho: de948c1e544663159453e8d522ef903213d4d36c.

## Implementação parcial
- Um caminho HTTP de admissão de webhook; classificação durável de eventos não financeiros e colisões.
- Fila existente com fencing e escritor transacional original; sem fallback para liquidação direta. A proposta SQL revoga os RPCs públicos legados (liquidação, recarga, cancelamento, primitiva de admissão) inclusive antes da vinculação de conta. O schema é verificado em tempo de execução. Os writers privados continuam exclusivos da transação com lease.
- Novas assinaturas individuais de adicional bloqueadas no provedor. A contratação consolidada ainda não existe; não liberar este candidato.
- Política de proporcionalidade em dias de calendário São Paulo, intervalo semiaberto, arredondamento half-up, mínimo 500 centavos. Política provisória de cortesia: adicionais começam na renovação; não registrar pagamento fictício. Precisa de confirmação comercial.
- Adaptador de atualização Asaas reutilizado no upgrade de plano: PUT somente na assinatura, updatePendingPayments=false, reconsulta e detecção de divergência. Fatura futura divergente e vencimento em aberto interrompem atualização, sem mutação de fatura paga. Não constitui resolução automática da divergência.

## Integração obrigatória antes do merge
- Adão: manter identidade de cada item em subscriptions; apenas plano-base possui ID Asaas. Acrescentar linhas imutáveis por billing_charges (itens, valor unitário aceito, valor alocado, ciclo/operation). Validar soma exata; source_job_id + coverage_id para N itens de uma mesma evidência, nunca N lançamentos do valor total.
- Roberto: estender o único billing_apply_fenced_payment para Pix proporcional vinculado à operação, rateio de renovação e revogação por estorno/disputa. Reserva transacional por loja/versão da mensalidade; criar cobrança uma vez, consultar externalReference após timeout. Após pagamento, preservar direito adquirido mesmo se sincronização ficar pendente; reconciliar versão remota antes da renovação. Sem duplicação de ledger ou carteira.
- Miguel: DTO único de cotação (validUntil, operationId, monthlyCents, chargeCents, effectiveOn, renewalOn, consentimento), invoice com linhas, status de sincronização e pendências. Exibir valor e data exatos antes da aceitação; nenhum valor inventado pela UI.
- Felipe: direitos de Adão, sem lógica de cobrança.
- Eva: integrar schema candidato e autorizar migração apenas após CI integral, inventário e autorização específica. Não aplicar reset nem alterações em produção por este PR.

Cancelamentos consolidados, persistência de cotação proporcional, concorrência de adicionais, resolução de faturas futuras e backend completo do Control ainda bloqueiam merge. Não há confirmação de concordância dos demais agentes.
