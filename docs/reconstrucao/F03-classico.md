# F03 — Clássico: proposta visual 02 aprovada

Fundação imutável: `46e0d20064c0cee31e7f4c74f89052ea6c9d0bcb` (F02, nove workflows aprovados). Branch exclusiva `reconstrucao/f03-classico`. Aprovada pelo proprietário a proposta 02: hierarquia de e-commerce esportivo premium, aplicável a qualquer segmento. Não utilizar nome ATLETA, imagens da proposta, dados de preço ou ofertas fictícios no código real.

## Escopo
- CSS de propriedade exclusiva do Clássico reconstruído, sem folha paralela e sem overrides globais. Busca destacada, menu de todos os departamentos com categorias reais, atalhos, filtro nativo de departamento conectado à mesma autoridade de navegação, banners e seções configuradas, cards de produto alinhados por subgrid, galeria com miniaturas laterais no desktop e inferiores no mobile, carrinho com identidade da loja.
- Editor existente é a única autoridade de apresentação: `theme.palette`, `theme.accent`, `theme.logo`, `theme.font`, `getBanners`, ordem de seções, colunas, títulos, capas e banners intermediário/final. Sem novas configurações persistidas nem migrações. A prévia usa o mesmo renderer. Banners do lojista preservam conteúdo integral, sem sobreposição de campanha fictícia.
- Busca usa listing.setQuery/resolveStorefront; categorias usam useStorefrontCategory; lista usa loadMore, sem ordenar apenas uma página como se fosse o catálogo inteiro. Todos os controles são ligados a handlers existentes. Mantidas capacidades, direitos, regra de descontos, variantes, estoque, Pix, cartão e checkout. Nenhum dado comercial inventado, nenhum novo cálculo.
- Colunas respeitam configuração do lojista e limites anteriores. Não alterar Coleções, Vitrine V2, rodapé institucional, componentes administrativos globais ou fundações comerciais.

## Evidência necessária
Seis larguras 375,390,768,1280,1440,1920, home/PDP/sacola em público e preview; prova de navegação SPA, mutações de isolamento, checkout, compatibilidade, teste residual V2, segurança, typecheck/build e todos os workflows. Comparação pixel a pixel dos layouts não alterados contra SHA F02 aprovado; Clássico possui mudança visual intencional aprovada, captura antes/depois integral para avaliação do proprietário (não se declara igualdade com o antigo). Gate específico de F03 deve manter as asserções anteriores. Sem merge/deploy/F04. Status: implementação candidata, validação pendente.
