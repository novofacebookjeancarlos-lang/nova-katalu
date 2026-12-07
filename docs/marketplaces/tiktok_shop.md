# TikTok Shop — M0
Consulta: 2026-12-07. Estado: PARCIAL (documentação); integração NÃO INICIADA / not_homologated.

## a) Autorização
Autorização OAuth baseada no seller (user_type=0; não usar token creator/affiliate). Link regional emitido pelo Partner Center com service_id, redirect cadastrado e state único obrigatório por política interna. Token Bearer via header x-tts-access-token; shop_cipher identifica loja, common parameters incluem app_key, timestamp em segundos e sign HMAC-SHA256 calculado pelo servidor. Versão da API faz parte do caminho assinado. Conferir scopes aprovados por endpoint e concedidos pelo seller. Validades exatas de access/refresh, contrato seller de troca/renovação e exigência de igualdade/HTTPS do redirect precisam ser confirmadas no guia seller; não extrapolar guia creator. HTTPS fixo como política da Katáluu.
https://partner.tiktokshop.com/docv2/page/tts-developer-types
https://partner.tiktokshop.com/docv2/page/common-parameters
https://partner.tiktokshop.com/docv2/page/api-versioning
https://partner.tiktokshop.com/docv2/page/authorization-overview-202407 (referenciado pelo guia oficial; leitura integral pendente)
https://partner.tiktokshop.com/docv2/page/1meo67bh

## b) Teste
Development Shops (também chamados Sandbox). Tabela oficial mostra BR com suporte Full Function, não Core Function; comprador de teste vinculado para compra no app; não usar contas pessoais/produção. Quota sandbox publicada abaixo de 18.000 chamadas/h por loja. A página geral de sandbox apresenta mensagem regional de indisponibilidade, portanto verificar efetiva habilitação no cadastro brasileiro antes de assumir acesso. Manual order status update lista BR como suportado.
https://partner.tiktokshop.com/docv2/page/64f199a2dc7f3e028d383538
https://partner.tiktokshop.com/docv2/page/ar5ppjvv
https://partner.tiktokshop.com/v2_sandbox/guide

## c) Catálogo
Product API versionada: Get Categories (category_version=v2 quando exigido), atributos/propriedades e regras de categoria; Create/Edit Product, imagens, variantes SKU, preço e inventário, certificações conforme mercado. Não assumir regras globais de GTIN, imagem ou campos brasileiros. Changelog registra idempotência de Create Product; confirmar contrato da versão antes de usar. Ativação documentada em /product/202309/products/activate; monitorar audit/status webhook, não tratar envio como aprovação. Campos, endpoints de criação/edição, limites de mídia, identificadores e transições detalhadas pendentes.
https://partner.tiktokshop.com/docv2/page/65b351ac03c3ad02e475933c
https://partner.tiktokshop.com/docv2/page/6a91350f52f16104bc1c052a
https://partner.tiktokshop.com/docv2/page/activate-products-202309

## d) Estoque e preço
Endpoint documentado /product/202309/products/{product_id}/inventory/update; granularidade SKU e warehouse conforme capability. Inventory Changed by Shop webhook tipo 71 informa alterações de estoque; reconciliação não deve transformar espelho externo em segunda fonte local. Price API consta no catálogo de permissões (CAT-POST-PRICE); método/caminho e limites exatos ainda não verificados. Confirmar versão e disponibilidade BR antes de codificar.
https://partner.tiktokshop.com/docv2/page/update-inventory
https://partner.tiktokshop.com/docv2/page/nn6csp5o
https://partner.tiktokshop.com/docv2/page/65b351ac03c3ad02e475933c

## e) Pedidos
Orders API exige assinatura de Orders Webhook; buscar estado canônico, mapear seller e shop autorizados, preservar estados externos e transições separadas de pagamento, cancelamento/devolução e envio. Há TikTok Shipping e Seller Shipping; Brasil tem exigências de invoice no guia de fulfillment. Não confirmar nem enviar automaticamente sem regras de SLA e capabilities. Verificação exata da assinatura do webhook, header, janela de replay, tempo de ACK, retry, endpoints de pedidos/etiqueta/cancelamento/reembolso e estados exatos ainda não confirmados; bloquear execução até leitura. Não confundir sign de requisição API com assinatura de webhook.
https://partner.tiktokshop.com/docv2/page/order-api-overview
https://partner.tiktokshop.com/docv2/page/ct1jsxkb
https://partner.tiktokshop.com/docv2/page/1meo67bh

## f) Taxa
Sandbox: limite documentado acima. Quotas produção por operação/app/loja e política oficial de retry não verificadas. Proposta interna: respeitar rate limit e Retry-After se presente; cooldown, jitter, reconciliação de escrita ambígua; considerar código de negócio além de HTTP.
https://partner.tiktokshop.com/docv2/page/64f199a2dc7f3e028d383538
https://partner.tiktokshop.com/docv2/page/678e3a45786253031531b942

## g–h) Cadastro, aprovação e Brasil
Tipo indicado: ISV/Connector public app para sellers terceiros; custom app para própria loja não equivale a acesso comercial multiloja. Partner Center exige registration review para app público, revisão de design/ARD quando aplicável, e aprovação de categoria/mercado/escopos. Guia informa usualmente 5 dias úteis para registration review e 3–5 para ARD após material completo, não garantia. Preparar descrição do app, fluxos, materiais ARD, privacidade e contato; lista documental obrigatória BR e aprovação específica dependem do portal. BR está na tabela de testes; disponibilidade de cada scope e categoria Connector brasileira ainda precisa validação. Não prometer produção.
https://partner.tiktokshop.com/docv2/page/64f198e74830a5028854bf8f
https://partner.tiktokshop.com/docv2/page/app-review-process
https://partner.tiktokshop.com/docv2/page/tts-developer-types
https://partner.tiktokshop.com/docv2/page/isv-main-and-member-account-permissions

## i) Nomes internos propostos
TIKTOK_SHOP_APP_KEY, TIKTOK_SHOP_APP_SECRET, TIKTOK_SHOP_SERVICE_ID, TIKTOK_SHOP_REDIRECT_URI, TIKTOK_SHOP_MODE, TIKTOK_SHOP_ENABLED. Sem valores. Credenciais do seller cifradas por conexão, não em ambiente. Confirmar se webhook usa material adicional antes de definir outro nome.

## Lacunas
Trechos oficiais indexados acessíveis, não equivalem à leitura integral do API Reference. Antes de M5/M6 obter referências completas de Seller Authorization, Get/Refresh Access Token, Sign your API request, webhook delivery/signature, Product/Price, Order/Return/Fulfillment, quotas e checklist BR. Sem fixtures inventadas.
