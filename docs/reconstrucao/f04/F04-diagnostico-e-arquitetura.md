# MISSÃO 01-F04 — Arquitetura administrativa definitiva (proposta)

**Etapa 01 · Diagnóstico e aprovação visual · 15/12/2026**

**Parecer do executor:** candidato para avaliação visual, não homologado para integração. Não houve implementação na aplicação. A aprovação do proprietário é pré-requisito para os lotes seguintes.

## 1. Baseline e preservação

- Repositório `novofacebookjeancarlos-lang/nova-katalu`.
- F02: PR #306, `46e0d20064c0cee31e7f4c74f89052ea6c9d0bcb`, nove workflows concluídos com sucesso verificados diretamente no GitHub.
- F03: PR #307, `8758e138af82f924ae7da1e13ade816b5f5b4ced`, preservado. Suspensão de novas alterações, sem fechar PR ou apagar artefatos.
- Main observada: `4e72b64a165ea6484db119f7ea2c3ae7b01309f4`.
- F04: `reconstrucao/f04-admin-platform`, criada exatamente a partir do SHA F02, não da F03.
- Escopo desta entrega: apenas documentação e protótipo autônomo; sem migrações, deploy, compras, mudanças no produto, permissões, dados ou plataforma antiga.

## 2. Auditoria do estado atual

Fonte: árvore GitHub da F02 e artefato audit-source 16866740480 da execução 49513752062. Foi analisado o inventário de todo `src/` com `scripts/ui-css-inventory.mjs` e inspecionados os pontos de composição, estilos, rotas e consumidores. O inventário anexado é textual e não prova que cada duplicação tem efeito simultâneo no navegador. A sessão autenticada real de cliente não foi usada; não há benchmark de performance real nesta etapa.

| Indicador | Resultado | Interpretação |
|---|---:|---|
| CSS sob src | 90 | 5.966 linhas no inventário |
| CSS de vitrine + checkout público (por caminho) | 31 | Excluir da F04 |
| CSS administrativo / compartilhado selecionado | 54 | 2.752 linhas; seleção por exclusão dos caminhos públicos, landing, legal, revenda, planos públicos e marca |
| Ocorrências `!important` | 22 | 15 linhas no inventário (uma linha pode conter várias ocorrências); 12 ocorrências nos 54 arquivos selecionados |
| Valores absolutos fora da escala do inventário | 102 | Global, não exclusivamente administrativo |
| Nomes de classe em mais de um arquivo | 58 | Candidatos a revisão, incluindo layouts isolados; não deletar por contagem |
| Prefixos aproximados | 92 | Regex do inventário, não 92 design systems |
| Candidatos sem ocorrência textual TS/TSX/HTML | 90 | Não comprovam CSS morto; verificar composição dinâmica e bibliotecas |

### Achados verificáveis e tratamento proposto

