# Contrato compartilhado — Núcleo comercial único Katáluu (Adão ⇄ Roberto ⇄ Miguel ⇄ Eva)

Status: **contrato para integração**, não ativação. Base: main `de948c1e544663159453e8d522ef903213d4d36c`.
O site legado `katalu.com.br` não pertence a este projeto; nenhuma cobrança ou assinatura antiga da **nova** Katáluu precisa ser recuperada.
**Invariante:** uma única assinatura Asaas por loja, **nunca** uma assinatura por adicional. A ausência de preço configurado **bloqueia** a contratação de determinado item.

## Identificadores, dinheiro e responsabilidade
- `store_id` UUID e `actor_id` UUID autenticados; ambiente `sandbox|production` e conta Asaas verificada pelo servidor.
- `subscription_id` UUID = registro `public.subscriptions` com `kind='plan'` (uma por loja). `provider_subscription_id` é criado/vinculado **apenas por Roberto**, uma vez por loja; nunca há provider ID de adicional.
- `offer_code` texto estável; `offer_version` inteiro imutável; `offer_id` UUID da revisão publicada; `item_id` UUID de uma posição contratual persistente. Itens com quantidades distintas são linhas separadas da MESMA assinatura.
- Valores em **BRL centavos inteiros**; `monthly_total_cents = Σ(quantity × monthly_unit_cents)` de todos os itens recorrentes aceitos, inclusive o plano base. Serviços por consumo têm carteira/medição própria, não uma assinatura Asaas separada.
- `quote_id` UUID, `operation_id` UUID idempotente por loja; `quote_hash` vincula escopo, revisão, preço aceito, diferenças de itens, períodos e `finance_quote_id` de Roberto. A cotação financeira é gerada no **servidor financeiro** e é imutável; o cliente **não** fornece centavos negociáveis ao servidor.
- Oferta privada requer `eligible_store_id`; elegibilidade e dependências verificadas **dentro da transação**, não somente na tela.

## Ofertas publicáveis e configuração Control
| Código | Categoria | Modalidade | Limite base ou delta | Valor inicial | Situação inicial |
|---|---|---|---|---|---|
| `plan.catalog.base` | base | catalog | 100 produtos, 5 fotos por produto | **1490**/mês | publicável |
| `plan.storefront.base` | base | storefront | 100 produtos, 5 fotos por produto | **1990**/mês | publicável |
| `expansion.products.plus100` | expansion | qualquer | +100 produtos | **não definido** | bloqueado até Control |
| `expansion.photos.plus5` | expansion | qualquer | +5 fotos por produto | **não definido** | bloqueado até Control |
| `addon.custom_domain`, `addon.google_shopping`, `addon.bling`, `addon.tiktok_shop` | recurring | conforme dependências | direito booleano | **não definido** | bloqueados até Control |
| `service.ai.usage` | consumption | qualquer | unidades de consumo | **não definido** | bloqueado até Control |

Níveis adicionais e serviços futuros são **dados**, versões novas cadastradas no Control; não números em TypeScript ou CSS.
Miguel consome `commercial_catalog`, `commercial_access_snapshot`, `commercial_quote_bundle`, `commercial_quote_details` e `commercial_accept_bundle` e não calcula preço, proporcional, limites nem disponibilidade. Control publica/revoga **versões** e gerencia status/eligibilidade, nunca edita preço histórico aceito.

