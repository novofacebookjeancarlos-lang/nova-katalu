# F02 — fronteiras visuais (candidato incremental; não aprovado)
Base auditada: 4e72b64a165ea6484db119f7ea2c3ae7b01309f4.

## Código
- Contrato neutro de storefront, eixos de variação, seleção de detalhes, preço de apresentação e oferta pública; mesmas regras existentes.
- CSS local delimitado por layout; Clássico tem detalhe e retorno próprios, sem imports de Moda.
- Renderizadores selecionados por importação dinâmica; guardas de dependência TS (inclusive tipos/aliases) e CSS.
- StoreFooter exporta somente o componente institucional; informações de produto e ícones locais; checkout administrativo usa contrato neutro.
- Regras de tabelas administrativas delimitadas à administração, com limite na raiz de vitrine.
- Teste existente de status do checkout acompanha o contrato extraído, mantendo a exigência do tipo original.

## Evidência
Workflow F02 usa a base auditada e a revisão candidata, mesmas fixtures de aplicação, seis larguras e navegação SPA; preserva logs mesmo com falhas. Consultar resultados e artefatos do SHA atual. Revisão anterior teve falha de navegação na coleta da base e de catraca/contrato textual, tratados incrementalmente. Nenhum resultado de revisão anterior equivale a aceite deste SHA.

## Bloqueios abertos
Ainda há apresentação compartilhada (carrinho, carrossel, imagens, zoom, seletores, controles e checkout) e estilos globais de tokens/primitivas/formulários/paleta. A separação completa administração/vitrine e a regra de rodapé único ainda não estão satisfeitas. Confirmar a ausência de contaminação SPA e equivalência visual no CI; revisar rotas de detalhes e personalizações.
Nenhuma mudança de schema, dados, permissões, estoque ou pagamentos. Sem merge, deploy ou F03.