| ID | Evidência do código | Consequência | Destino |
|---|---|---|---|
| A01 | `src/ui/vitrina/admin-shell.tsx` tem `ka-breadcrumb` e `ka-mobile`; `src/components/merchant.tsx:104` monta `merchant-topbar` com identidade e vitrine | Barras empilhadas e repetição de contexto; shell único já existe | Compor identidade, breadcrumb, ações e menu num único AdminShell; `Merchant` entrega slots, sem alterar seu guard |
| A02 | `src/ui/vitrina/primitives.css:3-19` centraliza `vt-card`, `vt-button` e aliases `button`, `kat-action`, `access-submit`, `kd-primary`, `vt-primary`, `kat-outline`, `vt-secondary`; `management.css` e `access.css` voltam a definir ações específicas | Contratos visuais concorrentes de altura, peso e fundo | ActionButton e variantes semânticas; aliases migrados por consumidor, não uma camada adicional |
| A03 | `src/ui/vitrina/management.css:6-11` define `vt-list` e células; `primitives.css:34` contém `vt-table-scroll` e `vt-data-table`; produtos/estoque usam `vt-table` em `catalog-operations.css`, além de `src/styles/merchant-tables.css` e pedidos próprios | Diferentes densidades, cabeçalhos, estados e comportamento responsivo | DataTable, Toolbar, Pagination, EntityCell; visual comum, query e paginação atuais continuam no domínio |
| A04 | `src/ui/vitrina/dashboard.css:12-18`: `kd-panel`, `kd-empty`, `kd-status`; `primitives.css` contém Card/Panel, EmptyMessage e StatusBadge | Reimplementações semânticas; Control também consome kd-panel | Delegar `Metric`/dashboard a Panel, StatusBadge e EmptyMessage existentes, migrar Control posteriormente |
| A05 | `src/styles.css` define inputs globais 42px; `src/styles/merchant-tables.css` define globalmente 44px em labels/forms fora do seu @scope; `src/features/auth/access.css` define 44px e regras próprias | A ordem/especificidade pode mudar espaçamento e acabamento; global compartilha consumidores não administrativos | Criar contrato único Field/Input dentro da autoridade Vitrina, preservar limite de escopo F02; revisar regras globais em lote com prova de não atingir vitrine |
| A06 | `src/ui/vitrina/primitives.css:47-48` possui superfície de diálogo, `management.css:12-17` possui outra, `workspace-drawer.css` e Radix têm outros contratos | Variações legítimas de modal/drawer misturadas com duplicação de superfície | Uma superfície visual, dois padrões de interação (modal/drawer); conservar foco, portal e comportamento original |
| A07 | `src/styles/merchant-tables.css` usa `--kat-accent-tint` em hover/status e não existe declaração encontrada no src por busca textual | Declaração com var não resolvida pode ser descartada pelo navegador | Migrar consumidor para token canônico `--vt-blue-tint` após teste de estilo computado |
| A08 | `src/ui/vitrina/tokens.css` preserva incrementos legados 20/28/40/64px; `workspace.css` e `admin-shell.css` usam valores locais; `action-feedback.css` e `product-thumbnail.css` têm `!important` | Ritmo e especificidade irregulares | Escala nova 4/8/12/16/24/32/48; remover alias/important só após provar consumidor migrado. Dimensão de conteúdo não é espaçamento |
| A09 | `appearance.css` e `merchant-ai/workspace.css` contêm extensas composições próprias; AI usa `data-immersive` no shell | Editor e IA têm necessidades legítimas de workspace, mas não de um tema novo | Manter layout funcional específico, migrar controles/cabeçalhos para primitivas; preservar renderizador e `PrivatePreviewProvider` |
| A10 | `styles.css` e `primitives.css` já possuem limites `@scope ... to ([data-layout-boundary], [data-layout-bag], [data-zoom-owner])`; F02 tem estilos de rota e layout próprios | Alterações nos tokens globais podem vazar por herança mesmo com seletores limitados | Não mudar valores globais compartilhados sem prova; aplicar tokens administrativos no boundary administrativo e portais próprios. Exigir testes F02 estáticos, SPA e pixel antes/depois |

O inventário não constitui autorização para apagar arquivos. A prova de conflitos em execução será completada nos lotes de implementação através de snapshots de estilo computado, cadeia de regras, captures e comparação antes/depois. `AdminShell` já é a autoridade estrutural; não será substituído por novo shell.

## 3. Arquitetura proposta

```
src/styles.css                         entrada global existente; base mínima e escopo F02
  src/ui/vitrina/tokens.css              única autoridade de tokens; valores admin delimitados
  src/ui/vitrina/primitives.{tsx,css}    Card/Panel, ActionButton, Field, DataTable, StatusBadge
  src/ui/vitrina/admin-shell.{tsx,css}   único shell: rail, topbar, mobile, slots
  src/ui/vitrina/dashboard.{tsx,css}     composição de métricas, delega superfícies/estados
  src/ui/vitrina/action-feedback.*       notificação e mensagens únicas
  src/ui/vitrina/dialog.tsx              semântica de modal; drawer como variante da superfície
  src/ui/vitrina/workspace-*.{tsx,css}    padrões de composição; não duplicar tema
  src/components/merchant/**           lógica e composição de lojista
  src/features/**                     CSS local somente para layout próprio da feature
```

Usar tokens `--vt-*` existentes: neutros claros, acento azul único, estados semânticos, tipografia 12/14/16/20/24/32, espaçamento 4/8/12/16/24/32/48, cantos aproximadamente 8/12, sombra discreta. O protótipo usa 40px desktop / 44px mobile; manter hit targets de 44px no mobile e preferir 44px onde acessibilidade exigir. Fontes existentes devem ser reaproveitadas (DM Sans e fallback do sistema); no HTML independente utiliza-se fallback local, sem CDN. Não mudar fontes escolhidas para vitrines. Marca provisória do protótipo será substituída por BrandLink oficial na aplicação.

Uma só família de ActionButton (primary, secondary, quiet, danger, icon e busy), Field (rótulo, ajuda e erro), Table (seleção, status, paginação, filtros e estados), Card/Panel (superfície e header), Tabs, StatusBadge, Dialog/Drawer, ActionFeedback, EmptyMessage, LoadingState. Acrescentar somente variantes ainda ausentes aos arquivos de autoridade. Ícones Lucide atuais com 16/18/20/24 e um ícone por ação. Não duplicar regra de negócio em componente visual. Regra de escopo: feature define arranjo, não redefine aparência de componente central; componentes portados têm escopo explícito. Não aplicar seletor genérico a `form`, `button`, `input`, `table` em feature global; não inserir `!important` ou remover foco. Usar os testes e ratchet existentes, com dívida reduzida lote a lote, não alterada por conveniência.

### Navegação e usabilidade

