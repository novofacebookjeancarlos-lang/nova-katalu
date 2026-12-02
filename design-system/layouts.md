# Cinco layouts compactos para a vitrine Katálu

Esta proposta atualiza a fase 0 depois da revisão com o dono. As fichas em [references](references) registram as sete lojas do [ZIP de prints](https://chatgpt.com/library?file_id=libfile_8a625934c6488191854ff0cd92326fdb&account_id=personal). O [ZIP da Katálu original](https://chatgpt.com/library?file_id=libfile_1b043da6f39481919f9e5f4109bcbe9c&account_id=personal) fornece a referência de comportamento e composição da própria plataforma.

## O que o ZIP da Katálu mostrou

O seletor do legado oferece **Catálogo**, **Layout 02 — Vitrine Pro** e **Loja Virtual**. O Catálogo é a referência para navegação e pedido pelo WhatsApp. A Vitrine Pro oferece fotos verticais, busca e categorias, e funciona em ambos os modos. A Loja Virtual tradicional tem busca e departamentos e seu seletor restringe a publicação ao plano de loja virtual ativo. Essa restrição descreve o legado e ainda depende de decisão para a plataforma nova.

O seletor permite prévia em celular ou computador com produtos da própria loja. O card público prioriza foto, nome e preço, com valor anterior, Pix e parcelas quando disponíveis e preço visível. O detalhe do produto define como apresentar galeria, variações e ações. As fontes principais desse estudo são `src/lib/storefront/layout.ts`, `src/components/design/storefront-layout-selector.tsx`, `src/components/public/store-catalog.tsx` e `src/components/public/product-view.tsx`.

## Cinco propostas

| Área | Geral | Moda | Fitness | Tênis | Beleza |
|---|---|---|---|---|---|
| Referências | Catálogo e Loja Virtual da Katálu, Cobasi | Vitrine Pro da Katálu, Posthaus | Growth | Authentic Feet e Netshoes | Época Cosméticos |
| Cabeçalho e menu | Marca, busca central e atalhos em faixa | Marca central com menu de coleções logo abaixo | Busca e atalhos para tipos de suplemento na mesma faixa | Marca, busca e navegação por uso | Busca central e atalhos por rotina, maquiagem e perfumaria |
| Banner | Faixa horizontal contida, seguida de categorias | Campanha horizontal com foto e texto lado a lado | Campanha de kit e pequeno destaque complementar | Foto panorâmica contida, seguida de atalhos por tamanho e uso | Campanha curta e faixa de categorias por rotina |
| Categoria e busca | Grade com filtros recolhíveis | Vitrines por coleção, filtros de tamanho e cor | Navegação por tipo, filtros de sabor, formato e peso | Filtros laterais no desktop, com tamanho e esporte | Navegação por categoria ou rotina, filtros de tipo e volume |
| Card | Foto quadrada, preço destacado e ação na base | Foto vertical contida, variações de cor quando disponíveis e ação na base | Foto frontal, quantidade ou peso junto do nome e preço, kits em seção própria | Foto de perfil, identificação de uso e atalho para escolher numeração | Foto quadrada, volume ou tonalidade e bloco de preço alinhado |
| Produto | Galeria compacta, ficha de compra lateral e relacionados abaixo | Miniaturas verticais, seletor de cor e tamanho e coleção abaixo | Compra e variações de sabor ou tamanho no topo, ficha técnica abaixo quando cadastrada | Galeria de ângulos, grade de numeração e guia quando cadastrado | Miniaturas, escolha de volume ou tom e blocos de uso quando cadastrados |
| Sacola | Gaveta com resumo fixo | Página com itens em lista ilustrada | Gaveta com variações junto de cada item e resumo | Página com numeração em destaque e resumo lateral | Gaveta com miniaturas e variação visível |
| Rodapé | Contato, links e categorias | Sobre a marca, contato e coleções | Atendimento e links para famílias de produtos | Links por uso e ajuda para escolher tamanho | Atendimento e links para categorias e rotinas |

As cinco lojas terão campanha compacta e produtos logo na sequência. Cada card reserva espaço para preço legível, selo de promoção quando aplicável e uma ação visível. A ação de WhatsApp leva ícone e rótulo. Pix e parcelas aparecem junto do preço conforme as condições cadastradas e as capacidades do modo de venda. Com preço oculto, a regra continua valendo no card, no detalhe, na sacola e nos dados públicos.

As diferenças devem continuar visíveis usando a mesma loja, as mesmas imagens e a mesma identidade. O aceite visual verifica cabeçalho, banner, card, navegação e detalhe do produto em 390 e 1440 px. As demos ficam na vitrine real da nova Katálu, cada uma com banner compacto, categorias e pelo menos 20 produtos.

## Implementação após aprovação

Implementar de novo na Nova Katálu, com componentes por tema e apresentação isolada. Regras de preço, disponibilidade, WhatsApp e pedido ficam no contrato comum. A troca de layout preserva conteúdo, identidade e dados da loja. O primeiro layout completo para revisão é **Geral**, pela proximidade com a experiência da plataforma atual e pela cobertura dos fluxos comuns aos cinco.
