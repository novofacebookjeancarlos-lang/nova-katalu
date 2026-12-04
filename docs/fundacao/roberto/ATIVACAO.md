# Fundação financeira Roberto — proposta de ativação

**Não executar em produção.** Base b976c0f821c559b7ad1d2e4eb842b3004447890c; não colocar SQL em supabase/migrations sem Eva.

## Fronteiras e ativação
- Asaas exclusivamente receita Katáluu. Preservar apply_billing_snapshot e ai_observe_topup como autoridades econômicas. A fila guarda envelopes mínimos, não cria faturas nem faz POST.
- Legado: HTTP 200 só depois do processamento verificado. Durável: HTTP 200 só depois de billing_enqueue_asaas confirmar; se a tabela/RPC faltar, 503, nunca fallback silencioso.
- Após revisão do inventário e prova em banco descartável, instalar billing-durable.proposed.sql em migração oficial aprovada. As triggers geram outbox junto da alteração de cobrança/contrato. Verificar grants, permissões, compatibilidade com todas as RPCs e rollback.
- BILLING_DURABLE_EVENTS_ENABLED permanece desativado por padrão. Coordenador deve validar marcador de schema e capacidade de processamento antes de ativar. Não se alterou flag, cron, CI/CD, Worker ou banco.
- Consumidor usa o cron financeiro existente; hoje 15 minutos e até cinco jobs de cada tipo por chamada. Para UX imediata de pagamento, exigir executor mais frequente ou mecanismo seguro de processamento oportunista validado com o coordenador. Não ativar enquanto latência/backlog excederem SLO acordado.
- Jobs payment, domain e google_feed têm leases independentes, até 12 tentativas, backoff exponencial 15 s–1 h, quarantine e códigos fechados sem PII. Lease protege conclusão, não garante exactly-once externo: RPCs financeiras idempotentes, consumidor projeta estado atual. Não habilitar antes de validar corridas de lease vencido, versões monotônicas de rota de domínio e CAS do feed com os respectivos responsáveis. Cron periódico continua reparando projeções.
- ACK 200 de evento não financeiro é descarte deliberado do escopo atual. Eventos PAYMENT_ armazenados só com ID/tipo/referência. Releitura remota determina efeito; não armazenar payload com dados pessoais.
- Observar tamanho/idade da fila por ambiente/tipo, quarentena, eventos sem vínculo, falhas de lease, divergências de valor e atraso do cron. Alertar Control; procedimento de replay auditado ainda precisa aprovação (nunca reemitir cobrança). Não purgar jobs done antes da política de retenção de idempotência.
- Sem fila Cloudflare, sem segunda autoridade, sem ativação de venda de adicionais. Cancelamento permanece sandbox: request_upgrade_cancellation e confirm_upgrade_cancellation fixam sandbox no SQL real. Não habilitar DELETE remoto em produção antes de revisão e homologação de ambas as RPCs, pagamentos em aberto/estorno e período pago.

## Pontos de decisão bloqueantes
- Esquema atual não distingue refund parcial, estorno em andamento e disputa favorável; não inventar saldo ou nova cobertura. Chargebacks conservadoramente reversed, disputa favorável exige RPC revisada e snapshot com versão do provedor; estados desconhecidos ficam em revisão. Recebimento em dinheiro mantém política legada (documentar se deve excluir).
- SQL existente observa timestamps locais antes do GET e não permite reversed -> paid. Confirmar estratégia de reconciliação de versões do Asaas, cobertura descontínua, meses curtos, juros/descontos, moeda BRL implícita e futura recorrência anual/Pix Automático.
- Conciliação de assinaturas ainda varre histórico com teto operacional; não considerar a ausência em uma página como prova de cancelamento. Contratos cancelados ainda exigem rotina de reconciliação de cobranças conhecidas após fim da recorrência; não reativar contrato ao receber pagamento. Projetar cursor persistido e fila incremental com Eva.
- Reconciliação AI faz somente GET por provider_id ou referência, lote 10 por execução, também revisa recebidas para reversões; reserva incerta nunca é liberada automaticamente. Estados REVIEW continuam bloqueados para revisão.
- Não criar cobrança real nem mover ambientes. Validar o schema efetivo com Eva e todos os testes PGlite, TypeScript, build e recuperação concorrente antes de merge.

## Referências oficiais consultadas 04/12/2026
- https://docs.asaas.com/docs/faq-de-webhooks
- https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook
- https://docs.asaas.com/docs/como-implementar-idempotencia-em-webhooks
- https://docs.asaas.com/docs/webhook-para-cobrancas
- https://docs.asaas.com/reference/recuperar-uma-unica-cobranca
- https://docs.asaas.com/reference/listar-cobrancas
- https://docs.asaas.com/docs/faq-assinaturas