Desktop: sidebar branca 236px, uma barra superior, largura útil e cabeçalhos compactos. Mobile: menu acessível e atalhos inferiores para Início, Produtos, Pedidos e Menu, ações primárias alcançáveis, duas colunas somente quando couber, tabelas com dados essenciais visíveis e detalhes acessíveis; não esconder informações críticas. Agrupamento do protótipo é uma proposta de apresentação; `navigation-model.ts`, `visibleGroups`, modo catálogo/loja, flags `isFeatureVisible`, guards e rotas reais permanecem fontes de autoridade. Nenhum item novo habilitado pela aparência; plano, financeiro, IA e integração só aparecem quando o contrato existente permite.

## 4. Proposta navegável

Abrir `prototipo.html` localmente no navegador; não precisa de servidor, conta, CDN, serviço ou credencial. Quatro telas de referência: visão geral, produtos, cadastro/edição de produto, pedidos. Menu desktop e mobile, atalhos, pesquisa, filtros, paginação, detalhes de pedido, validação de campos, cadastro/edição local e seleção local de arquivos de imagem. Dados sintéticos e alterações em memória; recarregar descarta alterações. Demais menus mostram explicitamente a etapa futura, não são telas concluídas. Gráfico, valores, notificações e marca do protótipo são ilustrativos; só implementar métricas existentes e dados autorizados, sem inventar série histórica, novas requisições ou alterar contratos. Não é um segundo design system do produto: HTML está fora de `src/` e não entra em build nem runtime. As capturas foram geradas pelo Chromium a partir do HTML; não são screenshots de produção.

Validação local: `test-prototype.py` (Playwright Chromium) insere o HTML em about:blank, devido a bloqueio de navegação file/loopback no ambiente; testa 4 telas em 375/390/768/1280/1440/1920, pesquisa, detalhes de pedido, paginação, cadastro simulado e menu mobile. 24/24 verificações de scrollWidth e seis jornadas completas; zero erros de página e zero requisições HTTP externas observadas. Não é teste da aplicação real, não cobre axe, Firefox/WebKit ou backend. As oito capturas (390 e 1440 de cada tela) estão no pacote de entrega.

## 5. Plano incremental após aprovação explícita

| Lote | Entrega | Gate específico |
|---|---|---|
| F04-A | AdminShell, tokens administrativos, PageHeading, ActionButton, Field, status e feedback | Comparação de shell em modos ativo/bloqueado, loja/catálogo, Control; foco/menu teclado, navegação SPA, isolamento de preview |
| F04-B | Dashboard, Produtos, cadastro/edição, variações, fotos, estoque, categorias | Mesmos hooks/RPCs, payloads e validação; CRUD sintético autorizado, upload simulado, paginação, estados vazio/erro/loading e mobile |
| F04-C | Pedidos, clientes, compras, importação | Status, filtros e ações existentes; contratos financeiros/estoque inalterados; teste de importação e regressão de fluxo |
| F04-D | Integrações, marketplaces, domínio, configurações, aparência | Não alterar conexão nem dados; editor real com preview isolada F02, persistência e publicação em ambiente sintético, não usar F03 |
| F04-E | Planos, assinaturas/licenças, financeiro, IA/carteira e conta/segurança | Fixtures de acesso permitido/negado, pagamentos pendentes/confirmados, erros; nenhuma mudança em direitos, valores, webhook ou saldo |
| F04-F | Control, login/cadastro, recuperação, confirmação, onboarding, contratação e assinatura | Reusar fundação; testes de sessão, roles, recuperação e checkout; sem mudar provedor ou regra |
| F04-G | Limpeza e homologação integral | Inventário final com justificativa de remoções, todos os workflows e matriz visual; revisão independente e autorização separada de merge/deploy |

Cada lote exige diff limitado ao domínio visual; regressão unitária, typecheck/build, ratchet, axe, teclado, foco, reduced motion, teste de erros, as seis larguras em Chromium e compatibilidade Firefox/WebKit; comparar rotas públicas e SPA com SHA F02 sem tolerância nova ou ocultação de overflow. Usar fixtures reproduzíveis existentes, registrar o SHA, screenshots e logs. Avaliar custo de render e requests contra baseline, sem prometer melhoria sem benchmark; não adicionar polling, dependência externa ou consultas para decorar dashboard. Em alterações intencionalmente visuais administrativas, comparar com proposta aprovada e invariantes de conteúdo; qualquer exceção do gate exige aprovação específica, não relaxamento geral. Preservar nove workflows existentes e execução integral no SHA de entrega de cada lote; não descartar falhas. O auditor deve verificar separadamente o diff, as evidências e as lacunas.

## 6. Gate de decisão do proprietário

Avaliar: identidade, densidade, navegação, leitura dos indicadores, lista de produtos, formulário e pedidos desktop/mobile. Aprovar ou solicitar refinamento desta proposta antes de qualquer alteração de aplicação. Esta etapa não solicita aprovação de merge/deploy. A fase de reconstrução não começou.