## Estados, cotação e mudança
1. **Cotação:** Adão recebe `store_id,actor_id,offer_id[]/quantities`, valida elegibilidade, exclusividade de exatamente um plano base, dependências e preço da versão publicada; grava `quote` e `quote_items` imutáveis, `monthly_total_cents`, `expires_at`, `quote_hash`.
2. **Aceite:** `quote_id, operation_id, confirmed:true, expected_hash`. Tranca loja + assinatura, compara revisão/expiração/escopo e persiste `operation` idempotente por quote/operação. Rejeita bytes ou itens divergentes; retorna o mesmo resultado em retry, não cria cobrança duplicada.
3. **Cotação financeira e pedido a Roberto:** Adão entrega `{quote_id,subscription_id,store_id,provider_environment,provider_account_id,commercial_revision,previous_monthly_total_cents,next_monthly_total_cents,affected_items[],change_kind,cycle_start,cycle_end_exclusive,expires_at}`. Roberto devolve `{finance_quote_id,quote_id,operation_kind,proportional_cents,charge_cents,valid_until,activation_on,renewal_on,cycle_start,cycle_end_exclusive,minimum_cents,alternative}` verificáveis e congelados; o usuário aceita hash abrangendo ambos os termos. O servidor financeiro emite/vincula cobrança a `operation_id` de forma inequívoca. O browser não chama Asaas.
4. **Confirmação financeira:** exclusivamente `billing_private.observations(job_id)` (job + sequência + loja/conta/ambiente/provedor/contrato/valor/charge). Roberto verifica a evidência e a vincula via único gateway SQL transacional. Adão **não** escreve `billing_charges`, `billing_events`, comprovantes nem chama Asaas.
5. **Ativação atômica por evidência:** Roberto é o único escritor de `billing_private.observations`, `commercial_private.coverage` e `commercial_private.financial_observations`. A projeção comercial exige vínculo explícito de pagamento contendo `operation_id,quote_id,subscription_id,store_id,charge_id,environment,account_id,amount_cents,[starts_on,end_exclusive)` e `job_id` confirmado, sob lock transacional. `item_coverage` vincula **N itens a uma cobertura e a uma fonte financeira** com rateio exato, sem registrar N vezes o pagamento. Uma cobrança proporcional ativa **somente a diferença** cotada e paga; o restante da cesta mantém sua origem e prazo. Dois pagamentos com o mesmo valor não podem ser confundidos. Ausência/ambiguidade de vínculo não autoriza nada.
6. **Proporcional e ativação imediata:** após o pagamento e a evidência vinculada à **operação exata**, um adicional/expansão/upgrade pode ser ativado dentro do ciclo, somente pelo período ainda coberto. O cálculo de proporcionalidade, o arredondamento, o mínimo **500 centavos**, o período semiaberto e o vencimento são **autoridade financeira de Roberto** (vide `docs/reconstrucao/roberto/INTEGRACAO.md` no PR #146). Adão define itens e mensalidade futura; Roberto precifica a cobrança de entrada. O adicional compõe a **mesma assinatura mensal** na próxima renovação. Nenhum pagamento proporcional pode ativar toda a nova mensalidade, nem reescrever itens anteriores. O mínimo não gera cobrança artificial: o cliente confirma a cesta combinada ou agenda para a renovação. Cortesia/trial não gera evidência fictícia nem adicional pago imediato sem política financeira confirmada.
7. **Reduções e cancelamentos:** remoção/redução de capacidade entra ao fim do período pago. Não excluir produto/foto existente; quando o uso ultrapassar o novo teto, operações que aumentem o excesso são negadas e operações de regularização continuam. Cancelamento de um adicional não encerra a assinatura-base nem direitos dos demais itens. Estorno/disputa revoga **somente os itens cuja evidência foi revertida**; revogação do pagamento-base sem outra cobertura válida bloqueia a loja inteira.
8. **Concorrência:** cotações contêm revisão de contrato, snapshot de itens, diferença, preço mensal anterior e futuro, ciclo financeiro, alternativa de ativação e consentimento. O aceite verifica revisão e hash incluindo o termo financeiro emitido por Roberto. Alterações concorrentes sem sobreposição de itens podem coexistir; conflitos obrigam cotação nova. A expiração é fail-closed, inclusive se um pagamento tardio chegar. Cada pagamento é associado por vínculo explícito imutável `operation_id+quote_id+charge_id+environment+account_id+subscription_id`; nenhuma seleção por ordem de criação, valor ou última operação pendente.
9. **Renovação:** Roberto valida o novo valor consolidado no **mesmo** identificador de assinatura Asaas e evidencia a renovação. A cobertura mensal por item é relacionada à evidência de cobrança; renovações não reconstroem indevidamente aquisições anteriores. Alterações programadas só são aplicadas na renovação confirmada. Sincronização remota pendente não revoga direito proporcional já comprovadamente pago; uma divergência nunca justifica criar segunda assinatura.
7. **Concessão:** trial e cortesia são grant auditado, com limites, início/fim, concessor e revogação; não simulam pagamento, não alteram `monthly_total_cents`, nem geram assinatura adicional.

## Direito único e medição (Felipe)
`commercial_access_snapshot(shop)` retorna `mode,status,active_until,next_due_on,limits{products,photos_per_product},services[],used{products},available_offers[],reason`.
Somente a função SQL e sua transação calculam autorização de escrita. `effective_products = base.products + Σ(active_expansions.products×quantity)`, `effective_photos = base.photos + Σ(active_expansions.photos×quantity)` (fotos não alteram produtos e vice-versa). Serviço booleano só se item ativo, período vigente e dependências satisfeitas.
`commercial_private.reserve_product_creation` executa lock de loja/medidor, avalia a única autoridade SQL e reserva de forma atômica; uma redução não remove mídia/produtos existentes. Felipe mantém `save_catalog_product_cost → save_catalog_product`, sem segunda reserva ou fallback para `merchant_plan_limits` / `paid_until`.

## Onboarding e Miguel
Fluxo: selecionar oferta (sem layout) → conta/identidade → confirmação email → criar loja mínima idempotente → aceite → trial legítimo **ou** pagamento → painel → personalização.
Uma loja mínima requer somente `store_id`, `owner_id`, slug seguro e modo inicial; sem banner, produtos ou categorias. Nenhum gate baseado em `onboarding_step>=6` pode autorizar ou negar compra.
Rotas autenticadas leem catálogo e snapshot via RPCs, usando `Cache-Control:no-store`; mutações exigem `auth.uid()` dono da loja, email confirmado, bloqueios Control ausentes e `operation_id` idempotente.
Control é dono de publicações de ofertas, estados, preço, limites e grants; Miguel fornece a interface sobre APIs já tipadas.

## Responsáveis e gate de integração
- **Adão:** ofertas, cotações, itens, pedidos de mudança, entitlement e limite SQL, endpoints comerciais, testes do domínio, inventário de remoção.
- **Roberto:** conta Asaas, única assinatura remota, invoice consolidada, controle de renovação, observações/estorno, writer financeiro e callback SQL seguro. Não aceitar POST de pagamento em arquivo Adão.
- **Felipe:** escritor canônico de produto/estoque e operações atomicamente autorizadas.
- **Miguel:** visualização, Turbine e Control sem cálculos locais.
- **Eva:** validação da migração canônica a partir de todas as migrações aplicadas, corte das RPCs antigas, isolamento de ambiente, cenários de revogação e deploy somente após aceite.
Não ativar produção nem realizar migrações oficiais nesta branch. **Uma única autoridade ou falhar fechado; nunca fallback para pricing.v1/v2/compatibility-shadow/assinatura de addon.**


## Adendo de fronteira — índice histórico e reobservação (05/dez/2026)

M09 Roberto 16 tinha `commercial_operation_contract_once` como **índice único por
contract_id**. A proposta comercial 01 o substitui por unicidade restrita à
`operation_kind='initial'`, além das identidades idempotentes já únicas.
A assinatura continua única por loja; um mesmo `contract_id` admite operações
`additional/increase/reduction` diferentes com revisão serializada.
O job originário de uma cobertura de item é prova histórica imutável; um segundo
GET validado da mesma cobrança atualiza sua disposição, **não** pode revogar o
direito enquanto o último estado da cobertura permanecer `retain/confirmed`.
Novos `next_renewal` `additional/increase` são válidos após expirar a cotação
originalmente aceita, mas somente a fatura correta de renovação pode ativá-los.
Roberto deve garantir eventual agrupamento de alterações disjuntas agendadas
em **uma única mensalidade**; Adão não confunde operação com assinatura.
