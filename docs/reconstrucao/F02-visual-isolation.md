# F02 — fronteiras visuais (entrega incremental, não aprovada)
Base auditada: 4e72b64a165ea6484db119f7ea2c3ae7b01309f4.
Escopo desta revisão: contrato neutro de storefront, lógica de eixos de variação neutra (mesmas funções), escopo CSS dos renderizadores sem novas declarações, gate de imports diretos.
Dívida explicitamente aberta: Clássico ainda usa SegmentDetail/Back e CSS de Coleções; escopo de segments.css inclui Clássico temporariamente para preservar aparência. Componentes de carrinho, carrossel, imagem e rodapé ainda compartilhados. CSS administrativo e carregamento seletivo ainda não separados. Não considerar a regra permanente satisfeita.
Nenhuma alteração em dados, permissões, preços, pagamento ou estoque. Não autoriza merge, deploy ou F03.

Revisão adicional: rodapé exporta exclusivamente StoreFooter; informações do produto e ícones possuem apresentação local; pedidos administrativos e contato usam contrato neutro de checkout. Redução esperada de uma classe duplicada, sujeita ao gate original.

Revisão: Clássico possui detalhes, retorno e CSS próprios; seleção e preço centralizados em módulos headless. Gate de imports diretos agora exige zero, sem lista de exceções. Ainda restam componentes visuais de carrinho, banners, imagens e seletores compartilhados, carregamento e separação administrativa.
