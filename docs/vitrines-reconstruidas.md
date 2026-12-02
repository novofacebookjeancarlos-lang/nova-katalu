# Vitrines reconstruídas

As cinco demonstrações usam o renderizador público e não enviam pedidos reais.

| Layout | Rota | Dados da demonstração |
|---|---|---|
| Geral | `/loja/~geral` | Casa Estação, 20 itens de casa, escritório, dia a dia e presentes |
| Moda | `/loja/~colecoes` | Trama Solar, 20 peças de vestuário e acessórios |
| Fitness | `/loja/~fitness` | Carga Ativa, 20 suplementos e acessórios |
| Tênis | `/loja/~sneakers` | Ritmo, 20 tênis em quatro categorias |
| Beleza | `/loja/~rituais` | Casa Âmbar, 20 cosméticos e perfumes |

O layout visual fica separado da identidade e dos produtos. Rascunhos e lojas existentes recebem o layout Geral na migração. A sacola WhatsApp mantém os valores no pedido interno. A resposta da vitrine omite os preços e preços de variações quando a exibição é desativada. A mensagem do pedido é montada no servidor, sem valores. As cinco estruturas podem ser escolhidas nos dois modos de venda. A assinatura continua regida pelo fluxo de cobrança existente.

A publicação precisa da migração `202612020001_storefront_themes.sql` antes do Worker novo. Validar em homologação antes da produção. O checkout online público ainda depende da implementação da integração de pagamento da loja. As condições Pix e de parcelamento nas demos são exemplos.
