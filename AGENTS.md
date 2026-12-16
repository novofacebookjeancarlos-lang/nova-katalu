# Nova Katálu

## Fonte obrigatória

**Continuidade operacional vigente:** leia [docs/STATUS.md](docs/STATUS.md) primeiro. Ele contém o último release comprovado, decisões atuais do proprietário, tarefas encerradas, bloqueios e fila única de finalização. Não reinicie fases já concluídas por causa de troca de agente. Preserve os contratos e gates de segurança; se uma decisão histórica de execução conflitar com a continuidade atual, registre a divergência e siga a decisão mais recente comprovada do proprietário. Atualize o STATUS no mesmo PR de cada entrega.

Leia também [Plano de ação e execução](docs/plano-acao-execucao.md). Decisões vigentes para a v1: uma conta de lojista tem uma única loja; `paid_until` inclui o dia de vencimento no fuso de São Paulo; a criação da loja faz parte da jornada de cadastro/pré-configuração. As instruções históricas de múltiplas lojas são referência para evolução futura, não autorização para oferecer troca/criação de lojas no painel. A publicação em produção requer autorização do proprietário e os gates essenciais de release. Decisão operacional de 03/12/2026: após autorização de publicação, a suíte completa de regressão/Playwright é executada sob demanda, não em cada push. O release automático da main conserva typecheck, build, scanner de segredos, marcadores de schema, validação de destino e healthcheck. Alterações de cobrança, RLS e migrações continuam exigindo validação específica em ambiente seguro.


Antes de planejar ou alterar código, leia [Katálu 2.0 — Especificação de construção](docs/especificacao-katalu-2.md), incluindo as decisões de aplicação. Use-a junto das regras aqui. Em caso de conflito, registre a divergência antes de alterar um contrato em uso.

- Trabalhe na ordem da seção 18, começando por fundação e estrutura. A auditoria existente registra as capacidades já entregues e suas pendências.
- No plano e na revisão, cite os IDs aplicáveis. Para cada achado, indique arquivo, linha, severidade e correção.
- Organize por feature, com contratos públicos, rotas finas e migrações versionadas. Preserve o comportamento durante a reorganização.
- Antes de declarar conclusão, registre verificações executadas, resultado, ambiente e lacunas na auditoria. Consulte a seção 16 para os fluxos críticos e a seção 15 para os critérios de segurança.

## Referência oficial Flux — reconstrução administrativa

