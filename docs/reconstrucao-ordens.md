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

## Etapa 1 — painel do lojista

Pedidos é a referência aprovada. O Control e as páginas públicas entram após o fechamento desta etapa. Os estados a seguir representam a cobertura da reconstrução e da validação, inclusive quando uma tela já tem uma implementação anterior.

| Área | Nesta revisão | Validação pendente para aceite integral |
|---|---|---|
| Visão geral e dashboard | Gráfico e controle de período já incorporados. | Paridade completa da operação em ambiente autenticado de homologação. |
| Sidebar, menus e cabeçalho | Menu móvel com foco, Escape e retorno ao acionador. Destaque discreto no menu do lojista. | Atalhos e ações da conta em homologação. |
| Produtos | Visibilidade animada, busca por código, menu por linha, skeleton e tabela compacta no celular. | Múltiplas páginas e catálogo real. |
| Cadastro e edição | Indicador animado nas etapas do editor existente. | Cadastro e persistência com Supabase dedicado e mídia real. |
| Variações, cores, tamanhos e imagens | Drawer, busca, seleção animada, upload por arraste e grade de fotos. | Teste da revisão atual e upload real. |
| Categorias | Menu por linha e painel lateral ou folha inferior para criar, editar e excluir. | Validação de gravação, exclusão e restrições de vínculo. |
| Estoque | Filtro de disponibilidade e painel de movimentação. | Entrada e saída reais, histórico e falhas de sincronização. |
| Importação | Área de soltar arquivo com alternativa por teclado, verificação e resumo em duas colunas. | Importação válida com fotos em homologação. |
| Clientes e histórico | Menu, skeleton, painel de edição, histórico dos pedidos vinculados carregados e confirmação de exclusão. | Gravação, exclusão e exportação em homologação. |
| Financeiro e faturamento | Filtros animados, skeleton, edição de despesas e confirmação de pagamento ou reabertura. | Gravação de despesas e conciliação em homologação. |
| Catálogo, Loja Virtual e personalização | Shell e superfícies reconstruídos, seleção animada de abas e layouts. | Configurações de loja, layout, banners, logo e identidade. |
| Pagamentos, entrega, retirada e taxas | Seções reorganizadas, switches corrigidos, frete com lista e drawer. | Configuração e resultado no checkout. |
| Integrações | Cards, estados de consulta, confirmação de desconexão. | Conectar, desconectar e mensagens em sandbox. |
| Minha conta | Skeleton e feedback animado; formulário existente preservado. | Alteração de e-mail e senha com confirmação. |
| Meu plano e assinatura | Loading, cards, Pix e ações animadas; apresentação ainda parcial. | Faturas, estado e checkout de teste. |
| Prévia da vitrine | Seletor de dispositivo animado, sacola em modo simulado. | Identidade, layout, navegação e modos de tela. |
| Publicação | Pendente. | Suíte ampla, homologação e Worker efetivamente atualizado. |

A base do menu de ações é [Radix Dropdown Menu](https://github.com/radix-ui/primitives/tree/main/packages/react/dropdown-menu), instalada como pacote MIT e usada por Produtos e Categorias com portal e teclado. A navegação móvel e os painéis de catálogo usam [Radix Dialog](https://github.com/radix-ui/primitives/tree/main/packages/react/dialog). As animações de seleção reutilizam a adaptação de Motion Primitives descrita acima.

## Continuidade — configurações e personalização
Reconstruídos shell de configurações, superfícies de personalização, seleção de abas com AnimatedBackground (Motion Primitives), controles de dispositivo e movimento das opções e banners com Motion. Pagamentos, entrega, contatos e políticas reorganizados em superfícies responsivas; corrigido seletor duplicado que ocultava o thumb dos switches. Feedback de publicação depende do retorno booleano da operação existente (sem sucesso falso). Nenhuma alteração de banco, cobrança, roteamento ou vitrine pública. Mantidos os contratos de formulário e as cinco opções de layout. Validação desta revisão pendente: ambiente de execução local sem acesso ao GitHub por git/DNS, CI ainda não confirmado. Não promover para produção antes do build e testes.

## Continuidade — integrações, frete, conta, plano e prévia
Integrações reorganizadas em cards com skeleton, erro de consulta e confirmação de desconexão no WorkspaceDrawer; allowlist OAuth e endpoints preservados. Frete da loja virtual: formulário de origem, lista pesquisável e edição de dimensões no drawer, mantendo RPCs e gravações existentes. Prévia com controles animados e sacola de simulação (sem pedidos reais). Minha conta e assinatura adotam skeletons, RippleButton, Motion e feedback existente; confirmação Pix continua dependendo da resposta do servidor. Cobertura visual parcial destas duas últimas áreas, sem alterar Asaas ou autenticação. Testes integrados e homologação ainda pendentes.

## Continuidade — variações e mídia
Seletor de tamanho, cor e atributo personalizado agora utiliza o WorkspaceDrawer (Radix) e botões Motion com pesquisa e contador de selecionados. Combinações, estoque em lote, preço, SKU, fotos e contratos existentes preservados. MediaField ganhou drag-and-drop, validação do limite já existente, progresso por arquivo efetivamente enviado, aviso de envio parcial e tratamento de erro. Grade de fotos animada com reordenação de capa e remoção. O limite atual de fotos e a API de mídia não foram alterados. Testes de upload real e homologação pendentes.

## Testes da continuidade
Roteiro ui-orders ampliado em 390/1440 para upload interceptado, troca de capa, busca/seleção de cor, geração de combinações, navegação de abas por teclado, gravação da taxa, falha e sucesso de publicação e troca de dispositivo. API interceptada; nenhum dado de produção ou pagamento real. Ação de publicação protegida contra duplicação durante troca de abas. O CI do primeiro commit da continuidade (78d8a7c) passou typecheck, arquitetura, testes unitários e build, mas foi cancelado nos testes de navegador pela concorrência de commits. Não transferir esse resultado para o HEAD atual.

## Gate de homologação
A branch redesign/order-workspace entra na condição do workflow existente de homologação, que exige checks e secrets aprovados e usa o Worker separado vitrina-homologacao, sem promover main. Evidências de ui-orders serão anexadas ao artefato de CI. A main também recebeu mudanças independentes em Control e banco (compare com 004fc32); foram preservadas, não alteradas nesta continuação. A suíte ampla da main falhou no axe de acesso (run 46956372845). A animação de entrada do formulário passa a manter opacidade do texto, com movimento preservado; o teste aguarda fontes/estabilização e registra os seletores exatos se houver violação. Isso é uma tentativa de correção, não um resultado homologado. Não se avançou para o Control enquanto a etapa 1 ainda depende de validação integrada.
