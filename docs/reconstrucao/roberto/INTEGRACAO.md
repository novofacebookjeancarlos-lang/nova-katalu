# Financeiro canônico — entrega individual Roberto

Base de948c1e544663159453e8d522ef903213d4d36c. SHA funcional adb836ce3db5eaa9336948ec9557fbc639dc15aa; tree d348cbd5d670c33bf6bf9f7117a20c79d78d866c. CI https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47527121949 — 3/3 jobs, 394/394 testes Node. Adão SQL 01–05 fixado em 7ab45a5572efa6885380f1bdc9dd4c3f09683f53. GO para integração/revisão Eva; NO-GO para produção. A árvore conjunta ainda exige aceite.

## Autoridade e instalação

Uma assinatura Asaas por loja. Direitos/itens continuam em Adão; escritor financeiro fenced e fila existentes. Não criar autoridade paralela. Ordem exata: M09/follow-up → webhook-admission → Adão 01–05 → bundle-financial-terms → bundle-provider-intent → bundle-group-activation → bundle-fenced-writer → bundle-recurrence → bundle-control → ai-finance. Blobs e ACL em handoff.json. Eva deve reconciliar migrações candidatas já materializadas com as novas versões ANTES de qualquer aplicação, não aplicar ambas. Nenhum SQL oficial executado.

Cancelamento: commercial_request_cancellation grava operação autenticada, cutoff de cobertura paga e fila de recorrência; billing_recurrence_target devolve action=cancel; sincronização verifica assinatura/cliente/referência e lista faturas, DELETE e releitura exata inclusive deleted, recupera timeout sem novo DELETE quando confirmado. billing_complete_plan_cancellation exige lease. Não apaga loja, produtos, itens ou histórico; direitos expiram no cutoff. Recebimento tardio non_entitling conserva registro para conciliação/estorno, sem renovar. Dívida anterior aberta ou identidade ambígua exige revisão: não apagar dívida anterior automaticamente. Escopo demonstrado: assinatura com cobertura paga verificada.

Renovação: scheduled_operations + renewal_lines agregam operações independentes, identificadas por renewal_binding_operations, e substituem as mesmas funções de ativação e rights de Adão. Revisão concorrente obsoleta é rejeitada; nova cotação pode aceitar segunda redução disjunta. Nenhum outro escritor, assinatura ou trigger de autoridade. Não consolidar alterações conflitantes ou dependência de Pix ainda não confirmado.

## HTTP e DTOs — merge semântico exclusivo Eva

- POST /api/commercial: action=quote, quoteDetails, accept conforme Adão; action=cancel deve exigir confirmação explícita e chamar commercial_request_cancellation. Nunca usar preço de browser.
- POST /api/billing/start: {slug, action:"quoteBundleFinance", quoteId} → {terms,quote? ,requiresExplicitSchedule?}; {slug,action:"payBundle"|"recoverBundle",operationId,billingName?,cpfCnpj?} → {operationId,state,pix}; {slug,action:"cancelPlan",operationId,reason,confirmed:true} → 202 {request:{operationId,subscriptionId,state,effectiveOn,requiresProviderConfirmation}}. Sessão, dono, schema e ambiente verificados. Cancelamento solicitado não significa confirmado no provedor.
- Terms: financeQuoteId, quoteId, operationKind, proportionalCents, chargeCents, validUntil, activationOn, renewalOn, cycleStart, cycleEndExclusive, minimumCents, termsHash, alternative, requiresExplicitSchedule, lines (code, allocatedCents). Mínimo R$5, combinar ou confirmar agendamento. Preços atuais somente por contrato/quote.
- GET /api/billing/account?canonical=1 (transformar em leitura padrão): store e finance de billing_merchant_snapshot; rights, subscriptionId, verifiedMonthlyCents, currentMonthlyCents (cesta paga vigente), futureMonthlyCents (renovação elegível; null se revisão), projectedMonthlyCents (intenção; não é pagamento), nextDueOn, financialStatus, cancelAtPeriodEnd, cancellation {operationId,effectiveOn,providerVerified}, syncReview, revision, operations (operationId, state, kind, amountCents, proportionalCents, monthlyTargetCents, renewalOn, validUntil, items), recurrencePending, invoices (linhas por item, non_entitling). Sem cálculo financeiro no cliente.
- POST /api/control/accounts: {op:"financial_overview"} → {finance}; {op:"canonical_invoices",store:uuid|null,limit?,offset?} → {invoices}; {op:"payment",payment}; {op:"refund",payment,expectedAmountCents,confirmation,reason}; {op:"refund_status",payment}; conciliação existente por identidade de job. MFA/sessão viva obrigatória; gross_excluded_renewal_received separado de recorrência. Estorno integral somente com evidência fenced. Resposta submitted/202 não é conclusão.
- POST /api/billing/webhook: token do provedor, identidade conta e pagamento; status/valor da entrega não são autoridade, GET verificado pela fila. POST /api/billing/reconcile: token job, fila única, efeitos sob gates existentes.
- Conflitos billing-start-api.server.ts, billing-account-read.server.ts, billing-account-api.server.ts: preservar as ações acima e guardas, retirar import/dispatch startContract, projeção personalizada/upgrade legado e fallback no merge final (ações antigas → 410). Preservar dispatch não financeiro de integrações. Não resolver por ours/theirs. Roberto não altera branch Eva. Fallback histórico do branch isolado existe apenas para a suíte M09; não integrar esse caminho.

