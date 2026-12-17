# STATUS — Nova Katáluu

## 17/12/2026 — comparação independente dos gates e Semgrep

- Oito ocorrências de Semgrep classificadas por regra, caminho, linha e blob em docs/fundacao/eva/pr355-security-triage.md. Sete SQL idênticas à main, uma escrita de artefato introduzida pela auditoria com destino agora restrito e sem sobrescrita. Nenhuma alteração no registro de aprovações. Novo job baseline-comparison mede os dois SHAs em checkouts separados com a mesma versão do Node e produz TAP, divergências por nome e diagnóstico, orçamento CSS bruto e respectivos códigos de saída. Gates originais intactos; sem merge/deploy.

## 17/12/2026 — ordem de camadas e autoridade do shell

- Captura 1440 do artefato 17111255369, SHA 2652897a: header, rail e main empilhados; rail intercepta ações. O pós-processador declarava a ordem canônica somente nas folhas legadas, enquanto os chunks CSS novos podem chegar primeiro. Declarar a mesma ordem em cada folha da fundação sem reescrever seletores, tokens ou regras; reset crítico primeiro no lojista. Acrescentar teste de idempotência e preservação das regras legadas, geometria do rail e navegação SPA desktop. Preservar o Control e todos os layouts públicos; validação do novo SHA necessária.

## 17/12/2026 — PR #355, correção de regressões observadas na matriz

- Logs dos jobs 154268928331 e 154268927968: suporte de desktop interceptava o botão Pedidos no mobile, e ações de produto/cliente perdiam visibilidade após rolagem; categorias e subcategorias têm ações homônimas. Wrapper responsivo fora do reset da fundação para suporte desktop, reposicionamento do popover nativo ao rolar/redimensionar, escopo semântico da ação de edição/exclusão no grupo correto. Manter Escape, light dismiss, foco, persistência e validações de autorização. Não alterar Control, checkout, SQL ou renderizadores públicos. Validação obrigatória no novo SHA.

## 17/12/2026 — retirada de dependências comprovadas de upload e frete

- Evidência do artefato oficial `17108204449` (SHA a58cbfa334a3015f999ee25287845ba6dbe17055): oito consumidores de MediaField, todos exclusivos do painel e usando foundation. Remoção do ramo visual antigo e do CSS de upload; todos os consumidores usam a apresentação já aprovada. Fluxo de upload, formatos, limites, progresso e callbacks preservados. Frete importa diretamente o hook sem CSS. `merchant-tables.css`: remover somente bloco de seletores antigos do lojista, sem referências nos componentes em `completeInventory`; manter regras genéricas e shop-banner. Prévia pública e fontes preservadas. Inventário de base: offscale 114, candidato intermediário 114; limite 93 mantido, dívida em CSS público, recuperação de rotas e checkout compartilhado não será mascarada. Ainda não há autorização para publicar.

## 17/12/2026 — PR #355, continuidade estrutural

- `ActionFeedback` integrado à primitiva de superfície com fila existente injetada pelo consumidor; miniatura do Dashboard reutiliza `ResilientImage` diretamente. Dois TSX avulsos removidos, sem inclusão em lista de exceção. Wrapper legado de miniatura preservado. Notificações de lojista renderizadas pela fundação, CSS crítico em `AdminCriticalLinks`; removidos dois imports CSS novos de `__root.tsx` e z-index arbitrário. Shell do lojista separado do módulo visual do Control, sem mudar a geometria ou comportamento aprovado. Nenhuma alteração de banco ou loja pública.
- Auditoria adicional compara âncora, main e candidato, registra caminhos transitivos (incluindo prévia pública, sem ocultar), métricas e seletores dos CSS excluídos, e falha se um arquivo visual antigo adicional tornar-se alcançável. Gates anteriores e seus limites intactos. O limite offscale 93 permanece: candidato anterior mediu 114, incluindo dívida preexistente de arquivos de outras áreas. Sem alegar conclusão, sem merge/deploy.

## 17/12/2026 — PR #355, correção do primeiro candidato

- Corrigir fechamento do @media de skeleton em surface.css; teste de ResourceIcon passa a exigir foundation, código, tipo, ativos reais e a mesma autorização de contratação. Remoção de três folhas sem consumidores no HEAD anterior (`merchant-operations.css`, `workspace-list.css`, `settings-forms.css`), comprovada pelo git grep no job 153784565291. Remover regras de motion exclusivas de `.merchant-content` já substituído. Manter demais regras de outras áreas. A catraca informou offscale 114 vs limite 93, important 17 vs 19 e duplicateClasses 36 vs 37; não aumentar o limite nem declarar aprovação até medir novamente. Segurança anterior bloqueada pelo Docker Hub HTTP 429; novo HEAD aciona scanner oficial. Não publicar.

## 16/12/2026 — missão de retirada do legado do lojista (candidato, não publicar)

- Base imutável `98007d11f9d4f55da6a95148b0de058529af7b09`. Proprietário solicitou remoção integral, com build/typecheck/gates/inventário e evidência em 390/768/1024/1440/1920, sem merge nem deploy. Inspeção de 64 arquivos TSX dos destinos e dependências diretas, mais shell, primitivas e estilos compartilhados: o shell ainda emitia classes ka/katalu-admin ao lado de pt-shell; tokens de compatibilidade do lojista e import residual de operações antigas. Primeiro lote elimina as classes duplas e o alias de tokens do lojista, preserva o ramo do Control, substitui classes residuais do editor de variações e remove import obsoleto do Marketing. Não afirmar zero legado antes de verificar o grafo transitivo e os portais, notificações e regras compartilhadas. Referências públicas, APIs e banco não alterados. Skills: vitrina-design-system, verificação de conclusão; contratos AGENTS e STATUS consultados.

## 16/12/2026 — eliminar flash sem CSS e carregamentos de página crus

- Ordem do proprietário: eliminar o texto cru e o primeiro frame sem estilo. Causa identificada por inspeção: renderizadores públicos React.lazy suspendiam após a consulta, e rota pública só importava parte do V2 estaticamente. Renderização pública agora síncrona após o loader, com dependências CSS no grafo estático e stylesheet render-blocking selecionado pelo tema no head. Sem espera artificial, sem ocultar a página pronta, sem mudar cache ou consulta. Skeleton crítico inline no documento antes da hidratação, reutilizado no fallback de rota, lista pública e ilhas do lojista; status acessível sem texto cru. Mantidos os três layouts isolados, tokens da loja, checkout, Control e plataforma antiga. Build e health check obrigatórios; revisão visual real pendente. A importação estática dos três renderizadores aumenta o código inicial em troca de eliminar a suspensão tardia; não inclui dados adicionais do cliente.

## 16/12/2026 — navegação visual de subcategorias

- Ordem do proprietário: substituir o campo select público por submenu horizontal visível ao entrar na categoria, com seleção destacada e seta que abre a lista completa. Categoria principal continua navegável pelo nome, seta independente. Aplicado em Coleções, Clássico e V2, incluindo prévia, sem alterar filtro SQL, dados ou checkout. Popover nativo evita recorte em menus com scroll; respeita teclado, escape e redução de movimento. Somente apresentação; sem novas matrizes manuais. Build e health check pelo release automático.

## 16/12/2026 — subcategorias (banco publicado, aplicação em candidato)

- Migração `20261216195000_subcategories` aplicada no Supabase oficial. Verificação somente leitura: 1.717 produtos categorizados antes e depois, zero vínculos novos atribuídos automaticamente; RLS ativa e FK composta com SET NULL exclusivamente em subcategory_id. As três lojas disponíveis responderam à consulta pública com arrays válidos de produtos e subcategorias. Não foram alterados dados de clientes nem executadas exclusões de teste em produção.

- Proprietário autorizou hierarquia de dois níveis e publicação. Categorias existentes permanecem principais; vínculo opcional do produto, integridade composta por loja e categoria, exclusão da subcategoria preserva produto e categoria. RPC canônica de produto continua responsável por autorização, estoque, preço e cotas. Vitrines mostram subcategorias apenas dentro da principal e com produtos elegíveis; Classic, Coleções e V2 reutilizam filtro e navegação. Sem alteração de checkout, Control ou plataforma original. Sem alegar homologação visual; publicação condicionada ao release obrigatório. Edição de subcategoria mantém categoria principal; para mover produtos, use o editor de produto.

## 16/12/2026 — correções visuais incrementais em produção (ordem do proprietário)

