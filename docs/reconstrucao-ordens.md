# Reconstrução da interface Katálu

Base de comparação: main em `400d558`. Evidência usa a rota do lojista com dados fictícios e respostas Supabase interceptadas pelo Playwright. PED-01 a PED-07 e DAD-06 continuam cobertos pelos testes de banco existentes. A alteração é na apresentação. A confirmação e o cancelamento usam as RPCs existentes, que recebem o ID da loja e do pedido.

## Componentes incorporados

| Componente e fonte | Licença e dependências | Código em uso |
|---|---|---|
| [Radix Dialog](https://github.com/radix-ui/primitives/blob/main/packages/react/dialog/src/dialog.tsx) | MIT. @radix-ui/react-dialog 1.3.1 e seus primitivos de portal, foco, presença e camada de descarte. | `src/features/orders/order-drawer.tsx` usa Root, Portal, Overlay, Content, Title e Description. O Radix executa o isolamento modal e a contenção de foco. |
| [Motion AnimatePresence](https://github.com/motiondivision/motion/blob/main/packages/framer-motion/src/components/AnimatePresence/index.tsx) | MIT. motion 14.14.0, React e React DOM. | `order-drawer.tsx` usa presença e spring para a entrada e a saída. `order-details.tsx` usa transição entre etapas, pathLength para o checkmark e movimento reduzido. |
| [TanStack Table](https://github.com/TanStack/table/blob/v8.21.3/packages/react-table/src/index.tsx) | MIT. @tanstack/react-table 8.21.3, @tanstack/table-core e React. | `merchant-orders.tsx` usa createColumnHelper, useReactTable, flexRender e os modelos de ordenação e paginação. |

Os pacotes acima são executados pela interface e têm versões resolvidas no lockfile. A composição de Pedidos usa os tokens da Katálu e substitui a marcação e a folha de estilos dessa tela.

## Referências consultadas para o diálogo

| Referência | Aplicação avaliada |
|---|---|
| [Radix Dialog](https://www.radix-ui.com/primitives/docs/components/dialog) | Portal, foco, fechamento pelo teclado e composição com presença. |
| [Radix Alert Dialog](https://www.radix-ui.com/primitives/docs/components/alert-dialog) | Ação sensível e foco inicial conservador. |
| [Base UI Dialog](https://base-ui.com/react/components/dialog) | Modal com conteúdo rolável e ações persistentes. |
| [React Aria Modal](https://react-aria.adobe.com/Modal) | Modal acessível e redução de movimento. |
| [Vaul](https://github.com/emilkowalski/vaul) | Folha móvel e entrada a partir da borda inferior. |
| [shadcn Dialog Radix](https://ui.shadcn.com/docs/components/radix/dialog) | Composição por cabeçalho, conteúdo e rodapé. |
| [shadcn Alert Dialog](https://ui.shadcn.com/docs/components/radix/alert-dialog) | Separação da confirmação e do gesto que a inicia. |
| [shadcn Drawer](https://ui.shadcn.com/docs/components/aria/drawer) | Layout adaptável para viewport estreita. |
| [Animate UI Dialog](https://animate-ui.com/docs/primitives/radix-ui/dialog) | Uso de Motion para entrada e saída de um primitivo acessível. |
| [Motion Primitives Dialog](https://motion-primitives.com/docs/dialog) | Abertura e saída configuráveis. |
| [Motion Primitives Morphing Dialog](https://motion-primitives.com/docs/morphing-dialog) | Continuidade espacial entre acionador e painel. |

## Checklist de telas

- [x] Pedidos. Nova tabela, ordenação, paginação, busca, filtro por status/canal, skeleton, detalhes, revisão, erro, estado ocupado, recibo e retorno à lista.
- [ ] Página inicial comercial, rolagem e carrosséis.
- [ ] Login, cadastro, recuperação de senha e onboarding.
- [ ] Dashboard do lojista, navegação, cabeçalho e atalhos.
- [ ] Produtos, cadastro e edição, categorias e estoque.
- [ ] Clientes.
- [ ] Financeiro e contas a pagar.
- [ ] Configurações e personalização.
- [ ] Assinaturas e Minha conta.
- [ ] Control administrativo.
- [ ] Catálogos, páginas de produto, sacola e fechamento de pedidos, com validação da identidade dos cinco layouts.
- [ ] Notificações e componentes transversais nas demais telas.
- [ ] Homologação integrada, promoção e conferência do Worker em produção.

## Verificação

`node tests/ui-orders.cjs` executa a rota autenticada localmente. A flag `ORDER_EVIDENCE` recebe uma pasta para capturas e quadros de gravação. A confirmação usa uma resposta de falha e uma de sucesso, com delay para verificar o estado ocupado. O roteiro verifica foco, Escape, erro, recibo e atualização da linha.

## Revisão de composição e movimento

Pedidos e Visão geral agora usam superfícies claras, bordas discretas e azul nas ações ou séries do gráfico. O painel de pedido se ajusta ao conteúdo no desktop e continua ancorado à base no celular. Os filtros de status ficam na mesma superfície da busca e da tabela.

| Código de origem | Aplicação | Licença e dependências |
|---|---|---|
| [Motion Primitives — AnimatedBackground](https://github.com/ibelick/motion-primitives/blob/main/components/core/animated-background.tsx) | `src/ui/vitrina/motion/animated-background.tsx` adapta a composição por filhos e o fundo de seleção animado com `layoutId`. Consumido nos filtros de Pedidos e nos períodos do gráfico. | [MIT](third-party/motion-primitives-LICENSE.md), React e Motion. |
| [Magic UI — Number Ticker](https://magicui.design/docs/components/number-ticker) | `src/ui/vitrina/motion/number-ticker.tsx` adapta valor animado, mola e atualização em tela para moeda BRL no faturamento. | [MIT](third-party/magic-ui-LICENSE.md), React e Motion. |

- [x] Visão geral do lojista. Bloco de faturamento, períodos com fundo animado e valor em BRL.
- [x] Pedidos. Cabeçalho sem faixa azul, controles agrupados e painel de detalhes que acompanha a altura do conteúdo.
- [ ] Componentes de React Bits, Animate UI e 21st.dev nas próximas superfícies, após seleção e confirmação de licença da implementação.