## IA — autorização sem assinatura

As cinco RPCs finance_ai_* já aprovadas permanecem intactas:
- finance_ai_reserve_operation(shop,actor,req,convo,channel,goal,content,input_budget,output_budget)
- finance_ai_settle_operation(shop,req,ok,answer,plan,object_key,model_name,model_usage)
- finance_ai_bulk_quote(shop,actor,operation,quantity)
- finance_ai_bulk_reserve(shop,actor,batch,operation,content,product_ids,expected_cap,expected_version)
- finance_ai_bulk_settle(shop,item_id,ok,answer,object_key,model_name,model_usage)

Rights projeta ai_usage somente para base paga elegível, definição service.ai.usage kind=consumption status=available (modo/loja/dependências), ai_config enabled/paid_enabled/metered_enabled e piloto elegível. Nenhum item recorrente e nenhum saldo criado por essa projeção. Helper ai_private.merchant_access e ai_prepare_topup exigem a mesma autorização. Felipe: atualizar fixture conjunta da disponibilidade da oferta; saldo pago e reserva integral ainda obrigatórios. Uso desconhecido após envio retém reserva para revisão; não liberar por inferência. Cortesia não concede consumo ou créditos; política de adicionais durante cortesia permanece decisão do proprietário.

## Evidência

https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47527121949/job/145696045621: contratação 1490, Pix agrupado 700, domínio 800, renovação 2990, estorno individual; duas reduções independentes 2990 → 1890; cancelamento, cutoff, preservação de loja, recebimento tardio sem renovação; duas conexões com rejeição de revisão stale e lease único; IA paga/insuficiência/ACL/lote. HTTP real dos handlers com Auth/REST/Asaas simulados: checkout, recuperação, cancelamento, perda de resposta DELETE, faturas, Control MFA e estorno integral após webhook. https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47527121949/job/145696045566: M09, 128/128 jobs sintéticos, backlog 0, regressões, recuperação e ACL. https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47527121949/job/145696045355: 394/394, build. Nenhuma cobrança real ou prova de capacidade de produção.

## Pendências exclusivamente conjuntas

Eva: merge semântico, migrações/ACL, fixture IA com Felipe e matriz integrada final; revisão da configuração e homologação real sob autorização própria. Coordenador: decidir adicionais em 30 dias de cortesia sem comprometer plano-base gratuito. Nenhuma ação em main, produção, Supabase oficial ou plataforma antiga. O handoff contém SHA funcional testado; eventual commit documental posterior não altera runtime.
