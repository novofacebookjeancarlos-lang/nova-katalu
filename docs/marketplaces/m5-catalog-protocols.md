# M5 — catálogo e estoque: contratos de transporte

07/12/2026. Fontes: Kataluu-schemas-marketplaces-2026-12-07.json (Update Price e Inventory TikTok, Inventory Search, Shopee update_stock e update_price) e Kataluu-marketplaces-schemas-complemento.json (campos aninhados de estoque TikTok). Referências oficiais:
- https://partner.tiktokshop.com/docv2/page/update-inventory-202309
- https://partner.tiktokshop.com/docv2/page/update-price-202309
- https://partner.tiktokshop.com/docv2/page/inventory-search-202309
- https://open.shopee.com/documents/v2/v2.product.update_stock?module=89&type=1
- https://open.shopee.com/documents/v2/v2.product.update_price?module=89&type=1

Preparação de requests assinados, não executados. Rejeita production em builders de escrita e escopo de loja divergente. Nenhum fetch, configuração de segredo, oferta ou ativação. Projeção M2 fornece quantidade absoluta; não inventar estoque e não fazer fan-out do mesmo saldo para múltiplos depósitos. Exigir mapeamento de depósito gerido pelo vendedor antes de ligar qualquer builder. IDs 64 bits ficam textuais e JSON Shopee é emitido com literais decimais validados. Preço em centavos, convertido para BRL sem arredondamento; TikTok campo amount ou sale_price deve ser escolhido com base no contrato regional confirmado, jamais fallback após escrita.

TikTok: recibo sem erros não basta; Inventory Search autenticado deve provar produto, SKU e único depósito, quantidade total e local igual à projeção. Qualquer diferença/depósito adicional gera AMBIGUOUS_WRITE. Shopee: resposta failure_list vazia e success_list de um modelo/local/quantidade constitui apenas recibo, ainda exige leitura autenticada antes de confirmar no motor. Não há roteamento, escrita de preço/estoque real, nem confirmação falsa de sincronização. O motor só pode usar depois de validar configuração, conexão e mapeamento canônicos.

Testes de fixtures: assinatura de bytes reais, formatos, scopes, ambiente, IDs, centavos, rejeição de falha parcial e readback divergente. CI e revisão independente pendentes. Homologar contrato de semântica de quantidade, committed stock, estoque de campanha, regras de depósito e preço regional em sandbox. Sem autorização para chamadas reais.

### Execução pelo motor central — fixture

TikTok adapter implementa setStock com transporte injetado, comprovação de app sandbox via dependência (ainda não ligada a metadados reais), escopos, consulta de loja autorizada, depósito e quantidade anterior verificados, escrita assinada e reconsulta. Fixture roda pelo runMarketplaceBatch existente, valida ACK e quarentena de escrita ambígua. Sem registro no Worker, sem provider real, sem credencial persistida. Shopee ainda exige contrato de consulta de estoque/modelos autenticado para readback; não considerar recibo de escrita sozinho suficiente. Publicação de anúncios, pedidos TikTok/Shopee, webhook e autenticação definitiva ainda dependem dos contratos/homologação.
