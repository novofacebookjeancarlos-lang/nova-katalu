# Integração Adão ⇄ Roberto, Felipe, Miguel, Eva — corte proporcional

Este contrato substitui a regra antiga “somente próxima renovação” e complementa
`CONTRATO-ROBERTO-MIGUEL-EVA.md`. Todas as propostas `01–05` são **somente revisão** até Eva
consolidar uma nova migração. Há apenas uma assinatura Asaas `kind=plan` por loja.

## DTOs para Miguel

### Consulta pública, Meu Plano, Turbine
`GET /api/commercial?view=catalog` retorna `{offers:[{code,offerId,version,name,kind,mode,products,photosPerProduct,monthlyUnitCents,state,dependencies,maxQuantity}]}`. `monthlyUnitCents=null` significa **não contratável**; valores são centavos publicados pelo Control, nunca estimativa frontend.

`GET /api/commercial?view=state` exige usuário confirmado, retorna `{state:{allowed,reason,source,mode,subscriptionId,commercialRevision,monthlyTotalCents,renewalTargetCents,limits:{products,photos_per_product},productsUsed,overCapacity,services,activeItems,projectedItems,pendingOperations,activeUntilExclusive,nextDueOn}}`. `activeItems` são direitos financeiramente comprovados; `projectedItems` representam intenção futura **não autorizada**. Consumo, publicação e integrações nunca usam a projeção.

### Cotação e aceite
`POST /api/commercial` `{action:"quote",items:[{offerId,quantity}],activationPreference:"immediate"|"next_renewal"}` cria uma cotação comercial; todos os valores reais vêm da revisão imutável de `commercial_private.offers`. Resposta contém `quoteId,previousMonthlyCents,monthlyTotalCents,monthlyDeltaCents,changeKind,contractRevision,cycleStart,cycleEndExclusive,activationPreference,previousItems,items,expiresOn,financeQuoteRequired`. Para alteração com preço, `quoteHash=null` **até a cotação financeira Roberto**. O backend chama, na mesma solicitação de cotação, `public.billing_price_bundle(uuid,uuid,text,uuid,uuid)` **do Roberto** quando `financeQuoteRequired=true`; sem essa RPC, a resposta falha fechada e nenhum aceite financeiro é possível. O retorno da cotação continua separado de `quoteDetails`, que disponibiliza os termos e o hash somente após persistência da cotação financeira. Miguel deve exibir os termos com consentimento explícito, e não reter um hash anterior.

`POST /api/commercial` `{action:"quoteDetails",quoteId}` retorna estado `awaiting_roberto|ready` e, quando pronto, `financialQuoteId,quoteHash,currentMonthlyCents,nextMonthlyCents,proportionalCents,chargeCents,mode,minimumCents,cycleStart,cycleEndExclusive,activationOn,nextRenewalOn,financialValidUntil,consentRequired`. O consentimento deve mostrar **valor e datas reais** antes do aceite; a UI não calcula Pix proporcional, arredondamentos nem o piso de cobrança.

`POST /api/commercial` `{action:"accept",quoteId,operationId,expectedHash,confirmed:true}` valida hash comercial+financeiro e revisão sob locks. Resposta `202` contém `accepted:{operationId,subscriptionId,state,chargeCents,monthlyTotalCents,scheduledFor,reused,contractRevision}` e sinaliza **aguardando pagamento**, não sucesso. `operationId` UUID estável de idempotência do cliente, retries não geram contratos/cobranças duplicados.

`POST /api/commercial` `{action:"cancel",operationId,reason}` registra intenção de cancelamento; só Roberto confirma alteração financeira e Eva integra a política de efetivação. Requisições sem autenticação, titularidade ou preço publicado falham fechado.

`POST /api/commercial` `{action:"trial",operationId,confirmed:true}` é elegível **somente** para a operação de contratação inicial de um proprietário com e-mail confirmado, sem cobrança anterior, estorno ou trial/cortesia prévios. A resposta `{trial:{trialId,startsOn,endsExclusive,reused,paid:false}}` comprova uma concessão auditada de **30 dias** com retries idempotentes, não pagamento nem recorrência separada. Adicionais solicitados durante a cortesia ficam agendados para renovação, conforme contrato financeiro atual de Roberto. Revogar é irreversível para autoatendimento; o Control pode conceder cortesia distinta com auditoria.

