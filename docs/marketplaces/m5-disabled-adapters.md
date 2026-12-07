# M5 — esqueleto seguro, NÃO HOMOLOGADO
PR empilhado em M2a (#192), apenas código desacoplado. Nenhum registro ativo, rota, cron, migration, chamada de rede, segredo ou flag configurada. O contrato é único; a implementação genérica unavailableAdapter falha fechada. Os dois descritores de canal estão sob adapters/<canal>. Mesmo uma flag true não permite execução antes de sandboxReady, nem produção antes de homologação e autorização escrita. Este é teste de indisponibilidade, não fixture de API oficial.

## Fontes consultadas 07/12/2026 e bloqueio
- Shopee: https://open.shopee.com/documents não acessível pela ferramenta web. Nenhum contrato de autorização, categorias, publicação, pedido, estoque, preço, webhook, limites ou logística implementado.
- TikTok: https://partner.tiktokshop.com/docv2/page/common-parameters retorna somente shell React com aviso de JavaScript necessário. Referências integrais de seller authorization, signing, webhook, product, order, stock, price, fulfillment, return, quotas e regras BR ainda não lidas. Nenhuma chamada implementada. A matriz de lacunas completa está na M0 (#190).
- Mercado Livre: https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao e https://developers.mercadolivre.com.br/pt_br/user-products não acessíveis nesta sessão. M3 permanece bloqueada; não inventar adaptador.

## Condição de retomada
Obter documentação oficial completa, não trechos indexados. Aprovação de app e sandbox de cada canal, sem enviar valores secretos no chat. Integrar M2b somente após M1 em produção. Flags propostas SHOPEE_ENABLED, SHOPEE_MODE, TIKTOK_SHOP_ENABLED, TIKTOK_SHOP_MODE; nenhuma ativada. Aprovado para sandbox não equivale a homologado em ciclo real. Não mesclar este PR antes de M2 e revisão.

## Alinhamento à M2b
Base atualizada para o núcleo persistente #192. Os descritores desabilitados passam a usar o mesmo MarketplaceRegistration e o único registry.server.ts. Nenhuma implementação de autenticação/HTTP inventada; refresh falha fechado. Cron filtra sandboxReady=false antes de construir qualquer acesso ao banco, inclusive com flag true. A M2 permanece pré-requisito e este PR é draft.
