# Contrato compartilhado — Núcleo comercial único Katáluu (Adão ⇄ Roberto ⇄ Miguel ⇄ Eva)

Status: **contrato para integração**, não ativação. Base: main `de948c1e544663159453e8d522ef903213d4d36c`.
O site legado `katalu.com.br` não pertence a este projeto; nenhuma cobrança ou assinatura antiga da **nova** Katáluu precisa ser recuperada.
**Invariante:** uma única assinatura Asaas por loja, **nunca** uma assinatura por adicional. A ausência de preço configurado **bloqueia** a contratação de determinado item.

## Identificadores, dinheiro e responsabilidade
- `store_id` UUID e `actor_id` UUID autenticados; ambiente `sandbox|production` e conta Asaas verificada pelo servidor.
- `subscription_id` UUID = registro `public.subscriptions` com `kind='plan'` (uma por loja). `provider_subscription_id` é criado/vinculado **apenas por Roberto**, uma vez por loja; nunca há provider ID de adicional.
- `offer_code` texto estável; `offer_version` inteiro imutável; `offer_id` UUID da revisão publicada; `item_id` UUID de uma posição contratual persistente. Itens com quantidades distintas são linhas separadas da MESMA assinatura.
- Valores em **BRL centavos inteiros**; `monthly_total_cents = Σ(quantity × monthly_unit_cents)` de todos os itens recorrentes aceitos, inclusive o plano base. Serviços por consumo têm carteira/medição própria, não uma assinatura Asaas separada.
- `quote_id` UUID, `operation_id` UUID único idempotente por loja; `quote_hash` vincula loja, oferta+revisão+quantidade, total, vencimento e escopo. O cliente **não** fornece centavos negociáveis ao servidor.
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
Miguel consome `commercial_catalog` e `commercial_access_snapshot` e não calcula preço, limites nem disponibilidade. Control publica/revoga **versões** e gerencia status/eligibilidade, nunca edita preço histórico aceito.

## Estados, cotação e mudança
1. **Cotação:** Adão recebe `store_id,actor_id,offer_id[]/quantities`, valida elegibilidade, exclusividade de exatamente um plano base, dependências e preço da versão publicada; grava `quote` e `quote_items` imutáveis, `monthly_total_cents`, `expires_at`, `quote_hash`.
2. **Aceite:** `quote_id, operation_id, confirmed:true, expected_hash`. Tranca loja + assinatura, compara revisão/expiração/escopo e persiste `operation` idempotente por quote/operação. Rejeita bytes ou itens divergentes; retorna o mesmo resultado em retry, não cria cobrança duplicada.
3. **Pedido a Roberto:** entrega `{operation_id,quote_id,subscription_id,store_id,provider_environment,provider_account_id,requested_monthly_total_cents,previous_monthly_total_cents,change_kind,quote_hash,expected_cycle_start}`. Roberto devolve status ou falha; **nunca** é chamado pelo browser.
4. **Confirmação financeira:** exclusivamente `billing_private.observations(job_id)` (job + sequência + loja/conta/ambiente/provedor/contrato/valor/charge). Roberto verifica a evidência e a vincula via único gateway SQL transacional. Adão **não** escreve `billing_charges`, `billing_events`, comprovantes nem chama Asaas.
5. **Ativação atômica:** uma função SQL, sob lock de `subscription_id` e `operation_id`, confere job verificado, valor do consolidado, período `[starts_on,ends_exclusive)`, charge, conta e ambiente; insere o ciclo de cobertura e ativa todos os itens aceitos na **mesma transação**. Não pode ativar só um adicional. Estorno/reversão verificados revogam a cobertura e os itens afetados, sem apagar auditoria.
6. **Agendamento:** aumentos e reduções da assinatura são solicitados como mudança **do mesmo contrato**. Para evitar pró-rata sem contrato financeiro, mudanças de preço entram no próximo ciclo, nunca imediatamente e nunca criam outra recorrência. Uma mudança pendente por assinatura; mudança menor que uso atual é bloqueada. Até a evidência do novo ciclo, preservam-se os direitos efetivamente pagos anteriores. `cancel_at_period_end` interrompe novas renovações mas preserva período pago vigente.
7. **Concessão:** trial e cortesia são grant auditado, com limites, início/fim, concessor e revogação; não simulam pagamento, não alteram `monthly_total_cents`, nem geram assinatura adicional.

## Direito único e medição (Felipe)
`commercial_access_snapshot(shop)` retorna `mode,status,active_until,next_due_on,limits{products,photos_per_product},services[],used{products},available_offers[],reason`.
Somente a função SQL e sua transação calculam autorização de escrita. `effective_products = base.products + Σ(active_expansions.products×quantity)`, `effective_photos = base.photos + Σ(active_expansions.photos×quantity)` (fotos não alteram produtos e vice-versa). Serviço booleano só se item ativo, período vigente e dependências satisfeitas.
`commercial_authorize_usage(shop,resource,quantity,operation_id)` executa lock de loja/medidor, avalia snapshot SQL e reserva de forma atômica. Felipe mantém `save_catalog_product_cost → save_catalog_product`, sem segunda reserva ou fallback para `merchant_plan_limits` / `paid_until`.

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
