# Plano de execução da Katálu 2.0

**Referências verificadas.** ZIP `hello-world-simple-main (13)(2).zip`, com 278 arquivos em `src/routes` e 261 em `supabase/migrations`. Comparei com a nova Katálu em `b7ae717`, a [especificação](especificacao-katalu-2.md) e a [auditoria dos bancos ativos](auditoria-painel.md). O Supabase legado registra 268 migrações aplicadas. O ZIP e o banco vivo têm históricos que precisam ser conciliados para o piloto. Esta revisão foi estática e complementa as verificações anteriores de homologação.

## O que o código mostrou

| Área | Referência no ZIP | Nova Katálu e lacuna |
|---|---|---|
| Variações | `src/lib/product-variants.ts` gera e mescla combinações. `src/components/products/variants/` separa seletores e fotos. | Já existem variações, foto, estoque, SKU, promoção e custo. Falta completar biblioteca por loja e preservar IDs, fotos e saldos ao regenerar combinações. |
| Categorias | `src/lib/products/create.ts` e `edit.ts` trabalham com `product_categories`. | O vínculo ainda usa uma categoria principal no produto. Adicionar relação múltipla com backfill, preservando a categoria publicada. |
| Configuração de vendas | `src/lib/commerce/rules.functions.ts` e rotas `_app.settings.catalog`, `_app.settings.rules` e `_app.settings.loja-virtual`. | Há tema e publicação. A vitrine ainda permite selecionar pedido online, que fica pendente sem checkout implementado. O modo Catálogo precisa limitar a ação pública ao fluxo correspondente. |
| Importação e mídia | `src/lib/import/process-import.server.ts`, `recovery.ts` e `zip-limits.ts`. | ZIP v1 e R2 já existem. Validar o envio pelo painel, retomada e limites com um backup realista. Utilizar o fluxo maior do legado como referência para o piloto. |
| URLs | `src/lib/custom-domain-resolver.ts`, `subdomain.ts`, `domains.functions.ts`. | A rota atual usa `/loja/<slug>`. Antes de trocar uma loja ativa, inventariar links públicos, definir redirecionamentos e validar DNS e certificados conforme o plano. |
| Pedidos e financeiro | `src/lib/empresa/orders.functions.ts`, `customers.functions.ts` e `finance.functions.ts`. | Confirmação, cancelamento, estoque, contatos, CSV e margem bruta já existem. Validar o conjunto com uma loja em homologação. O financeiro ampliado do legado fica fora do primeiro corte. |
| Cobrança e comércio | `src/lib/billing/v3-recurring/`, OAuth de Mercado Pago e Melhor Envio em `src/lib/commerce/`. | A mensalidade usa Asaas Sandbox. A troca do adaptador SaaS e a integração do pagamento do comprador são entregas distintas. |
| Privacidade | `src/routes/politica-de-privacidade.tsx` e inventário de tecnologias do legado. | A página atual é de homologação. Redigir a política a partir do stack e do tratamento efetivo da nova operação. |

## Fila de execução

| Ordem | Entrega | Aceite |
|---|---|---|
| P0.1 | **Modos de venda e configurações.** Definir o modo da loja com migração compatível, isolar as configurações e aplicar o modo na tela e no RPC de pedido. Mapear rotas públicas antigas. ARQ-10, DAD-07, PED-01. | Loja em Catálogo solicita pedido por WhatsApp. O servidor aplica o mesmo modo e preserva a leitura dos pedidos anteriores. Links mapeados abrem o destino esperado. |
| P0.2 | **Equipe e autorização.** Criar membros por loja, centralizar papéis e migrar o dono atual. Revisar grants, RLS, RPCs e mídia por fluxo. DAD-01 a DAD-07, SEG-02. | Duas lojas e cada papel testados com Auth real em homologação. Leitura e escrita seguem a matriz de permissões. |
| P0.3 | **Produtos e regras de compra.** Adicionar relação múltipla por loja, biblioteca de atributos e validação de regras de compra no servidor. ARQ-07, DAD-03, PED-01. | Backfill preserva categoria principal. Regenerar a grade duas vezes preserva dados existentes. Carrinho respeita as regras também no servidor. |
| P0.4 | **Assinatura e privacidade.** Exercitar criação, renovação, cancelamento e conciliação em sandbox. Preparar o inventário de dados e a política comercial para revisão. PAG-01 a PAG-06, SEG-09, SEG-12. | Uma cobrança confirmada libera acesso, eventos repetidos são idempotentes e suspensão retira a vitrine. Política reflete os dados e fornecedores usados. Preferências são verificadas quando há tecnologias opcionais. |
| P0.5 | **Homologação e migração piloto.** Rodar login, importação pela tela, fotos no R2, publicação, pedido, vínculo de cliente, confirmação e devolução. Usar uma loja piloto com relatório de divergências e ensaio de restauração. DAD-06, SEG-18. | Conferir contagens, relações, imagens, total, estoque e assinatura. Validar URLs e restauração antes da virada da loja. |
| P1 | **Loja Virtual.** Conectar Mercado Pago do lojista, checkout e webhook. Integrar cotação Melhor Envio e retirada. PED-01, PAG-01 a PAG-06. | Pedido online só consta pago após confirmação do provedor. Valor, loja, referência, estoque e frete conferem no sandbox. |
| P2 | **Acabamento visual.** Aplicar a referência visual da Katálu aos fluxos consolidados. | Revisão desktop e celular no painel e na vitrine, com teclado, axe-core e evidência visual. |

A próxima alteração de código começa em P0.1. O recorte do primeiro lançamento é o modo Catálogo. IA, PDV, afiliados, white-label e automações internas permanecem fora desse corte. Preserve os recursos que já funcionam na nova base.

## Andamento de P0.1

O modo de venda fica no registro da loja e é exposto pela projeção pública. Lojas existentes iniciam como Catálogo. A operação normal do lojista não habilita um checkout online antes da integração. Na vitrine Catálogo, o carrinho registra solicitações WhatsApp. O banco bloqueia novos pedidos online e impede pedidos WhatsApp no modo Loja Virtual. Os pedidos já registrados permanecem disponíveis. O link legado `/l/<slug>` encaminha para `/loja/<slug>`. Links antigos de produto, categorias, domínios próprios e separação completa das configurações continuam na fila.
