# Nova Katálu

## Decisão operacional vigente — 22/12/2026

Por determinação do proprietário, alterações ordinárias de interface e loja devem ser publicadas diretamente pela main após edição, sem rodar baterias de testes, Playwright, auditorias visuais ou homologações automáticas como requisito de publicação. Não iniciar esses testes automaticamente nem aguardar seus resultados: executar apenas se o proprietário solicitar expressamente. Os workflows gerais correspondentes são exclusivamente manuais. Esta decisão substitui instruções históricas de QA visual, testes gerais e revisão completa a cada alteração. Preservar o workflow de publicação da main (compilação, segurança, compatibilidade, destino e saúde), validações de segurança e verificações específicas de alterações de cobrança, permissões, migrações e dados; não alterar validações runtime, estoque, frete ou pagamentos. Registrar com honestidade o que foi e não foi verificado, sem afirmar aprovação não executada.

## Fonte obrigatória

**Continuidade operacional vigente:** leia [docs/STATUS.md](docs/STATUS.md) primeiro. Ele contém o último release comprovado, decisões atuais do proprietário, tarefas encerradas, bloqueios e fila única de finalização. Não reinicie fases já concluídas por causa de troca de agente. Preserve os contratos e gates de segurança; se uma decisão histórica de execução conflitar com a continuidade atual, registre a divergência e siga a decisão mais recente comprovada do proprietário. Atualize o STATUS no mesmo PR de cada entrega.

Leia também [Plano de ação e execução](docs/plano-acao-execucao.md). Decisões vigentes para a v1: uma conta de lojista tem uma única loja; `paid_until` inclui o dia de vencimento no fuso de São Paulo; a criação da loja faz parte da jornada de cadastro/pré-configuração. As instruções históricas de múltiplas lojas são referência para evolução futura, não autorização para oferecer troca/criação de lojas no painel. A publicação em produção requer autorização do proprietário e os gates essenciais de release. Decisão operacional de 03/12/2026: após autorização de publicação, a suíte completa de regressão/Playwright é executada sob demanda, não em cada push. O release automático da main conserva typecheck, build, scanner de segredos, marcadores de schema, validação de destino e healthcheck. Alterações de cobrança, RLS e migrações continuam exigindo validação específica em ambiente seguro.


Antes de planejar ou alterar código, leia [Katálu 2.0 — Especificação de construção](docs/especificacao-katalu-2.md), incluindo as decisões de aplicação. Use-a junto das regras aqui. Em caso de conflito, registre a divergência antes de alterar um contrato em uso.

- Trabalhe na ordem da seção 18, começando por fundação e estrutura. A auditoria existente registra as capacidades já entregues e suas pendências.
- No plano e na revisão, cite os IDs aplicáveis. Para cada achado, indique arquivo, linha, severidade e correção.
- Organize por feature, com contratos públicos, rotas finas e migrações versionadas. Preserve o comportamento durante a reorganização.
- Antes de declarar conclusão, registre verificações executadas, resultado, ambiente e lacunas na auditoria. Consulte a seção 16 para os fluxos críticos e a seção 15 para os critérios de segurança.

## Skills obrigatórias

