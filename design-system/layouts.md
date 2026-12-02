# Quatro layouts para a vitrine Katálu

O [ZIP de referências](../docs/referencias/layouts/referencias-brasileiras-catalu.zip) contém 29 capturas de sete lojas. As fichas em [references](references) registram a estrutura observada. A Katálu usará marca, textos e fotos próprios.

| Layout | Para quem serve | Composição proposta |
|---|---|---|
| **Vitrine** (`vitrine`) | Lojas com muitas ofertas para comparar, como suplementos e acessórios | Busca dominante, campanha compacta e grade direta. A densidade vem da Growth. A navegação rápida vem da Posthaus, e a busca da Netshoes. |
| **Editorial** (`editorial`) | Moda, beleza ou decoração com campanhas e coleções | Campanha dividida entre foto e texto, seguida de coleções com tamanhos variados. Posthaus inspira a campanha de moda. Época orienta o espaço entre a galeria e a ficha do produto. |
| **Galeria** (`galeria`) | Marcas com catálogo enxuto e fotos que ajudam a decidir | Cabeçalho curto, foto panorâmica e grade espaçada. A fotografia de produto e a navegação enxuta partem da Authentic Feet. |
| **Departamentos** (`departamentos`) | Pet shops, casa ou lojas com várias famílias de produtos | Navegação hierárquica e filtros persistentes. A Cobasi inspira os atalhos por subcategoria. MadeiraMadeira e Netshoes orientam os filtros e a comparação. |

| Área | Vitrine | Editorial | Galeria | Departamentos |
|---|---|---|---|---|
| Cabeçalho | Busca ocupando o centro | Marca central em linha própria | Marca à esquerda e busca sob demanda | Busca e seletor de departamento lado a lado |
| Menu | Faixa rolável sob a busca | Coleções em linha e menu recolhível no celular | Menu curto aberto sob demanda | Categorias laterais no desktop e gaveta no celular |
| Banner | Faixa compacta com uma ação | Foto vertical de um lado e texto do outro | Foto panorâmica com legenda abaixo | Campanha principal com atalhos de departamento ao lado |
| Categorias | Atalhos circulares antes da grade | Blocos de coleção com foto em tamanhos alternados | Índice de links após a primeira seleção | Páginas de departamento com cartões de subcategoria |
| Grade e busca | Cinco colunas no desktop e filtros compactos no topo | Três colunas com fotos altas e filtros recolhíveis | Duas colunas amplas e ordenação em uma linha | Filtros laterais e alternância entre grade e lista |
| Card | Foto quadrada, selo, nome, preço e ação conforme a configuração | Foto vertical, nome e preço abaixo, ação no detalhe | Foto ampla, legenda curta e ação no detalhe | Foto, atributos úteis à comparação e ações previstas no modo de compra |
| Produto | Miniaturas laterais, galeria e painel compacto de compra | Galeria em sequência com ficha de compra fixa no desktop | Foto principal ampla com miniaturas abaixo e opções em fluxo | Galeria e ficha acima de blocos de detalhes e relacionados |
| Sacola | Gaveta lateral com resumo fixo | Página com itens em formato de lista ilustrada | Painel compacto ancorado na base | Página em duas colunas com tabela de itens e resumo |
| Rodapé | Links de atendimento em colunas | Bloco sobre a loja seguido de contato e redes | Linha curta de contato e links | Índice de departamentos e serviços |

No celular, usar alvos de toque adequados, foco visível e gavetas acessíveis por teclado. Na implementação, conferir a mesma loja com as mesmas cores, fontes e fotos nos quatro layouts. Comparar a ordem dos blocos e os caminhos de navegação em 390 e 1440 px. Cada layout terá componentes próprios de apresentação e usará o mesmo contrato de dados.

## Plano e modo de venda

`stores.sales_mode` aceita `catalog` ou `storefront`. A migração `202612010014_choose_plan_during_checkout.sql` usa esse campo para a escolha comercial e bloqueia a troca depois de iniciada a assinatura ou emitida uma cobrança. A assinatura é ligada por `store_id` e o fluxo consulta `status`, `paid_until`, `provider_id`, `canceled_at`, `creating_since` e `customer_creating_since`. O fluxo revisado não define um campo de plano separado para restringir layouts.

A fase 0 cobre o estudo e a proposta. A aprovação antecede a remoção do código antigo e a primeira implementação.