**Decisão posterior do proprietário (15/12/2026):** para a futura reconstrução administrativa desktop, a referência obrigatória é o Flux Dashboard, registrada na branch `referencias/flux-dashboard`, em [`docs/referencias/flux`](https://github.com/novofacebookjeancarlos-lang/nova-katalu/tree/referencias/flux-dashboard/docs/referencias/flux) ([índice](https://github.com/novofacebookjeancarlos-lang/nova-katalu/blob/referencias/flux-dashboard/docs/referencias/flux/INDICE.md)). O registro do material está criado; conferir no README o estado de transferência dos JPEGs antes de qualquer comparação. Não iniciar missão enquanto os originais necessários não estiverem acessíveis e o Coordenador não fornecer a especificação da tela.

Esta decisão prevalece **somente quanto à aparência administrativa futura** sobre instruções antigas de Remote/TailAdmin e paletas provisórias. Reproduzir o Flux fielmente no desktop, adaptando somente conteúdo, marca e funcionalidades necessárias. No mobile usar experiência nativa premium inspirada na Apple, com menu inferior flutuante, indicador animado, bottom sheets, ergonomia e microinterações acessíveis. Utilizar o Design System centralizado; preservar os contratos, a segurança, as funcionalidades e a identidade das lojas públicas. Toda entrega visual deve incluir captura real, comparação lado a lado com a referência original e análise das diferenças por região equivalente. Nunca incluir as capturas em src/, public/, build, bundle ou arquivos servidos. Não mesclar a branch de referências na main; futuras branches de implementação recebem apenas a orientação textual, apontando para o material verificado.

## Skills obrigatórias

Antes de editar, abra o `SKILL.md` de cada skill aplicável em `.agents/skills/` e siga seu roteiro. Consulte a [tabela de skills por área](docs/skills.md#skills-por-área) para escolher os guias da tarefa e localizar a origem e a revisão. Use também `workers-best-practices` para configuração ou revisão de Workers. Se uma skill estiver indisponível ou entrar em conflito com uma regra do projeto, registre o motivo e a decisão. Na entrega, registre as skills usadas, as evidências, o estado e as pendências.

| Trabalho | Skills a consultar |
|---|---|
| Identidade visual e redesign | vitrina-design-system (Flux obrigatório para reconstrução administrativa futura; Remote apenas histórico/legado) |
| Layout, fluxos e formulários | vitrina-design-system, frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer |
| Componentes e revisão da interface | composition-patterns, react-best-practices, web-design-guidelines |
| Segurança, segredos, webhooks, Cloudflare e revisão defensiva | cloudflare-security-audit |
| Banco, Auth, RPCs e RLS | supabase, supabase-postgres-best-practices |
| Assinatura SaaS | asaas-billing |
| Paridade funcional | migracao-katalu |
| Planejamento, erros e entrega | writing-plans, systematic-debugging ao investigar falhas, requesting-code-review e verification-before-completion |

## Reconstrução da apresentação

No frontend reconstruído, use os componentes e tokens de `src/ui/vitrina`. A implementação rejeitada serve apenas para levantar regras, dados e contratos. Remova arquivos visuais substituídos quando a paridade for verificada. As referências da Remote orientam princípios de composição; a Vitrina tem composição e identidade próprias.

Inclua navegação por teclado e estados de carregamento, vazio e erro. Na homologação visual agrupada, registre a evidência na matriz e verifique 390, 768, 1440 e 1920 px. Preserve isolamento entre lojas e autorização do Control durante a substituição.

## Direção visual

A referência visual histórica das telas legadas é o fluxo Remote documentado em `.agents/skills/vitrina-design-system/SKILL.md`. Ela não constitui autoridade estética para a futura reconstrução administrativa Flux; os tokens abaixo descrevem a direção legada. A referência do legado permanece funcional, não visual. Landing page por último. Não alterar Katálu original.

Reconstrua o UX do painel do lojista do zero. Use a auditoria do legado como referência funcional. Substitua as telas antigas por etapas à medida que os fluxos novos estiverem disponíveis. Preserve os dados e os contratos usados pela vitrine durante essa troca.

| Uso | Cor |
|---|---|
| Fundo geral gelo | #F7F8FA |
| Superfície e formulários | #FFFFFF |
| Texto principal | #1F2937 |
| Texto secundário | #475569 |
| Divisórias decorativas | #E2E8F0 |
| Contorno de controles | #64748B |
| Ação principal e foco | #245EDB |
| Sucesso | #166534 |
| Atenção | #92400E |
| Erro | #B91C1C |

Centralize as cores em tokens. Use tipografia de sistema (`system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`), texto base de 16 px e entrelinha 1,5. Use estados com texto ou ícone além da cor, foco visível e contraste WCAG AA. Revise desktop e celular com Playwright e axe-core quando validar a interface. Use a Katálu do ZIP como referência visual de navegação, densidade, tabelas e ícones Lucide. A paleta deve continuar centralizada em tokens.

## Operação

Reavalie arquivos manuscritos acima de 300 linhas. Use dados fictícios e recursos dedicados da nova Katálu nas validações. Mantenha um checkout para a assinatura SaaS e concentre a troca de provedor na integração de cobrança. Registre a paridade e as evidências na matriz do projeto.

## Verificação de interface

Use o padrão de campos compartilhado em `src/styles.css`. Em formulários com mais de uma coluna, use `form-grid` e verifique a quebra em telas pequenas. Na homologação visual agrupada, execute `npm run check:ui` com Chromium do Playwright instalado (`npx playwright install chromium`). O comando verifica navegação, acessibilidade, largura dos campos e ausência de rolagem horizontal na página em 1440 e 390 px. Para telas ou estados adicionais, registre também a verificação específica no navegador e na matriz do projeto.

## Tipografia da vitrine pública

A vitrine pública usa os pares hospedados no projeto em `src/features/storefront/config/identity.ts`. As fontes são servidas com `font-display: swap`. A recomendação de tipografia de sistema continua para as demais áreas.

## Regra permanente — campos numéricos
Todo campo numérico editável deve aceitar apagar todos os caracteres e permanecer vazio durante a edição. Valores sugeridos ficam em placeholder, não como dígitos obrigatórios. Não usar Number(raw)||0, Number(raw)||1 ou clamps que convertam string vazia em valor ao digitar. Separar texto de edição de valor efetivo para cálculo, validar no salvamento/adição, preservar zero real quando explicitamente informado e manter limites de estoque e financeiros. Testar apagar com Backspace, selecionar tudo, colar e redigitar. Campos obrigatórios vazios não podem ser enviados como zero implícito.

## Regra permanente — feedback de operações e formulários
No Control, painel do lojista, autenticação e vitrine pública, toda ação assíncrona deve informar sucesso somente após confirmação do servidor, ou erro acionável sem expor detalhes internos. Use `useActionNotification` ou `ActionFeedback` de `src/ui/vitrina/action-feedback.tsx` para notificações globais fixas no topo; não dependa de avisos no fim da página. Validações de formulário devem destacar o campo, exibir mensagem junto dele com `aria-invalid` e `aria-describedby`, informar como corrigir, preservar dados preenchidos e remover o erro quando corrigido. Não inventar dígitos do CEP. Botões ocupados devem indicar progresso e evitar envio duplicado. Auditar fluxos existentes página por página; a presença do provider global não comprova a migração de cada ação.

## Diretriz permanente do fundador — UI/UX
Todas as missões que alterem interfaces devem cumprir [a diretriz e gates de qualidade visual](docs/fundacao/eva/ui-ux-foundation.md). Testes automatizados não substituem screenshots reais em 390/768/1440 e revisão humana; preservar escopo dos agentes.

## Diretriz permanente do fundador — arquitetura sustentável (ARQ-01 a ARQ-10)
A árvore completa é revisada, inclusive código anterior à mudança. Execute `node scripts/fundacao/structural-audit.mjs eva-structure.json` com o TypeScript do lockfile, além de check, testes, build e gates de segurança. Arquivos manuscritos >300 linhas, funções >50 linhas ou complexidade >15 exigem revisão obrigatória, com SHA256 do conteúdo, responsável revisor independente, justificativa, ticket e prazo em `docs/fundacao/eva/architecture-reviews.json`. Nenhuma exceção presumida; arquivos gerados identificados e SQL transacional têm revisão separada. Não comprimir linhas, mover código mecanicamente ou repartir arquivos para maquiar métricas. Ciclos de dependência runtime bloqueiam; imports cruzados, rotas com efeitos, duplicação de código/CSS, componentes mortos e candidatos a remoção exigem triagem documentada. Usar domínio, contratos, componentes e tokens compartilhados, uma autoridade de negócio por assunto. Manter matriz de sucessão/compatibilidade, dependências e condições de remoção; não apagar fallback, recuperação ou adaptador enquanto não houver evidência de paridade, rollback e ausência de consumidores. Revisar UX em 390/768/1440/1920 e exigir aprovação humana, não apenas axe. Nenhum merge/deploy sem autorização explícita do coordenador e gates do SHA efetivamente homologado.

## Regra permanente do fundador — ações visíveis e hierarquia (UI-ACTION-01)
É proibido apresentar ações principais (salvar, criar, publicar, confirmar, avançar, pagar) como texto solto, botão transparente ou controle indistinguível do fundo. Utilize ActionButton de src/ui/vitrina/primitives.tsx com variante explícita; secundários têm superfície e contorno visíveis, destrutivos têm tratamento de perigo e confirmação quando necessária. Navegação, abas e links de conteúdo podem ser discretos se claramente reconhecíveis. Não use componente de animação isolado como estilo de botão. Títulos, descrições e instruções precisam de hierarquia, espaçamento e tipografia secundária; estados operacionais usam InlineStatus ou componente semântico equivalente. Aplicar a toda interface nova ou alterada (lojista, Control, auth, checkout e vitrine, preservando identidade pública). Exigir evidência de CSS computado, contraste WCAG AA, foco, área de toque 44px para ações principais, screenshots de conteúdo preenchido e revisão humana; não aceitar apenas existência de elementos. Gate visual do editor registrado em tests/ui-panel-layout.cjs. Corrigir origem e não adicionar cascatas de remendos.

## Regra permanente — autoridade única de CSS, UX e espaçamento

- `src/styles.css` é **a única folha global referenciada pela rota raiz**; importar nela as folhas globais necessárias uma única vez. Não adicionar múltiplos links `rel="stylesheet"` à `__root`, nem importar `primitives.css` novamente dentro dos componentes.
- `src/ui/vitrina/tokens.css` é a única autoridade para valores visuais `--vt-*`, principalmente cores, tipografia, bordas e escala `--vt-space-*`. Não criar um novo tema paralelo, variáveis globais duplicadas nem novas escalas arbitrárias nas features.
- `Panel` de `src/ui/vitrina/primitives.tsx` aplica `vt-panel` e **gap entre todos os filhos**. Fluxos que usem cards devem preservar o ritmo vertical, não empilhar regras de `margin-top` improvisadas. Status `InlineStatus` já possui ícone próprio; não inserir um segundo.
- CSS específico das features permanece em arquivos separados, **com escopo local**, sem resets globais. As vitrines de cliente mantêm `--shop-*` e layouts próprios; uma folha gigante não é objetivo nem autorização para remover personalização.
- Não exibir códigos internos de ofertas, status do provedor, SQL, nomes técnicos ou identificadores ao comprador: usar rótulos de apresentação em português; valores e direitos continuam vindos do servidor.
- Todo PR que toque CSS ou TSX precisa passar `.github/workflows/visual-authority-gate.yml` (testes de estrutura, typecheck/build e Chromium medindo **gaps reais de no mínimo 12px** entre ações, títulos e conteúdo; 390, 768, 1440 e 1920px). A matriz rende o painel real preenchido, Control e checkout; screenshots e auditoria de contraste são complementares, não substituídos por regex.
- O PR não pode ser integrado se o gate visual ou os testes existentes falharem. Não afirmar que todas as telas foram verificadas sem evidência de cada rota/estado. A empresa não deve precisar descobrir manualmente títulos colados a botões ou ícones duplicados depois de cada alteração.

Referência técnica: [autoridade visual da Katáluu](docs/fundacao/eva/ui-css-authority.md).