Antes de editar, abra o `SKILL.md` de cada skill aplicável em `.agents/skills/` e siga seu roteiro. Consulte a [tabela de skills por área](docs/skills.md#skills-por-área) para escolher os guias da tarefa e localizar a origem e a revisão. Use também `workers-best-practices` para configuração ou revisão de Workers. Se uma skill estiver indisponível ou entrar em conflito com uma regra do projeto, registre o motivo e a decisão. Na entrega, registre as skills usadas, as evidências, o estado e as pendências.

| Trabalho | Skills a consultar |
|---|---|
| Identidade visual e redesign | vitrina-design-system (autoridade única da reconstrução, Emenda 11) |
| Layout, fluxos e formulários | vitrina-design-system; frontend-design, ui-ux-pro-max e bencium-controlled-ux-designer apenas como técnicas subordinadas |
| Componentes e revisão da interface | composition-patterns, react-best-practices, web-design-guidelines |
| Segurança, segredos, webhooks, Cloudflare e revisão defensiva | cloudflare-security-audit |
| Banco, Auth, RPCs e RLS | supabase, supabase-postgres-best-practices |
| Assinatura SaaS | asaas-billing |
| Paridade funcional | migracao-katalu |
| Planejamento, erros e entrega | writing-plans, systematic-debugging ao investigar falhas, requesting-code-review e verification-before-completion |

## Emenda 12 — painel integrado do lojista

A [Emenda nº 12](docs/reconstrucao/EMENDA-12-LOJISTA-INTEGRAL.md) substitui a aprovação/publicação por tela. Reconstruir todos os destinos e estados do lojista em uma branch integrada, preservando #332/#335 e os contratos da fundação. Inter 400/500/600, rail 240 px, shell único e as 117 referências Flux. Validar em 360, 390, 768, 1024, 1358, 1440 e 1920 px. Sem aprovação visual intermediária; somente entrega conjunta após gates críticos e autorização final expressa. Não habilitar recursos standby, alterar Control, vitrines, checkout público, autenticação externa ou plataforma antiga. Nenhum merge/deploy autorizado nesta missão.

## Reconstrução da apresentação — Emenda 11

A autoridade visual da reconstrução é [o contrato da fundação integrada](docs/reconstrucao/F1-FUNDACAO-INTEGRADA.md), com valores exclusivamente em `src/ui/tokens.css`, componentes oficiais de `src/ui/index.ts` e skill `vitrina-design-system`. Esta branch contém proposta ainda sujeita à aprovação estética, homologação e autorização de publicação; não use a proposta para mudar telas de produção antes dessas decisões.

O CSS e os componentes de `src/ui/vitrina` continuam sendo compatibilidade **somente para telas não migradas**. As referências Remote/TailAdmin e demonstrações antigas são históricas, não concorrentes para novos componentes. Tailwind permanece até a Fase 7 para preservar o legado; não usar utilitários em componentes novos. Não criar novo tema, biblioteca ou shell paralelo.

O novo sistema tem ilhas `.ui-root`, tokens `--ui-*`, classes de primitivos `ui-`, padrões `pt-` e disposição de tela `sc-`; sem cor fixa, estilo inline visual, seletor por ID ou `!important`. Isolamento de loja e personalização `--shop-*` permanecem intactos; os layouts públicos são reservados à Fase 8. Provar compatibilidade de CSS legado, navegação SPA, modais, foco, contraste e largura em 360, 390, 768, 1024, 1440 e 1920 px.

Mobile first: branco/gelo, azul da marca, tipografia legível, controles de toque 44px, sombras discretas, hierarquia de ação e estados acessíveis. A paleta central muda apenas apresentação, nunca contratos, dados ou dimensões. Uma direção visual por aprovação do proprietário. Nenhuma exclusão sem comprovar consumidores literais e dinâmicos.

## Operação

Reavalie arquivos manuscritos acima de 300 linhas. Use dados fictícios e recursos dedicados da nova Katálu nas validações. Mantenha um checkout para a assinatura SaaS e concentre a troca de provedor na integração de cobrança. Registre a paridade e as evidências na matriz do projeto.

## Verificação de interface

Nas telas ainda não migradas, preserve o formulário, os gaps e a geometria legados já homologados. Para código novo, usar Field, Button, DataList e demais componentes de `src/ui/index.ts`, somente dentro da ilha isolada. Execute testes direcionados durante o desenvolvimento; na conclusão da missão, execute o workflow integral de reconstrução visual e os gates críticos. Evidências são screenshots reais, axe WCAG AA, teclado, foco, áreas de toque, overflow e estados, além de typecheck, testes e build. Classificar somente as cinco falhas conhecidas por assinatura exata e evidência da Emenda 10; qualquer falha desconhecida ou crítica bloqueia. A classificação não altera as asserções originais.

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
É proibido apresentar ações principais (salvar, criar, publicar, confirmar, avançar, pagar) como texto solto, botão transparente ou controle indistinguível do fundo. Utilize Button de src/ui/index.ts para código novo; ActionButton de src/ui/vitrina/primitives.tsx permanece apenas nos consumidores legados ainda não migrados. Use variante explícita; secundários têm superfície e contorno visíveis, destrutivos têm tratamento de perigo e confirmação quando necessária. Navegação, abas e links de conteúdo podem ser discretos se claramente reconhecíveis. Não use componente de animação isolado como estilo de botão. Títulos, descrições e instruções precisam de hierarquia, espaçamento e tipografia secundária; estados operacionais usam InlineStatus ou componente semântico equivalente. Aplicar a toda interface nova ou alterada (lojista, Control, auth, checkout e vitrine, preservando identidade pública). Exigir evidência de CSS computado, contraste WCAG AA, foco, área de toque 44px para ações principais, screenshots de conteúdo preenchido e revisão humana; não aceitar apenas existência de elementos. Gate visual do editor registrado em tests/ui-panel-layout.cjs. Corrigir origem e não adicionar cascatas de remendos.

## Regra permanente — autoridade única de CSS, UX e espaçamento

- `src/styles.css` é **a única folha global referenciada pela rota raiz**; importar nela as folhas globais necessárias uma única vez. Não adicionar múltiplos links `rel="stylesheet"` à `__root`, nem importar `primitives.css` novamente dentro dos componentes.
- `src/ui/tokens.css` é a única autoridade do novo sistema, com `--ui-*`. `src/ui/vitrina/tokens.css` é compatibilidade congelada de `--vt-*`, não autoridade para novo código. A paleta de cada loja continua independente. Não criar tema concorrente.
- Nos consumidores legados, `Panel` de `src/ui/vitrina/primitives.tsx` aplica `vt-panel` e **gap entre todos os filhos**. Fluxos que usem cards devem preservar o ritmo vertical, não empilhar regras de `margin-top` improvisadas. Status `InlineStatus` já possui ícone próprio; não inserir um segundo.
- CSS específico das features permanece em arquivos separados, **com escopo local**, sem resets globais. As vitrines de cliente mantêm `--shop-*` e layouts próprios; uma folha gigante não é objetivo nem autorização para remover personalização.
- Não exibir códigos internos de ofertas, status do provedor, SQL, nomes técnicos ou identificadores ao comprador: usar rótulos de apresentação em português; valores e direitos continuam vindos do servidor.
- Todo PR que toque CSS ou TSX precisa passar `.github/workflows/visual-authority-gate.yml` (testes de estrutura, typecheck/build e Chromium medindo **gaps reais de no mínimo 12px** entre ações, títulos e conteúdo; 390, 768, 1440 e 1920px). A matriz rende o painel real preenchido, Control e checkout; screenshots e auditoria de contraste são complementares, não substituídos por regex.
- O PR não pode ser integrado com gate crítico ou regressão nova. Para os cinco erros preexistentes formalmente aceitos pela Emenda 10, o parecer consolidado exige assinatura exata e preserva a reprovação original; mudanças relacionadas exigem nova reprodução direcionada. Não afirmar que todas as telas foram verificadas sem evidência de cada rota/estado. A empresa não deve precisar descobrir manualmente títulos colados a botões ou ícones duplicados depois de cada alteração.

Referência técnica: [autoridade visual da Katáluu](docs/fundacao/eva/ui-css-authority.md).

## Referência visual oficial — Dashboard Flux

Desktop: reproduzir as regiões equivalentes de `overview/dashboard.jpg` (1358 × 1416; SHA-256 `693a2d32944b701c6ae57156e454c1c45ed32dbe51071163987f4b4c6c163c9b`). Índice oficial: https://github.com/novofacebookjeancarlos-lang/nova-katalu/blob/referencias/flux-dashboard/docs/referencias/flux/INDICE.md. Originais recebidos no ZIP do proprietário, fora do bundle; não substituir por mockup. Mobile: navegação flutuante e bottom sheet, ergonomia de aplicativo nativo. Usar apenas dados atuais da Katálu, sem funções fictícias. Comparação regional original/implementação e seis larguras obrigatórias antes de aprovação; sem publicar Dashboard sem autorização expressa.