- Base publicada PR #336: `91e2e871364674916788a8df0e1e4f0e07220a57`. O proprietário autorizou correções visuais diretas na main, sem homologação extensa, matrizes ou comparação de pixels manual; manter workflow de publicação, build, segredos, destino, health check e demais proteções existentes. Esta decisão substitui apenas a política anterior de homologação extensa para acabamento visual, não contratos comerciais ou de segurança.
- Lote inicial fundamentado nos oito prints: estrutura responsiva do editor por espaço do container, rótulos obrigatórios, Choice e Card, marcas de pagamento compactas, progresso e etapas, DNS, ordenação, ActionMenu em popover top layer (não expande linhas nem é cortado pela tabela), placeholders e feedback de movimento com preferência reduzida. Estilos da fundação dentro das Shadow DOMs; sem importar estilos públicos, alterar dados, APIs, integrações ou Control. Sem novo tema. Inspeção estática de consumidores das rotas do lojista; sem afirmar revisão visual completa de cada tela. Build/deploy/health check a confirmar no pipeline automático.

## 16/12/2026 — correção final de contraste do Button (homologação do SHA integrado pendente)

- Run 49791517707, SHA `3a97c3a0073d2792dd2914c7848d94b66b8e3c1a`: jornada integral nas quatro larguras concluída funcionalmente; seis violações WCAG AA de contraste nas integrações (768/1440/1920), sem outras falhas na execução. Causa: interpolação de background-color durante mudança instantânea da cor do texto entre estados habilitado/desabilitado. Correção na autoridade única `src/ui/primitives/button.css`: manter transição de transform e atualizar fundo/texto conjuntamente, sem modificar tokens, dimensões, lógica ou estados.
- Run 49793072965, SHA `fc4fa227a8676c044fcb038de0fae600dadaf733`: 4/4 jobs verdes. Formulários no comando e flags oficiais em 390/768/1440/1920, UX-01, fundação (360/390/768/1024/1440/1920), catraca. Regressão adicional: 48 amostras de estados e variantes do Button com movimento normal, contraste mínimo 5,87479750494559:1, zero abaixo de 4,5:1. Sem relaxar axe, testes ou tolerâncias.
- Integração exata dos dois blobs aprovados (`button.css` e `tests/ui-foundation.cjs`), excluindo workflow temporário e preservando os documentos. As árvores completas comparadas não possuem outros deltas de código/testes/CI oficial. Evidências anteriores permanecem válidas para entradas não alteradas; CSS compartilhado exige os checks automáticos do SHA integrado. No SHA anterior `7adcb3f4178c1991de0caa7a1c5471cc6d0c6c3f`, parecer consolidado bloqueado exclusivamente por visual-authority; cinco falhas históricas classificadas conforme Emenda 10, sem nova exceção. Não reexecutar manualmente as matrizes. Revisão independente e parecer consolidado do SHA final permanecem obrigatórios. Sem merge/deploy.


## 16/12/2026 — integração final dirigida (NO-GO até CI e revisão independente)

- Run 49786502750 no SHA `7769fa211f8f4cc43f606f8c6c2c5239004ccbf3`: 8/8 jobs aprovados (catraca, fundação, financeiro 390/768/1440 e Control 375/768/1280). Comparação integral das árvores não truncadas do PR `240e888c3a943b478450f053efbe2176c0a6ec3d` e da iteração: seis blobs de produção divergentes, dois documentos e um workflow temporário. Integração exclusivamente dos seis blobs aprovados: `catalog-finance.tsx`, `layout.css`, `data-list.css`, `data-list.tsx`, `tokens.css`, `admin-shell.css`; preservados os documentos da missão e a automação oficial. Não incorporar `.github/workflows/lojista-336-directed-iteration.yml`.
- Impacto: geometria financeira, DataList opt-in, tokens e agrupamento responsivo do Control; catraca e fundação revalidadas na iteração. Evidências anteriores de jornadas e isolamento permanecem históricas, não equivalem a status verde no novo SHA. Executar checks automáticos obrigatórios; não repetir manualmente a matriz sem necessidade de impacto. Quality anterior registrou cinco etapas reprovadas sujeitas à classificação original; parecer consolidado e revisão independente de segurança continuam obrigatórios. Sem merge/deploy e sem alterações de dados, APIs ou integrações.


## 16/12/2026 — Emenda 12, retomada do PR #336 (NO-GO)

- UX-01, Semgrep e arquitetura aprovados no SHA `4baaf2244c1fcaa73a52cf405cdb835dd8f9fc8c` (runs 49762777598, 49762777694, 49762777567). Matriz de escrita ampliada em commit subsequente, com testes obrigatórios em sete larguras e dados fictícios persistidos na fixture Node. Novo CI pendente; lacunas e detalhes no registro Emenda 12.

- No SHA `ec85ace1d2b183cda002406312d5cbe624f6fe1e`, investigados jobs 153296967474, 153296967352 e 153296966708: transição medida antes do endpoint, marcador de suporte isolado no shadow root e três tags mutáveis mais três hashes de revisão mal transcritos. Candidato de correção versionado junto da adaptação F04, revisão independente e novo CI ainda obrigatórios. Detalhes na Emenda 12.

- Fundação publicada conforme base main `9f4a9678ec035ead014461c31081f59a27574c92`. Candidato auditado `30e730157bd883dd08c790ae3b49d462a90455db`; execução 49708921672 bloqueada. Alterações de compatibilidade de UI-ACTION-01, UX-01 e marketing em candidato, ainda sem confirmação de CI. Detalhes, arquivos, jobs e fila única em [Emenda 12](reconstrucao/EMENDA-12-LOJISTA-INTEGRAL.md). Sem merge/deploy, sem alterações de banco, pagamentos, autenticação ou plataforma antiga. Segurança, homologação e cobertura de escrita ainda pendentes.

## 15/12/2026 — Reconstrução visual, Emendas 9–11

- Produção oficial permanece no SHA `7123272b2706021acb7d49f4c31d2db0623b77c0` (F1-0b). F1-1 PR #330, SHA `e5218f490e920acc4f73ffa8b0bbf3a0d8f2d795`: parecer consolidado `accepted`, 716 testes, 5 falhas preexistentes, zero bloqueios, 204 comparações visuais sem violações, execução 49671656043 / job 153012476546. Aguarda autorização de merge/deploy; não presumir publicada.
- F1-2 a F1-9: missão integrada em `reconstrucao-visual/f1-fundacao-integrada`, derivada do candidato F1-1. [Contrato da fundação](reconstrucao/F1-FUNDACAO-INTEGRADA.md). Proposta estética e homologação integral pendentes. Nenhuma rota de produção migrou e nenhuma alteração funcional foi autorizada.
- As seções de visual abaixo são histórico de entregas anteriores, não autoridade de aparência para componentes novos. As decisões funcionais, segurança, dados e incidentes permanecem válidos conforme sua vigência.

## Refinamento visual completo — etapa 01: campanhas e cupons