### Control
`GET /api/control/commercial` retorna ofertas publicadas/privadas; `GET /api/control/commercial?store=uuid` inclui o mesmo snapshot comercial (control MFA). `POST` aceita as operações autenticadas `define`, `publish`, `availability`, `grant`, `revoke` e nunca recebe preço comercial de uma loja. Miguel só implementa a UI.

## Contrato econômico a Roberto — ainda depende do PR #146

* Roberto persiste `financial_quotes` + `financial_quote_lines` depois de calcular dias São Paulo, centavos arredondados half-up e mínimo operacional **500 centavos**. `next_renewal` quando o valor não alcança o piso, se o cliente consentir; também permite agrupar vários adicionais sem aumentar a cobrança unilateralmente.
* Roberto emite **uma** cobrança proporcional identificada por `operation_payment_bindings`: `{operation_id,quote_id,subscription_id,store_id,environment,account_id,provider_payment_id,charge_cents,coverage_from,coverage_until_exclusive,financial_quote_id}`, verificada antes do processamento. O vínculo deve estar imutável e único por cobrança, sem inferência por tempo/valor.
* Roberto adapta exclusivamente `billing_private.apply_fenced_payment` para reconhecer pagamento proporcional de `charge_cents`, vencimento e `coverage_until_exclusive` do vínculo, sem tratar como fatura mensal integral; **Adão não faz chamadas Asaas e não grava `billing_private.observations`**. Após confirmação financeira original, trigger comercial confere vinculação explícita e abre `item_coverage` para os itens da operação.
* Uma cobrança `billing_charges` pode cobrir **N itens**, com `financial_quote_lines` somando o valor integral; mesmo `source_job_id` pode referenciar N linhas de cobertura. `payment_binding_lines` referencia lotes existentes no ciclo renovado. Sem segundo ledger, sem assinatura por adicional.
* Estornos/disputas modificam a disposição financeira **da cobrança exata**. `item_paid_at(item,date)` revoga automaticamente apenas os direitos daquela fonte e preserva lotes comprovados por outros pagamentos. Sem observação verificada o item não é liberado; pagamento tardio ou ambíguo exige conciliação, nunca escolhe outra operação de mesmo valor.
* Roberto confirma plano de renovação na assinatura Asaas única e atualiza a mensalidade remota com prevenção de conflitos/cobranças futuras divergentes.

**Pendente em Roberto:** o writer M09 da main ainda espera mensalidade inteira. Não há afirmação de homologação de Pix proporcional com Asaas. **Pendente em Adão/Eva:** migrar as propostas SQL canônicas em ordem e testar via writer integrado, não em sessão financeira sintética.

## Felipe — autoridade transacional única

`commercial_private.rights(shop)` é a única função que decide `mode`, `allowed`, `products`, `photos_per_product`, `services`, `overCapacity` e `reason`. Os escritores `save_catalog_product_cost → save_catalog_product` mantêm `personalized_private.lock_shop` e contador de uso `public.personalized_usage_counters` sob lock. Nenhuma reserva duplicada. Expansão +100 **não** muda foto; expansão +5 **não** muda produtos. Se o uso exceder o teto após redução, permitir visualizar, editar para regularizar e remover dados; negar apenas operações que aumentem excesso, jamais apagar mídias/produtos automaticamente. Felipe integra a decisão em estoque, publicação, ERP, IA e checkout sem fallback para `paid_until`/plano antigo.

## Eva — consolidação, privacidade, validação

1. Aplicar 01–05 **como novas migrações** após M09 a PostgreSQL 17 descartável, sem modificar migrations históricas e sem dados comerciais legados da plataforma nova.
2. Permissões: `financial_quotes`, `operation_payment_bindings` e `billing_private.observations` só têm writer financeiro Roberto; tabelas privadas de itens não têm INSERT remoto do lojista.
3. Reproduzir pressão simultânea de duas alterações iguais, valores iguais em operações diferentes, reversão parcial, chegada fora de ordem e renovação consolidada.
4. Validar `store_access_allowed`, `merchant_paid_access`, `ai_private.merchant_access`, `current_limits` e produto canônico em **mesma transação**.
5. Eliminar estruturas legadas físicas **depois** de garantir consumidores descontinuados, mantendo provas financeiras de Roberto. Não criar compatibilidade para contas de teste.
6. Sem merge/deploy enquanto Roberto não entregar o escritor proporcional e os 20 cenários integrados; não aplicar no banco oficial.
