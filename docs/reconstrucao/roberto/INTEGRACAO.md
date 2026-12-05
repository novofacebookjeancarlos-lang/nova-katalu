# Financeiro canônico — handoff Roberto

Base de948c1e544663159453e8d522ef903213d4d36c; fonte validada c10b55d5bc23be2bc232145163e95fdba5c64236; tree ae7a60fc31f03eacc790538f3021a29c6757c451. CI https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47523873993 (3/3). Adão SQL 01–05 fixado em 7ab45a5572efa6885380f1bdc9dd4c3f09683f53. Não é aceite de produção nem da árvore conjunta.

## Autoridades e instalação
Uma assinatura Asaas por loja; itens e cobertura pertencem ao comercial canônico de Adão. A fila única vincula pagamento a operação e aplica evidência fenced; sem inferir identidade por valor. Recorrência consolida valores no próximo vencimento, sem alterar indiscriminadamente parcelas pendentes. Recarga avulsa usa ai_wallets e ai_turns existentes, sem créditos gratuitos. Ordem PG17 comprovada: M09/follow-up → webhook-admission → Adão 01–05 → bundle-financial-terms → bundle-provider-intent → bundle-fenced-writer → bundle-recurrence → bundle-control → ai-finance. Blobs, grants, remoções e testes no handoff.json. Eva gera migrações novas; nenhum SQL oficial aplicado.

## Contratos HTTP e DTOs para Eva (consumir sem refazer UI)
- Comercial: POST /api/commercial action=quote, quoteDetails, accept conforme Adão. A cotação financeira sai de billing_price_bundle; nunca calcular centavos no cliente. A versão de Roberto expõe POST /api/billing/start action=quoteBundleFinance, payBundle, recoverBundle (slug, operationId, dados de pagador quando necessários). Merge semântico deve ligar as operações aceitas por Adão a estas ações e remover startContract antigo. Não aceitar preço do browser. Resultado de pagamento: operationId, state, pix; direito somente após evidência.
- Cotação financeira terms: financeQuoteId, quoteId, operationKind, proportionalCents, chargeCents, validUntil, activationOn, renewalOn, cycleStart, cycleEndExclusive, minimumCents, termsHash, alternative, requiresExplicitSchedule, lines (code, allocatedCents). Mínimo R$5; agrupar ou confirmar agendamento, não cobrar abaixo. Política de adicionais em cortesia ainda não decidida.
- GET /api/billing/account?canonical=1: store e finance de billing_merchant_snapshot, com rights, subscriptionId, verifiedMonthlyCents, nextDueOn, financialStatus, cancelAtPeriodEnd, revision, operations, recurrencePending e invoices; direitos e renewalTargetCents vêm do comercial. Transformar em leitura padrão na árvore conjunta e retirar projeção alternativa antiga. Control: billing_finance_overview_v3 (mesma identidade substituída), billing_canonical_invoices (paginação/loja), billing_control_payment_identity; sessão administrativa MFA obrigatória; ligar billingCanonicalInvoices à API única de Control. Estado de cancelamento base ainda sem execução canônica comprovada.

## Contrato financeiro de IA
Todos os RPCs abaixo são service_role; consumidores precisam manter autorização comercial, não inferir acesso por saldo. Nomes de argumentos exatos:
- finance_ai_reserve_operation(shop,actor,req,convo,channel,goal,content,input_budget,output_budget)
- finance_ai_settle_operation(shop,req,ok,answer,plan,object_key,model_name,model_usage)
- finance_ai_bulk_quote(shop,actor,operation,quantity)
- finance_ai_bulk_reserve(shop,actor,batch,operation,content,product_ids,expected_cap,expected_version)
- finance_ai_bulk_settle(shop,item_id,ok,answer,object_key,model_name,model_usage)

Consumo desconhecido após possível envio ao provedor exige model_usage.provider_attempted=true, reserva retida e revisão, sem liberar dinheiro por inferência. Recarga: ai_prepare_topup valida dono, plano pago e ambiente; aplicação apenas pelo escritor fenced. Lote usa a mesma carteira, reserva atômica, claim e baixa por item. Felipe: manter guardas e usar RPCs acima; reativar topup_start somente na integração comprovada. A oferta de consumo ai_usage precisa ser projetada por Adão em rights sem item recorrente; comunicado nos PRs 148 e 147. Nunca liberar IA via fallback.

## Evidência
Canonical PG17: base 1490, cesta Pix 700, domínio 800, pagamentos invertidos, mensalidade 2990, 4 linhas, estorno apenas de domínio; lease antigo negado. IA: recarga confirmada pela fila sintética, carteira paga, insuficiência, idempotência, custo, lote e release, uso desconhecido, DML negado. Node 392 testes; M09 PG17 regressão e HTTP com transportes simulados, 128/128 jobs, backlog 0. Nenhum Asaas real.

## Bloqueadores reais — NO-GO final
- base_cancellation: Cancelamento base: commercial_request_cancellation de Adão registra pedido, mas falta execução canônica da interrupção da recorrência no Asaas com preservação dos direitos até o fim do período e teste integrado. Rotina de cancelamento v3 de addon antigo não é substituto. Reduções/agendamento múltiplo ainda não aprovados; billing_recurrence_target rejeita mais de uma operação agendada.
- ai_consumption_access: rights.services hoje projeta addons, não a oferta kind=consumption ai_usage; consumidor commercial_operational_access de Felipe exige ai_usage. Publicar disponibilidade canônica de consumo sem item recorrente e sem gratuidade; testar acesso e cobrança no HTTP integrado. PR148 comentário 7438495466; PR147 comentário 7438496052. Não contornar autorização.
- semantic_merge: Conflito real em billing-start-api.server.ts, billing-account-read.server.ts e billing-account-api.server.ts: preservar actions canônicas de Roberto e DTO único, remover imports e handlers antigos startContract/precificação personalizada/upgrades. Adão já remove arquivos antigos na própria branch; Roberto isolado ainda conserva consumidores para regressão M09. Não resolver por ours/theirs. Retirar BILLING_DURABLE_EVENTS_ENABLED e BILLING_COMMERCIAL_GATEWAY_ENABLED da runtime final, mantendo falha fechada e chaves de segurança.
- control_and_http: Provar HTTP do checkout e Control sobre todos os candidatos canônicos, inclusive endpoint de faturas, replays, disputas, estorno integral por operador, falha isolada, valores idênticos e concorrência; regressão HTTP M09 não é prova desses caminhos canônicos. billingCanonicalInvoices disponível no servidor; ligar à API Control consolidada.
- trial_addons: Política comercial dos adicionais durante cortesia de 30 dias depende de decisão expressa. Não criar cobrança, gratuidade de IA ou direito implícito.
- cutover: Converter propostas em migrações novas e ordenadas, revisar ACL/consumidores, executar matriz integral com SHAs dos agentes, sem reset remoto nem cobrança real. Candidato ainda não autorizado para merge/main/produção.

O arquivo handoff.json identifica a fonte funcional efetivamente testada. O commit documental posterior não altera runtime. Não tocar main, produção, banco oficial ou plataforma antiga.