- Referência atual TailAdmin (https://demo.tailadmin.com/), preservando tokens e identidade existentes. Causa: marketing usava cards empilhados, linhas flex e botões nativos em vez dos primitives aprovados; checkbox herdava estilos de campos; suporte fixo sobrepunha ações.
- Migração para uma superfície com abas, busca, filtro, tabela, paginação local, estados e drawer de formulário agrupado. CSS na autoridade existente merchant-operations.css; sem animações decorativas novas. Consultas, limites, gravações, validações e compartilhamento preservados. Suporte fora do conteúdo na página piloto.
- Escopo desta entrega: marketing apenas; outras superfícies permanecem pendentes de revisão individual. Testes críticos e publicação ainda não confirmados.
- Referências consultadas: vitrina-design-system, frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer, composition-patterns, react-best-practices, web-design-guidelines, systematic-debugging, verification-before-completion, requesting-code-review e writing-plans. Revisão independente indisponível nesta sessão.

## UX-01 — botões e feedback administrativo (candidato)

- Base main dfdc388; aproveita somente padrão de confirmação por resultado real do PR #317. CSS/estado em src/ui/vitrina; guard síncrono compartilhado para submissões adotadas, rótulos estáveis, pressionamento 100ms, confirmação 240ms e reduced motion. Lojista: publicação/configurações, editor, categorias, modo checkout; Control: edição de loja e operações de conta. Sem mudança de consultas, negócio, migrações ou layouts públicos. Publicação autorizada pelo proprietário, condicionada aos gates críticos. Gate de escala passou no job 152794043345 (zero novas violações). Ratchet comprovou ausência de aumento por arquivo, mas detectou inventário versionado herdado desatualizado (95 vs 99 offscale, 90 vs 91 folhas); sincronizado apenas o snapshot contábil com a árvore existente, sem mudar comparador, regras ou folhas fora de UX-01. Revalidação pendente.

## Checkout — cobrança com entrega combinada ou cotada

- Candidato em revisão. O lojista escolhe Só pagamento ou Pagamento e frete em Frete e retirada. Lojas sem escolha explícita conservam a configuração anterior.
- Só pagamento usa Mercado Pago, oferece retirada e guarda o endereço da entrega a combinar. A entrega não adiciona valor à cobrança. Pagamento e frete exige as duas integrações e CEP de origem publicado.
- A migração aditiva registra as modalidades sem reescrever o histórico. A validação usa banco descartável e pagamentos simulados. Nenhuma migração ou publicação em produção nesta entrega.


## 14/12/2026 — Missão 01-D

- PR #304: fixture da listagem acompanha o contrato da RPC com escopo de loja. Migração aditiva ativa fastupdate no GIN da galeria e o replay PG17 verifica o índice pronto, válido e configurado. A migração original permanece intacta.
- Publicação aguarda gate visual completo, recuperação de banco demonstrada e GO independente. Cache experimental segue no PR #305.

## 14/12/2026 — Missão 01-B: resposta à auditoria (NO-GO)

- PR #304 permanece rascunho, sem merge/deploy. Base auditada b69c58bdfa537522c60afb9490818c1f70f35981. Código/testes 055891f3586da17837289a4a828eeee3effcb03f; HEAD definitivo inclui documentação. Relatório atualizado em docs/performance/mission01-report.md, seção Missão 01-B, commit 429c499a8256775ce420bb4305cbf274a091841c.
- A decisão atual substitui o cache descrito na seção histórica abaixo: flag KATALU_PUBLIC_MEDIA_INDEXED_ENABLED independente; #304 usa RPC ao vivo sem cache público; KATALU_PUBLIC_MEDIA_CACHE_ENABLED rejeitada com diagnóstico. Experimento de cache #305 separado, rascunho e NO-GO. Legacy GET/HEAD preserva allowlist de revalidação, nunca credenciais. Nenhum gate de segurança enfraquecido.
- PG17 completo: P95 autorização produto 100/500/1.000/5.000 = 10,919→0,793 /45,983→0,941 /107,336→1,055 /667,868→1,185 ms; caso compartilhado 5.000 regride 0,866→2,581 ms. Run 49421629942, job 152123272819, artifact 16824602221. Não são latências HTTP. Import benchmark corrigido para transações superiores independentes (guard xmin mantido); medição de importação, mutações, WAL, CPU, locks e concorrência em execução na coleta. Não aprovar fastupdate antes do resultado.
- Mídia Chromium: fila cancelada, escopo por provider/conta, revogação object URL, banner correto em quatro larguras, LCP/CLS sintéticos e traces (49422301130/artifact 16824138657). Arquivamento confirmado transição visível/permitido→negado. Gate visual completo falha em fixture de contratação legada; P07 parcial. Segurança, arquitetura, checkout, operações e job mídia passaram no SHA de código acima; visual FAIL, grade/benchmark pendentes na coleta. Conferir CI do HEAD exato.
- P06 bloqueado: falta Worker/endpoint isolado, binding R2 sintético e analytics/hosts de homologação autorizados. Sem testes com clientes, sem cobrança adicional. Projeções 100/500 lojas, proposta DDL incremental e rollback independente no relatório. Auditor independente decide; P05/P06/P07/P08 em aberto. Não avançar Missão 02.

## 14/12/2026 — Missão 01: mídia e cache (candidato para auditor independente, NÃO publicar)

- DAD-03, SEG-03, SEG-07, ARQ-03. Leitura de produção sem mutação: RPC antiga 9.305 chamadas, média 292,65 ms, 2.723,09 s, 73.670.820 buffers. Definição instalada corresponde à revisão das seções V2 (20261212211959); shop_available chama rights via store_access_allowed. Referência legada inacessível por GitHub 404, sem alterações.
- Nova RPC paralela service_role-only, GIN de referências normalizadas, índices de variações/categorias, filtro da loja e projeção canônica de fotos. Sem nova tabela de cópias; atualização transacional dos índices. Feature flag `KATALU_PUBLIC_MEDIA_CACHE_ENABLED` ausente/desligada mantém caminho antigo; cache público por host/chave, janela absoluta de 30 s, nunca inclui respostas com Authorization/Cookie ou mídia privada. R2 privado e importador intactos.
- Homologação PG17.12: paridade com função anterior e revogações por alteração, ocultação, suspensão, categoria, layout, exclusão e despublicação, ACL. Microbenchmark 500 lojas/54.900 produtos (5.000 loja-alvo): busca positiva 434,816→2,139 ms, 497→6 buffers; negativa 406,464→1,314 ms, 500→8 buffers. Componente de busca, não RPC/HTTP. Benchmark RPC integral atingiu statement timeout; sem P95 integral comprovado.
- Prévia privada: lazy real por proximidade e coalescência apenas em voo no provider; banners responsivos e inferiores lazy, sem CSS/design novo. Testes e screenshots sintéticos em CI; validar real Worker/R2 em homologação com flag e auditor independente. Relatório: docs/performance/mission01-report.md.
- Nenhuma publicação, merge, exclusão de produção, alteração comercial, habilitação de cobrança ou modificação no repositório antigo. Não avançar Missão 02.

## 14/12/2026 — exclusão permanente em massa (candidato)

- DAD-03, DAD-04, SEG-03. Editor e lista de produtos (incluindo Arquivados) permitem exclusão definitiva com confirmação, lotes de 50 e progresso. Backend verifica sessão, titularidade, escopo e preserva pedidos, devoluções e integrações com FKs restritivas; remove produto, variações, ajustes de estoque independentes e libera o contador. Mantém recibos de idempotência, histórico de pedidos e fotos referenciadas por outros produtos/categorias/vitrine.
- Migração `20261214224000_merchant_bulk_product_delete.sql`: outbox privado de chaves R2, lock de loja, proteção contra reuso de imagem excluída. Limpeza síncrona por DeleteObjects com confirmação individual e recuperação na rotina diária existente; sem nova Cloudflare Queue ou arquivo no Supabase.
- Produção consultada: cinco lojas ativas com limites canônicos 1000 produtos e seis fotos únicas (incluindo variações), zero contas acima de 1000 e 20 produtos legados acima de seis fotos; não apagar fotos legadas sem autorização. Sandbox: migração aplicada; teste transacional revertido confirmou exclusão de produto/variação/estoque inicial, contador, foto compartilhada preservada, ordem protegida, acesso cruzado negado e guard de foto removida. ACL service-role only. Nenhum produto real excluído.
- Testes Node de 1000 produtos, falha parcial, chaves R2 e resposta individual adicionados; CI e deploy pendentes. Teste físico R2 com credencial real permanece obrigatório antes de afirmar validação ponta a ponta.

## 14/12/2026 — correção de timeout no painel Estoque (em validação para release)

- DAD-03, DAD-04, SEG-03, ARQ-03. Causa reproduzida em produção com RLS autenticada: a consulta de 30 movimentações em `wt-esportes` examinava 4.491 registros e executava `owns_store(store_id)` para cada linha; `EXPLAIN ANALYZE` mediu 6.403 ms e 298.941 buffers. Produtos/variações também chegaram ao timeout SQL `57014` nos logs de 14/12.
- Migração `20261214182900_merchant_rls_query_hotpath.sql`: as políticas de produtos, variações, categorias e leitura de movimentos preservam autorização de conta e titularidade, mas calculam a loja do usuário uma vez por comando. Índice `(store_id, created_at desc)` atende aos 30 movimentos recentes. Aplicação no sandbox e no Supabase oficial confirmada.
- Verificação de produção com papel `authenticated` e titular da loja (transações revertidas): histórico 6.403 ms → 24,982 ms; 100 produtos/variações 41,398 ms; 500 produtos/variações 103,110 ms; 653 produtos próprios visíveis e zero produtos, variações ou movimentos de outras lojas.
- Frontend candidato: Estoque passa de lotes de 100 para lotes de 500 com fallback no timeout; tabelas e seletor de movimentações exibem até 100 variações inicialmente, com paginação progressiva sem reduzir o conjunto selecionável. Typecheck, build, CI, deploy e medição de carregamento real no navegador ainda precisam ser confirmados antes de afirmar meta de 2s ponta a ponta.
- Skill e base: systematic-debugging, supabase, supabase-postgres-best-practices, katalu-produtos-estoque e verification-before-completion. Não alterar a Katálu original.

## 14/12/2026 — vitrine pública paginada (candidato)

- DAD-03, SEG-03 e PED-01. A abertura consulta até 48 itens e usa uma linha extra para indicar continuação. Busca e categoria percorrem o catálogo no Postgres. A consulta preserva o isolamento, mídia autorizada, visibilidade de estoque e ocultação de preço. Lançamentos do V2 continuam disponíveis em uma seleção limitada.
- Links de produto consultam o item e até seis relacionados. A sacola pode recuperar as variações que ficaram em outras páginas e é revalidada quando o catálogo inicial muda. A rota antiga de catálogo completo continua disponível para os consumidores existentes e como fallback enquanto a nova RPC ainda não está no cache de schema.
- Inclui migração versionada. A publicação depende de homologação e confirmação do ambiente. A entrega direta das imagens publicadas pelo CDN é a próxima etapa de paridade.

## 14/12/2026 — paridade de carregamento com a Katálu ativa (candidato)

- DAD-03 e ARQ-03. A lista de produtos filtra e ordena no banco, exibe 50 por página e solicita uma linha extra para detectar a próxima página. O editor consulta um único produto completo. A seleção em lote busca IDs sob demanda.
- Categorias mantém a leitura independente. Pedidos são solicitados somente nas telas que usam a lista. A visão geral consulta uma RPC por loja que agrega todo o histórico, traz seis pedidos recentes e três produtos de exemplo.
- SEG-03. A RPC usa permissões do chamador, verifica a licença e mantém o filtro pelo identificador da loja. A migração precisa ser aplicada e verificada antes de publicar o frontend.
- O envio manual usa a mesma preparação JPEG/PNG para WebP da Katálu ativa, com limites por tipo de imagem e fallback ao original. Paginação pública e entrega direta de mídia publicada pelo CDN continuam em etapas próprias.
- TypeScript, 633 testes Node, build e catraca CSS passaram. No Chromium a 390 px, Visão geral abriu sem consultar as listas de produtos e pedidos, Produtos fez uma leitura paginada e Categorias abriu com o catálogo em espera. A auditoria visual completa e a publicação seguem pendentes. A variante de cache público de 24 horas não integra este candidato.

## 13/12/2026 — movimentação de estoque pesquisável e em lote (candidato)

- DAD-03, DAD-04, PED-01: substitui o seletor único por lista com rolagem vertical, busca por nome/variação/SKU, seleção individual e seleção de todos os resultados. Quantidade de entrada/saída aplicada por variação; seleção preservada ao pesquisar.
- Reaproveita `adjust_catalog_stock_with_operation` e autorização `catalog.stock.write`, sem nova autoridade ou migração. Cada item é transacional; lote não é atômico. Em falha, pausa e retoma com a mesma chave por item durante a sessão; encerramento explícito preserva movimentos já efetuados. Sem alteração de estoque real nesta entrega.
- Verificação: leitura estática via GitHub; testes de busca, deduplicação e retomada adicionados, execução de CI, revisão independente e screenshots 390/768/1440/1920 pendentes. Não integrar nem publicar antes dos gates e autorização. Sem reprodução do scroll no navegador nesta sessão.

## 13/12/2026 — compra vitalícia para revenda

Decisão do proprietário. Catálogo e Loja Virtual terão pagamento único pelo Asaas. A cobrança mensal de manutenção saiu do escopo. O direito vitalício canônico admite vigência aberta, com `valid_until_exclusive` nulo. O vencimento do Pix é independente da vigência da licença.

Implementação local. A home comercial apresenta a revenda e o login. O cadastro privado usa código compartilhado com os parceiros e cria a conta do cliente sem disparar confirmação de e-mail. O parceiro opera a loja pela conta criada para ela. O fluxo reserva o endereço, oferece Catálogo a R$ 79,90 e Loja Virtual a R$ 97,00 e usa Pix avulso com QR Code. A ordem no banco cerca os POSTs do Asaas. O webhook existente e a consulta do checkout reconciliam com o pagamento oficial. O banco valida escopo, identidade e valor e concede o direito vitalício existente. Estorno comprovado revoga o direito. O painel abre após confirmação e reaproveita layout, produtos e importação ZIP. A compra de revenda não cria assinatura no Asaas ou cobrança de manutenção. DAD-02, SEG-10, SEG-11 e ARQ-03.

Verificação local. Suite Node, TypeScript, build, verificação de credenciais no bundle e replay de todas as migrações em PGlite. O checkout em Chromium, com Supabase e Asaas simulados, foi exercitado em 390, 768, 1440 e 1920 px. A licença vitalícia foi exercitada com Pix pendente, valor divergente, confirmação via fila, evento duplicado e estorno. O check visual geral ainda para na expectativa de texto do onboarding legado. Migração de revenda aplicada no Supabase de produção como 20261213141901, com confirmação de tabela e ACL. O arquivo da migração anterior da Vitrine V2 foi alinhado ao SQL registrado no banco. Worker e pagamento externo seguem sem validação para esta versão.

Para homologar no ambiente dedicado, aplicar a migração, configurar a rota DNS/Worker de `revenda.kataluu.com.br` no ambiente publicado correspondente, configurar o segredo `KATALU_RESALE_REGISTRATION_CODE` e ligar `KATALU_RESALE_ENABLED`. Bloquear novos cadastros públicos no Supabase Auth mantendo a criação administrativa pela API. Confirmar a conta, o webhook e a chave Pix do Asaas no sandbox e percorrer a jornada com uma loja fictícia. Usar somente o domínio oficial novo na publicação. A conta de revendedor independente, com gestão multi-loja em uma sessão, não faz parte desta implementação.

## 13/12/2026 — cupom verificado na Vitrine V2 em loja sem checkout configurado

- Causa: a loja `loja-demo2` possui o cupom WT5 ativo e publicado (5%, primeira compra, mínimo R$ 100), mas `Vitrine2TopBars` exigia checkout pronto antes de consultar a oferta. Não há conexão Mercado Pago nem retirada habilitada nessa loja; por isso a oferta desaparecia apesar da publicação.
- Correção: a faixa passa a buscar **somente** cupom publicado e validado pelo servidor independentemente da habilitação de checkout. Continua proibido iniciar pagamentos/pedidos sem a disponibilidade operacional de entrega, retirada e pagamento. Preservados preço, limites, validade, isolamento da loja e checkout canônico.
- Domínios próprios: GET `/api/storefront/offer?slug=<slug>` autorizado apenas para o slug vinculado ao domínio, com teste de bloqueio cruzado. Sem migração ou mudanças de direito de acesso.
- Regressões: `tests/vitrine2-live-coupon.test.mjs`, `tests/storefront-verified-payment-shipping.test.mjs`, `tests/custom-domain.test.mjs`. Testes e deploy reportados no PR correspondente.

## 12/12/2026 — cadastro vitalício manual (release autorizado; gates pendentes)

Nova decisão do proprietário: reabrir cadastro, manter identidade da loja, escolher Catálogo ou Loja virtual vitalícios, entrar com painel bloqueado e aguardar liberação manual no Control. Sem novo checkout, teste ou recorrência. Preservar contratos existentes e a Katálu original. Alterações de interface/API e candidato SQL em `docs/reconstrucao/eva/manual-lifetime-onboarding.candidate.sql`; sem migração aplicada. O motor de direitos existente é a autoridade; a solicitação não concede acesso. O candidato usa snapshot de quota do plano base, sem cobrança, operação ou agenda. Preços vitalícios não foram informados e não são exibidos. PG17 de homologação: migração candidata aplicada; teste transacional com rollback passou seleção, bloqueio, MFA, concessão vitalícia, idempotência, ausência de cobrança, ACL e revogação. A identidade não foi exercitada porque a migração de identidade anterior não está instalada nesse ambiente; produção possui essa função. Typecheck do primeiro SHA passou; arquitetura (303 linhas) e expectativa visual de cadastro fechado falharam. Corrigidos por extração de handlers e atualização do teste, sem remover gate. Novo CI, migração de produção e smoke continuam pendentes. A sessão não tem clone local/rede Git nem Supabase CLI; alterações via API GitHub. Autorização explícita de publicação recebida. Não publicar até aprovação dos gates. DAD-02, SEG-10, SEG-11, ARQ-03.


**Fonte única de continuidade operacional. Atualizado em 07/12/2026.** Antes de abrir outra rodada, leia este arquivo e compare o SHA publicado com a main. Os registros anteriores permanecem no [histórico Git deste documento](https://github.com/novofacebookjeancarlos-lang/nova-katalu/blob/0f7c4ed365cb928ed843d01479aeebe4101d9ad0/docs/STATUS.md), não são uma fila de tarefas vigente. Não reabrir trabalhos concluídos por mudança de agente.

## Núcleo Simples — preparação em 09/12/2026

A prioridade comercial passa a ser Catálogo (R$ 14,90/mês) e Loja virtual (R$ 19,90/mês), ambos com 500 produtos, 5 fotos por produto e conexão de um domínio próprio sem adicional (registro/renovação pelo cliente). Mercado Pago e Melhor Envio permanecem. Somente expansões de produtos e fotos serão extras pagos; preços/termos devem vir da autoridade comercial existente.

- Base Git verificada: 310f449af97601a99ff0b777dfb617ceaa754103. Branch produto/nucleo-simples: escopo central, navegação simplificada, links legados de domínio, filtro de adicionais e testes de escopo. **Em revisão, não publicado.**
- Esta primeira entrega só altera apresentação e navegação. Não declara desativação de APIs/cron nem domínio gratuito operacional: a autorização de domínio ainda depende do backend. Não publicar isoladamente até verificar direitos ativos e concluir guardas de servidor.
- Próximos passos: (1) inventariar e verificar direitos existentes e bloquear novos comandos/vendas/jobs em stand-by sem interromper liquidação; revisar Control e página comercial; (2) versionar as ofertas base de 500/5 e o domínio incluído no commercial-core, preservar contratos, configurar preço de expansões e regras de teste/renovação; (3) validar jornada real, segurança, limites e CI integral antes de merge/deploy.
- Não modificar a plataforma antiga, não recriar o motor Asaas homologado, não adicionar CSS concorrente nem alterar flags de produção nesta entrega. As prioridades históricas abaixo servem como referência; a execução de marketplaces e integrações avançadas está suspensa.

### Continuidade do PR #223 — 09/12/2026

- Consulta somente leitura ao Supabase oficial: 9 lojas, direitos canônicos agrupados em 1 paid, 1 courtesy, 7 none; nenhum serviço adicional ativo. As duas ofertas públicas seguem 100 produtos/5 fotos a 1490 e 1990 centavos. Nenhuma recarga em ai_topups. Subscriptions: 3 plan active, 1 late, 4 pending. Não alterar nem interpretar esses estados como pagamento.
- Stand-by parcial de servidor implementado no mesmo escopo: /api/ai, seletores Bling/contador/ERP/Google do billing/account e consulta de marketplaces retornam FEATURE_STANDBY (404); funções de habilitação AI, bulk AI, Bling e Google feed respeitam o escopo. Entrada de domínio, faturas, Asaas e MP/ME preservadas. Control oculta IA e detalhes Google/Bling, mantendo domínio e diagnóstico financeiro.
- CI inicial do SHA 2452ab300558bd3b6377755ab76e9b78000f718f: arquitetura e segurança obrigatória passaram; regressão 514/515 (assertion exigia links antigos); geometria falhou porque tentava abrir marketplaces ocultos. Atualizadas as expectativas para verificar ausência de links, desvio de URL e zero requisições de marketplaces; fixture antiga preservada para reativação. CI do novo SHA ainda não validado.
- Atenção à capacidade: commercial_control_define_offer impede alterar unidades de definição publicada (COMMERCIAL_DEFINITION_FROZEN); rights(shop) lê as unidades da definição, não de offers.limits. Não executar UPDATE indiscriminado nas definições nem só mudar a UI. Preparar alteração canônica e testes de cobertura de contratos existentes, cotações antigas/novas, importação e concorrência; verificar dependências de códigos de plano antes de escolher versão/estratégia.
- Domínio: commercial_private.rights(shop) ainda exige serviço custom_domain contratado, utilizado por commercial_operational_access, upgrade_entitlement_allowed/reserve_custom_domain e custom_domain_route_snapshot. Incluir direito do plano base em rights (uma autoridade), preservando isolamento, expiração, DNS/SSL e reserva exclusiva; não publicar preço zero como adicional nem contornar as RPCs. Decidir política de domínio no teste gratuito (proposta: somente assinaturas vigentes/concessões autorizadas, evitando abuso). Nenhum SQL foi aplicado nesta rodada.
- Restam: verificar flags reais e demais caminhos de marketplace/cron, não enfileirar novos efeitos Google (SQL), conciliar jobs preexistentes sem apagar histórico; completar Control comercial e landing; implementar domínio incluído, novas capacidades, contratação/teste e preços de expansão; rodar CI integral e homologar antes de publicar.

### Capacidade e domínio — candidato de 09/12/2026

- SQL candidato: docs/reconstrucao/eva/core-plan-capacity-domain.pg17.sql (ainda não migration aplicada). Precondição de fingerprint da função instalada e revisão comercial vigente; aumento deliberado de 100 para 500 produtos nas duas definições públicas, fotos=5, nova revisão imutável de oferta mantendo R$14,90/R$19,90 e IDs/preços históricos intactos. Benefício de capacidade estendido também aos contratos padrão existentes; oferta privada de teste preservada. Não alterar contratos, charges ou observações.
- Direito custom_domain incluído pela função canônica rights(shop) para base pública com cobertura paga/cortesia/lifetime vigentes. Proposta operacional: teste gratuito usa subdomínio Katáluu; domínio próprio após assinatura ativa ou concessão autorizada. Reserva, DNS/SSL, suspensão e expiração continuam com RPCs existentes.
- Landing, cartões dos planos, contratação e tela de domínio ajustados, sem CSS novo nem preço inventado no navegador. Testes SQL de contratação, pagamento sintético, domínio sem addon, suspensão, DNS expirado e estorno para ambas modalidades foram registrados; o CI existente agora exercita a proposta em banco descartável sem alterar a prova do schema canônico nem cenários anteriores.
- CI do SHA 51a7c96c71215d8d2a52ad005bfcefbaa2b7863a: arquitetura, operações isoladas, grade/persistência e checkout unificado aprovados; falhas no Control (esperava IA antiga), geometria (menu mobile não aberto) e Semgrep (revisão exata do regex de feed mudou de blob). Testes corrigidos e revisão individual do regex, sem reduzir gates. Novo CI e candidato PG17 não confirmados.
- Não existe Supabase CLI neste ambiente e o clone Git por rede direta falhou; manter a proposta em docs e não inventar migration definitiva. Próximas ações: obter evidência PG17, registrar migration e ledger pelos mecanismos existentes, ampliar testes de contratos antigos, trial e expansões, resolver quaisquer achados de segurança, verificar Cloudflare/DNS e publicar somente com gates aprovados. Preços das expansões (R$2,90/+100, R$4,90/+5) e trial de 7 dias continuam propostas, não foram publicados.

### Expansões e teste gratuito — continuidade 09/12/2026

- Proposta de capacidade ampliada no mesmo SQL candidato: +100 produtos R$2,90/mês e +5 fotos por produto R$4,90/mês, reutilizando as definições em rascunho existentes. Preços ainda propostos; não publicados. As cotas e os valores vêm da autoridade comercial; nenhuma tabela, cobrança paralela ou assinatura adicional. Teste PG17 acrescenta cotação das duas expansões, agendamento e ausência de direitos antes da cobertura.
- Turbine seu plano: somente os dois pacotes, sem campo de pesquisa, descrição da capacidade de cada unidade, quantidade de pacotes e regras de redução. A cobrança proporcional abaixo de 500 centavos deve utilizar a próxima renovação com escolha explícita do lojista.
- Encontrado defeito de ciclo do trial: commercial_start_trial concedia 30 dias mas a reserva inicial expirava na janela curta da cotação, impedindo a conversão depois. Candidato docs/reconstrucao/eva/core-trial-conversion.pg17.sql altera as funções existentes commercial_start_trial, commercial_access_snapshot e billing_bundle_target, com fingerprint da produção, 7 dias para novas concessões, preservação de trial antigo e proposta de conversão explícita na data do pedido de pagamento, somente antes de qualquer tentativa/binding e com os gates financeiros originais. Sem efeito Asaas automático. Não aplicar até o teste isolado passar. A proposta mantém o preço do aceite original para conversão tardia; não cria nova cotação nem segunda assinatura.
- Checkout oferece teste gratuito somente quando a resposta comercial verificada fornece trialOffer; servidor valida novamente consentimento e titularidade. Sem CPF/CNPJ ou Pix para começar o teste. A conta só muda para ativa depois de reler a concessão canônica. Testes de parser, navegador (jornada paga original + trial) e PG17 de consentimento, isolamento, expiração, replay, conversão e pagamento sintético adicionados. UI ainda deve ser homologada nos quatro tamanhos e ajustada conforme resultado.
- CI anterior e9195eb458e30a6a6b7e5adb3ece9e02ae155d1e: segurança, arquitetura, Control, operações isoladas e checkout unificado passaram; execução integrada e geometria foram canceladas durante novas revisões, portanto não constituem aprovação. CI do SHA 978d1de2c4a3e7136d0e92cc61e32fa7b0c3b5aa ainda pendente na última consulta.
- Próximos passos: concluir uma revisão estável sem novos commits concorrentes, verificar CI completo e os dois candidatos PG17; revisar segurança das funções alteradas, eventual aprovação exata de scanner, registrar migrations e ledger oficiais somente com evidência; finalizar escopo de backend/Control e cron, homologar expansões, trial e DNS/SSL real antes de merge/publicação. Nenhuma alteração SQL foi aplicada no Supabase oficial.

## Base confirmada e decisões do proprietário

- Repositório novofacebookjeancarlos-lang/nova-katalu; produção exclusivamente Worker nova-katalu, Supabase kzimrbknxnmczssirguu e domínio kataluu.com.br (dois u). Nunca alterar katalu.com.br.
- Release [47918961409](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47918961409), SHA 0f7c4ed365cb928ed843d01479aeebe4101d9ad0, candidato/deploy/diagnóstico financeiro concluídos com sucesso; SHA exato confirmado no health às 21:17 UTC. Etapas independentes joint-preview e independent-security ignoradas nessa execução, não contabilizar como aprovadas. P1 financeiro homologado segundo proprietário; não reconstruir.
- Banco consultado: 142 migrations, 87 tabelas públicas, todas com RLS habilitada, 9 lojas e 51 produtos. RLS habilitada não prova integralmente as políticas. Isolamento, jornada autenticada, Mercado Pago, Melhor Envio e Bling já aceitos pelo proprietário; apenas regressões concretas justificam reabertura. Preservar a implementação e os contratos.
- Proprietário confirma que as lojas e pagamentos existentes são de teste; dispensa backup/restauração nesta fase. Não confundir com autorização para alterar identidade, forjar liquidação, excluir registros indiscriminadamente ou dispensar segurança. production_sales_approved=true observado no banco; preservar estado e autoridade.
- Uma autoridade por domínio: commercial-core/commercial-ui para contratação; commercial_private.rights e contratos canônicos para direitos; financeiro Asaas existente; um escritor de estoque; motor marketplace compartilhado; Vitrina design system (src/styles.css, tokens.css, primitives.tsx/css). Não criar V2, fallback legado, novo sistema visual, nem duplicar tabelas/RPCs. CSS local por feature somente quando necessário; não competir com tokens e primitives.
- #211 integrou os lotes UI e marketplaces; #212 retirou adaptador OAuth ML que chamava uma RPC não instalada. Não restaurar esse arquivo sem aprovação e testes do contrato SQL.
- PRs #184–188, #194, #201, #202 e #209 encerrados administrativamente após compare main...head = behind, ahead_by=0, zero arquivos exclusivos. Histórico preservado. Não mesclar novamente. PRs documentais e outras propostas ainda devem ser comparados antes de fechar.

## Fila única vigente (ordem de trabalho)

| Ordem | Frente | Próxima ação verificável | Estado |
| --- | --- | --- | --- |
| 1 | Premium e autoridade comercial | Corrigir os prazos legados de domain/feed nas RPCs existentes, comprovar direitos pagos e vencidos; verificar ERP/Bling sem inventar oferta. | Dependências confirmadas, correção pendente |
| 2 | Filas de teste e projeções | Verificar flags efetivas do Worker e vínculos dos pagamentos; encerrar testes por mecanismo canônico auditável, sem ativação indevida; demonstrar projeções elegíveis processadas. | Diagnóstico parcial |
| 3 | Legado e CSS | Inventariar consumidores reais em Git e SQL, retirar apenas duplicações comprovadas; reduzir budget CSS e validar geometria/axe sem ampliar tolerâncias. | Pendente |
| 4 | Marketplaces | Completar apenas lacunas verificadas de ML, TikTok e Shopee; distinguir trabalho interno, documentação/credenciais pendentes e aprovação externa; testar ciclo real autorizado por canal. | Preparação publicada, não homologado |
| 5 | Repositório | Reconciliar demais PRs, eliminar duplicações de workflows só com paridade; manter este STATUS atualizado no mesmo PR de cada entrega. | Parcial |

## Evidências da prioridade 1 e 2 (07/12)

- SQL instalado: public.custom_domain_route_snapshot(uuid) e public.google_feed_access(uuid) usam public.upgrade_entitlement_allowed para autorização, mas calculam validUntil com subscriptions(kind=domain/google_feed), paid_until/grace_until e store_addon_pilots. Isso é autoridade temporal concorrente com commercial_private.rights(shop). Não basta apagar tabelas: substituir cálculo por cobertura canônica específica do serviço, inclusive limite da cobertura base/concessão e revogação; preservar expiração curta, restrições de host e isolamento. Testar ausência de direito, expiração, estorno, redução, concessão, escopo e cache. Referência de inventário anterior: PR #174, branch auditoria/e4-consumidores-premium; atualizar evidência antes de migrar.
- commercial_private.offer_definitions: addon.bling, addon.custom_domain, addon.google_shopping, addon.tiktok_shop, expansão produtos/fotos e service.ai.usage estão draft; três bases disponíveis. Draft não prova indisponibilidade de direitos já contratados; não liberar preços/direitos por inferência. Revisar visibilidade e capacidade efetiva.
- billing_private.jobs: 5 payment done, 5 payment quarantined IDENTITY_MISMATCH, 6 payment quarantined PAYMENT_RECONCILE; os 11 em quarentena não possuem store_id, mas correspondem à conta e ambiente atuais. São testes segundo o proprietário; não presumir que foram estornados, não reprocessar nem marcar pago sem vínculo confirmado.
- 2 domain e 2 google_feed queued, attempts=0, vencidas para processamento, lojas existentes, conta/ambiente atuais. src/features/platform-subscription/billing-durable-queue.server.ts:83–86,160–161 exige flags KATALU_CUSTOM_DOMAINS_ENABLED e BILLING_DOMAIN_PROJECTION_APPROVED para domain; KATALU_GOOGLE_FEED_ENABLED e BILLING_GOOGLE_PROJECTION_APPROVED para feed. Estado efetivo das quatro flags no Cloudflare NÃO VERIFICADO. Não habilitar às cegas. Projeção não é cobrança nova. Diagnóstico natural do release às 21:30 UTC: conta, carteira, fila, scan e internal_http 200. Isso não resolve casos individuais.
- Falha de produto antiga #156: save_catalog_product_cost existe como definer com EXECUTE authenticated; reabrir somente se a gravação autorizada atual falhar. Não conceder escrita direta.
- Nenhuma alteração de schema, flags, filas ou pagamentos nesta rodada.

## Evidências da prioridade 3 e 4

- CSS budget na main: 341 valores fora da escala (antes 2062), 37 !important, 130 classes duplicadas, 69 folhas. Fonte docs/ui-css-budget.json. O design system é único; a dívida mensurável ainda não foi zerada. Não apagar por nome ou contagem. Testes: tests/design-system-authority.test.mjs, scripts/check-css-ratchet.mjs, visual-authority-gate.yml. Manter marca por loja --shop-*.
- M1/M2 instaladas e motor multicanal validado em PostgreSQL 17 com provedor falso. 0 marketplace_jobs, 0 marketplace_listings, 0 commerce_order_listings em produção. MP e ME têm uma conexão de produção cada, sem expiração na leitura; Bling uma conexão. Aceite histórico preservado.
- registry.server.ts registra apenas Shopee/TikTok com unavailableRegistration (sandboxReady=false). Mercado Livre não registrado. Os contratos isolados, parsers, testes e UI já publicados não são conexão funcional. SQL proposta ML em docs/marketplaces/proposals/initial-ml-oauth.pg17.sql, não instalada; commercial_operational_access não aceita ML/Shopee. TikTok/Shopee ainda precisam de conexão real e operações específicas. A aprovação externa é relatada como pendente pelo proprietário, não verificada nos portais nesta sessão. Não inventar APIs/assinaturas nem ativar canais antes da aprovação e da segurança. Ver docs/marketplaces/integrated-readiness-20261207.md e m3b-initial-oauth.md.
- Próxima tarefa de engenharia: preparar correção da autoridade temporal premium em PR isolado com migration versionada e testes PG17; verificar flags de projeção no Worker e a causa dos jobs zero attempts. Em paralelo, CSS somente em frente separada. Nenhum novo projeto ou reconstrução geral.

## Protocolo de continuidade

Atualizar este documento no fim de cada entrega: SHA base/candidato/publicado, PR e estado dos checks; arquivos e evidências, tarefa concluída, bloqueio real e próxima ação. Usar NÃO VERIFICADO quando faltar prova; não tratar relatório antigo como estado atual. Só afirmar publicação após CI, deploy e SHA exato. Nenhuma tarefa deve ser considerada concluída por relato ou screenshot isolado. Não repetir tarefas aceitas pelo proprietário. Manter regras de segurança e arquitetura em AGENTS.md; decisões históricas conflitantes não substituem esta fila vigente. Não reiniciar a reconstrução.

Skills consultadas nesta rodada: writing-plans, systematic-debugging, requesting-code-review, verification-before-completion e Supabase. Revisão independente/subagente e checkout local não disponíveis nesta sessão; nenhuma execução local de testes ou alegação de correção funcional.

### Continuidade premium — migração instalada em produção
- Proprietário autorizou aplicação e publicação. PR #214, candidato 89c385e0039989030c8949f8bdb6aefe05ca9baa, run 47931636636: PostgreSQL 17 canônico, build, check, npm test, Gitleaks, Semgrep e MFA aprovados; matriz visual ainda em execução na consulta. Aplicação pelo conector Supabase (CLI local indisponível) retornou sucesso; ledger confirmou versão 20261207222252, nome premium_cache_authority, total 143 migrações. As duas funções consultam commercial_private.rights, não contêm store_addon_pilots e preservam EXECUTE exclusivo de service_role perante anon/authenticated. Nenhuma tabela, flag, pagamento ou registro de loja alterado. Materialização Git: supabase/migrations/20261207222252_premium_cache_authority.sql, blob exato da proposta validada. Cenário premium registrado como 45º teste obrigatório, fixture transacional revertida após execução. Próximo gate: CI e release da árvore materializada, comparação oficial de schema e confirmação do SHA. Não reaplicar migration; não declarar publicação do Worker antes da confirmação.

### Meu plano — correção de UX e contrato (08/12/2026)
- PR #216: R$ 5 confirmado como subscriptions.monthly_cents legado de cortesia, não oferta vigente. Catálogo público: 1490 e 1990 centavos, ambos 100 produtos e 5 fotos; oferta privada de teste 2990 centavos tem sales_enabled=false. Preservar histórico e não modificar direitos/cobranças. Visão compartilhada Meu plano/Turbine usa direitos ativos, não mensalidade legada. Seleção pública exclui ofertas privadas e códigos históricos. CSS usa componentes e tokens existentes; teste da data exclusiva e limite real. CI, inspeção visual e publicação pendentes. Sem alteração do banco. Katáluu IA permanece congelada no #215.

- Gate anterior: revisão de duas declarações SECURITY DEFINER do blob da migração premium em 20261207222252 registrada com ACL observada e PG17 aprovado no job 147028657864. Não é revisão independente por outro agente; não houve alteração de SQL, grants nem regras do scanner. Revalidar todos os checks do novo SHA.

- PR #216, SHA 617664149f2590e65d823c6f054ef81afe189c02: segurança, arquitetura, persistência e checkout aprovados (runs 48044338380, 48044338341, 48044338332, 48044338230). Run visual 48044338337: jornadas funcionais, acessibilidade, checkout, Control e vitrine aprovados; pixel diff reprovou apenas quatro capturas intencionalmente alteradas de Meu plano. Artefato 16160098570 baixado e inspeção antes/depois 375/768px e cortesia 390px realizada; 46/100 e 5 fotos, ausência de R$5 como cobrança. Fixtures usam valores sintéticos. Comparação local equivalente das 30 imagens Control e 27 públicas sem divergências acima do limite geral ou alteração de dimensões. Atualizadas apenas quatro exceções específicas com margem limitada (24% e 18%), sem desativar gate ou modificar aplicação. Sem migração de clientes, sem IA WhatsApp. Publicação ainda depende do CI/deploy da árvore integrada.

### Limite público de fotos — 08/12/2026
- Produção medida: loja cortesia 46 produtos, limite 5 fotos, 22 acima (10 acima de 15, máximo 71); contador existente reconciliado. 934 referências internas R2 na consulta global. Candidata 20261208123404_public_product_photo_limit.sql limita projeção de catálogo, autorização R2 e fonte Google Feed pela mesma lista de URLs distintas (galeria primeiro, variações por label/id); não apaga nem modifica originais. Proprietário autenticado mantém leitura; painel avisa sobre excesso. URLs externas, arquivos previamente baixados e referência independente de logo/categoria não são revogáveis por esta regra. Feed já materializado pode manter referência temporariamente, mas o acesso R2 revalida. Teste 46º obrigatório, sem produção alterada. CI pendente; PR #218 separado, reconciliar ordem de migrations antes de aplicar.

- Produção: migração das fotos aplicada via Supabase em 08/12/2026, versão real 20261208123404, blob 3a0fd83859a2e8265c96b2d5b07f719eb74a3ede. Run 48058015478 aprovado e oito workflows do SHA e044aa0 aprovados. Pós-verificação: 144 migrações; 51 produtos, 515 referências de galeria e 419 de variações intactas; 43 produtos públicos na loja de teste, máximo público 5, zero acima de 5; máximo privado 71. ACL de helper e media permanece negada a anon. Renomeação exata do arquivo para a versão gravada pelo Supabase, sem mudança SQL ou runtime. PR #218 ainda não instalado: será reconciliado com versão posterior e nova validação. Publicação do painel depende da main e do release obrigatório.

### Adicionais — fechamento comercial (08/12/2026)
- Banco consultado: addon.bling, addon.custom_domain, addon.google_shopping, addon.tiktok_shop, expansion.photos.plus5, expansion.products.plus100 e service.ai.usage estão draft e sem preço/disponibilidade publicados. Catálogo legado domain=499 centavos desabilitado não é autorização de preço atual. Não inventar preço nem ativar oferta; TikTok segue fora da venda até homologação. 
- Correção UI: redução/remoção agendada obrigatoriamente (inclusive cesta mista), input vazio não vira cancelamento, validação de quantidade e mensagem específica de versão indisponível. A autoridade financeira permanece server-side. Teste PG17 premium passa agora por definição, publicação pausada, tentativa negativa de cotação, habilitação e pausa de novas vendas preservando direito pago, além dos testes existentes. Nenhuma alteração hospedada. CI pendente.
- Bloqueio restante confirmado por leitura da função commercial_quote_bundle: exige versão corrente vendável de TODOS os itens, inclusive itens inalterados. Se Control pausar oferta ou publicar nova versão, a cesta de assinante antigo pode ficar bloqueada. Não substituir preços silenciosamente nem contornar pelo frontend. Exige correção coordenada quote/accept/finance/renewal e teste de versões históricas antes de liberar venda e repricing. Vitalício + adicionais também depende de fase própria. IA e migração de clientes permanecem congeladas.

- Correção do bloqueio de versões no PR #218: projected_items resolve o ID imutável por código/versão/centavos; quote_bundle mantém ou reduz itens do mesmo contrato pago mesmo com venda pausada ou preço novo. Novas compras e aumentos exigem oferta corrente; reprecificação de linha existente proibida (modelo atual tem uma linha por código, não comporta múltiplos preços por quantidade). Frontend utiliza IDs do contrato, não substitui preço. Aceite, revisão, hash, cálculo financeiro e renovação permanecem canônicos. Testes negativos e fixture de repricing acrescentados. Migração candidata 20261208120500_preserve_contracted_offer_versions.sql; NÃO aplicada, reconcile ledger/version antes de publicar. Sem alteração de preço real ou cobrança. CI e revisão pendentes.

- PR #218: run 48056567976, job 147443642893, replay canônico PG17 e cenários premium aprovados, reprovação em duas declarações privilegiadas pendentes de revisão (linhas 4 e 46 do blob fe430dbf827a54f251a4756bea2bc3d40412b834). Registrada revisão técnica individual, sem alterar regra. Corrigida consistência do botão de cotação e edição da cesta com o limite de quantidade da versão contratada; mensagens específicas de conflito de preço. Nova árvore precisa passar CI. PR #219 permanece separado; não aplicar versões fora da ordem.

- Migração de versões contratadas aplicada em produção em 08/12/2026, versão efetiva 20261208130118, blob fe430dbf827a54f251a4756bea2bc3d40412b834. Pós-verificação: 145 migrations, 3 ofertas, 1 item e 7 cobranças intactos, RPC de cotação service_role apenas, projeção privada sem acesso direto, regra instalada e limite público de fotos preservado. Run 48058493023 integrado aprovado; run 48058493080 falhou exclusivamente no download de imagem Docker do Gitleaks (connection reset, exit 125); outros scanners aprovados. Reconciliado com main d9493c2, preservando migração e testes de fotos. Não desativar scanners; novo release deve validar árvore integrada e fingerprint. Nenhum preço publicado ou cobrança criada.

## 09/12 — Homologação da Loja Demo

- HML-01 (P1) reproduzido com claims JSON e corrigido na versão 20261209110348, instalada no Supabase oficial. A autorização comercial continua obrigatória. Pedidos de retirada e entrega repetidos com a mesma chave retornaram o mesmo pedido por cenário, com rollback. Envio de WhatsApp não exercitado.
- HML-03 (P2) arquivamento reversível com estoque, histórico e consumo de cota preservados. Restauração mantém oculto. RPC testada em transação revertida. HML-04 (P2) remove categoria após confirmação SQL e ignora cargas anteriores. HML-05 (P3) removido Instagram do campo TikTok no rascunho e na publicação da Demo. Validação de URL no painel e rodapé. HML-02 fora do escopo.
- TypeScript, build e regressão local de escopo, direitos e links. Verificar o release da main e repetir as interações no navegador publicado. Revisão de permissões, Supabase, composição React e verificação de entrega.


### 2026-12-10 — Contratação paga
- Campanha de novos testes desativada no banco e respeitada pelas funções canônicas. Benefícios concedidos e cobranças existentes preservados.
- Catálogo R$ 14,90; Loja virtual R$ 19,90; +100 produtos R$ 2,90 e +5 fotos por produto R$ 4,90. Seleção de adicionais independente ou conjunta, com cotação canônica e uma assinatura.
- Deploy configura explicitamente gateway de produção e novas contratações. Nenhuma nova rota de cobrança.


### 2026-12-11 — Campanha de sete dias
- Reativação solicitada da configuração existente. Novos elegíveis veem sete dias grátis, mensalidade posterior, confirmação de dados e ativação; após confirmação canônica seguem ao painel. Checkout pago continua disponível para renovações e contas não elegíveis. Nenhum novo motor ou rota de cobrança.


### 2026-12-11 — Landing de aquisição low ticket
- Substituída a home institucional por quatro blocos: oferta/demonstração, benefícios, planos e dúvidas. Oferta e CTA leem a campanha comercial vigente e os preços publicados. Capturas reais existentes, links canônicos e cards comerciais compartilhados. Sem alterações no checkout, assinaturas ou lojas.

## 12/12/2026 — Parcerias, primeira etapa (sem publicação)

A decisão do proprietário substitui a venda mensal pública por acesso de parceiros. DAD-02 e SEG-10 preservam uma loja por conta e controle de acesso no servidor. UI-ACTION-01 mantém o sistema visual atual. Base 0c470a38, sem SQL ou mudanças no ambiente ativo.

- Alta, src/routes/checkout.tsx:1 e src/features/commercial-core/canonical-api.server.ts:70. Removida a venda pública e bloqueados catálogo de ofertas, teste e contratação pelo lojista. Preservados identidade, cancelamentos, conciliação e checkout do comprador.
- Média, src/components/merchant/navigation.tsx:33 e src/routes/acesso.tsx:10. Removidos links de plano, cadastro público na interface e acessos legados a extras. Mantidos login, recuperação, catálogo, produtos, pedidos, estoque, Mercado Pago e Melhor Envio.
- Testes locais em Node 24 com duas execuções simultâneas no máximo, 526 aprovados. TypeScript e build concluídos. Chromium com dados simulados em 390, 768, 1440 e 1920 para catálogo e loja, Pix e cartão. Login, recuperação e redirecionamentos verificados sem enviar e-mails. Corrigidos testes de interface desatualizados, inventário de cinco migrações no teste histórico e sintaxe do erro de frete para execução direta pelo Node.
- Antes da publicação validar provisionamento de loja vitalícia pelo Control, acesso direto a Auth e RPCs, tratamento dos contratos preexistentes e fluxo real em homologação. Nenhum acesso convertido. Não há novo painel de parceiros nesta etapa.

### Correção de escopo em 12/12/2026
Domínio próprio permanece em Minha loja para catálogo e loja virtual. Removidas chamadas de contratação da tela de DNS. A autorização continua no servidor. TypeScript, 13 testes e Chromium com respostas simuladas em 390 e 1440 px aprovados. Sem alteração real de DNS ou certificado.

## 12/12/2026 — Vitrine V2, etapa 1
DAD-07 e SEG-16. Home opcional no seletor, demonstração /loja/~vitrine2 com 20 tênis e componentes de produto e sacola preservados. Sem publicação ou alteração das lojas. A migração 20261212163155 (versão efetiva registrada no Supabase) amplia as duas listas de layouts aceitos e deve ser aplicada antes da disponibilização. As funções foram ensaiadas em PostgreSQL 16 isolado com dependência de rodapé simulada. Funções de normalização verificadas no Supabase de produção; a publicação do Worker permanece pendente. Dados reais de avaliações e rastreio não foram inventados.
Node 24, 526 testes, TypeScript e build aprovados. Chromium 1600 e 390, navegação por numeração, categoria, busca e produto, sem estouro de largura. Arte e produtos demonstrativos diferem da referência de futebol.

## 12/12/2026 — Release conjunto solicitado pelo proprietário
Consolidação de #247 e #248. A decisão de 12/12 autoriza a publicação dos dois após validação. Ajustes de foco, sacola, navegação por teclado, espaçamento em celular e FAQ. Inventário unificado de migrações, revisão dos oito limites SQL e escrita do artefato local. Os testes de navegador passam a exigir login e ausência de venda nos caminhos legados. Testes de pedidos dos consumidores preservados. Não converter contratos nem excluir lojas.


## Missão corrente — Emenda 12

Branch `reconstrucao-visual/lojista-integral`, fundada em #335 e incluindo #332. Main publicada permanece `9f4a9678ec035ead014461c31081f59a27574c92`. Proprietário autorizou execução integrada e não autorizou merge/deploy. Inventário e continuidade: [Emenda 12](reconstrucao/EMENDA-12-LOJISTA-INTEGRAL.md). Validação parcial 99/99 em `e6c70be`, run 49707594644. Candidato posterior remove 12 CSS sem consumidores; matriz final e homologação integral ainda obrigatórias. Não declarar conclusão com pendências.

- Emenda 12: matriz ampliada aos fluxos restantes de escrita (ver registro versionado), verificação CI e revisão independente pendentes. Nenhum merge/deploy.

- Emenda 12: divergência de serialização palette corrigida somente na fixture, com asserção JSON estrita. Run 49765734146 confirmou retomada do estoque no artefato 360px; matriz interrompida antes dos demais fluxos. Sem publicação.

- Emenda 12 / PR #336: correção de serialização validada nas jornadas; ajuste de seletor de compra e auditoria de isolamento visual nos destinos reais em validação. Nenhum merge/deploy.

- PR #336: matriz funcional integral aprovada no SHA 357e6b1b8aecb1a76883080c2daeee64e87c1d06 (49769824431). Atualização de seletores legados de formulários/autoridade visual; sem merge ou deploy, gates do novo SHA pendentes.

- PR #336 — iteração dirigida: 9/9 formulários/feedback, Control restaurado e 18/18 cliques, 7/7 jobs, comparação Control 27/27. Migração da referência visual fixa (33 cenas nominalmente justificadas, 60 comparações obrigatórias sem tolerância nova), evidência run 49783500319. Publicação bloqueada até parecer do SHA final e autorização.
