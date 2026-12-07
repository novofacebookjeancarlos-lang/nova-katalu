# INTAKE — pedido único de documentação oficial
Envie as páginas oficiais completas (exportação PDF/texto, incluindo método, host, headers, campos, exemplos fictícios, erros, versões e regras BR), sem secrets/tokens/PII. Se já tem os arquivos Kataluu-schemas-marketplaces-2026-12-07.json, Kataluu-marketplaces-schemas-complemento.json e Kataluu-marketplaces-autorizacao-e-webhooks.md citados no #203, anexe-os juntamente com os links/revisões oficiais originais. Não tratar resumo ou SDK de terceiro como prova. Uma única lista, sem pedir novamente o mesmo material.

## Mercado Livre — portal developers.mercadolivre.com.br
1. Autenticação/autorização completa, scopes, redirect/state/PKCE, token/refresh/revogação e conta test_user: https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes/autenticacao-e-autorizacao ; https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes/realizacao-de-testes
2. Cadastro app terceiro, DPP/BR, aprovações e documentos: https://developers.mercadolivre.com.br/pt_br/api-docs-pt-br/crie-uma-aplicacao-no-mercado-livre ; https://developers.mercadolivre.com.br/pt_br/suporte-para-integradores
3. Publicação/validação, categoria/atributos, GTIN, mídia, variantes, edição/pausa/fechamento e User Products/famílias: https://developers.mercadolivre.com.br/pt-br/publicacao-de-produtos ; https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao/validador-de-publicacoes ; https://developers.mercadolivre.com.br/pt_br/publicacao-de-produtos/user-products
4. Estoque distribuído/multiorigem, seller_warehouse, versão, preços/readback, concorrência e limites: https://developers.mercadolivre.com.br/pt_br/gestao-de-estoque-multiorigem-user-products ; https://developers.mercadolivre.com.br/pt_br/produto-sincronizacao-de-publicacoes ; https://developers.mercadolivre.com.br/pt_br/variacoes/preco-variacao
5. Orders list/detail/search, packs, notificações (assinatura/origem, ACK/retry, missed feeds), estados/pagamento/cancelamento/devolução/fulfillment, etiquetas e SLA: https://developers.mercadolivre.com.br/pt_br/gerenciamento-de-vendas/gerenciamento-de-vendas ; https://developers.mercadolivre.com.br/pt_br/descricao-de-produtos/produto-receba-notificacoes ; https://developers.mercadolivre.com.br/pt_br/gerenciamento-de-vendas/gestao-packs

## TikTok Shop — partner.tiktokshop.com
1. Seller authorization, token get/refresh/revoke, identidade e shop_cipher, sign request, scopes e API version: https://partner.tiktokshop.com/docv2/page/authorization-overview-202407 ; https://partner.tiktokshop.com/docv2/page/common-parameters ; https://partner.tiktokshop.com/docv2/page/api-versioning
2. ISV/Connector review, BR, Development Shops, app permissions e quotas: https://partner.tiktokshop.com/docv2/page/app-review-process ; https://partner.tiktokshop.com/docv2/page/64f199a2dc7f3e028d383538 ; https://partner.tiktokshop.com/docv2/page/65b351ac03c3ad02e475933c
3. Categoria/atributos/imagem, criação/edição/desativação, SKU, GTIN, preço/estoque/warehouse e readback, quotas: https://partner.tiktokshop.com/docv2/page/mdpqmff0 ; https://partner.tiktokshop.com/docv2/page/update-inventory ; https://partner.tiktokshop.com/docv2/page/activate-products-202309
4. Orders list/detail, webhook assinatura/ACK/retry, estados, devolução/refund/fulfillment/invoice BR, dados mascarados: https://partner.tiktokshop.com/docv2/page/get-order-list-202309 ; https://partner.tiktokshop.com/docv2/page/order-api-overview ; https://partner.tiktokshop.com/docv2/page/1meo67bh ; https://partner.tiktokshop.com/docv2/page/br-market-updated-api-workflow-to-support-order-invoice-and-warehouse

## Shopee — open.shopee.com
Portal não renderizou; os links abaixo são os já tentados/citados, não prova de existência de contrato. Exportar por módulo oficial.
1. Partner registration/BR/app type/approval, sandbox e quotas, dados empresariais e escopos: https://open.shopee.com/documents
2. Shop auth/token get/refresh/revoke, callback, signature e vetores fictícios: https://open.shopee.com/documents/v2/v2.shop.auth_partner?module=87&type=1 ; https://open.shopee.com/documents/v2/v2.auth.token.get
3. Categoria/atributos/mídia, item add/update/unlist/delete, model/tier variant, preço, stock/warehouse, confirmação/readback, limites: https://open.shopee.com/documents/v2/v2.product.add_item
4. Order list/detail, status, pagamento, cancelamento/devolução/refund, logística/etiquetas e SLA: https://open.shopee.com/documents/v2/v2.order.get_order_list?module=94&type=1
5. Push authorization/order/status, assinatura de bytes/URL, ACK/retry/dedup e eventos: https://open.shopee.com/push-mechanism/15 ; https://open.shopee.com/push-mechanism/16 ; https://open.shopee.com/push-mechanism/12

## Aceite
M3/M5 protocolos permanecem NÃO HOMOLOGADOS. Depois de receber cada módulo, rastrear campo por campo ao original, implementar somente capability confirmada, testes positivos/negativos e sandbox. Sem publicação real, sem ativação de flag. #203 possui fixtures e referência a fonte secundária Shopee; requer confirmação oficial antes de admitir o contrato operacional.
