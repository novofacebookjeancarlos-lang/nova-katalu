# Compatibilidade e histórico da autoridade CSS anterior da Nova Katáluu

> **Emenda 11:** o contrato de novos componentes é [F1 — Fundação integrada](../../reconstrucao/F1-FUNDACAO-INTEGRADA.md). Este documento registra a arquitetura anterior, os controles de regressão que continuam obrigatórios e as condições de remoção do legado. As referências `vt-*`, Remote/TailAdmin e componentes antigos abaixo **não autorizam novo código**. Preservar proteções, verificação de consumidores e histórico.

## Decisão permanente

A arquitetura não é "um único arquivo CSS gigante". É **uma única autoridade de estilo e carregamento global**, com módulos locais por feature:

1. Entrada global: `src/styles.css` é o único stylesheet ligado por `src/routes/__root.tsx`. Reúne Tailwind base, fontes, `src/ui/vitrina/tokens.css`, select, tabelas, primitives e marca, sem múltiplos links.
2. Tokens: `src/ui/vitrina/tokens.css` controla cores, superfícies, tipografia, raio, sombra, movimento, e a escala de espaçamento de 4 até 64px. `var(--vt-space-4)` = 16px.
3. Componentes centrais: `src/ui/vitrina/primitives.tsx` e `primitives.css`; `Panel` fornece `vt-panel` com `display:grid`, `gap` 16px e header sem margem duplicada. Ações usam `ActionButton` e feedback usa `InlineStatus`, com ícone integrado.
4. CSS por feature: mantém escopo local; **não define novo tema global**. A vitrine de cada cliente permanece isolada com tokens `--shop-*` e layouts Moda/Clássico próprios.
5. Exibição financeira: converter códigos de apresentação internos para rótulos legíveis, sem alterar IDs, valores, autorizacões, pagamentos ou contratos.

## Prevenção de regressões

- `node --test tests/design-system-authority.test.mjs`
- `npm run check`, `npm run build`, `npm test`
- `node tests/ui-visual-authority.cjs`: Chromium em 390/768/1440/1920, validando espaço entre cabeçalho/corpo, ação/título, título/fatura e checkout/Pix; overflow e ícone único.
- `node tests/ui-merchant-final-visual.cjs`: oito áreas do lojista, dois modos e quatro tamanhos; adicionada a assinatura paga preenchida, com histórico de faturas.
- `node tests/ui-control.cjs` e `node tests/ui-storefront-transparent.cjs`: testes de Control e vitrine/checkout.
- Workflow `.github/workflows/visual-authority-gate.yml` executa essas verificações em PRs de UI e publica screenshots. Exigir revisão humana de alinhamento, densidade e legibilidade antes de declarar todas as rotas visualmente aprovadas.

## Proteções

Não apagar arbitrariamente arquivos específicos de funcionalidades, dados de lojistas, imagens, componentes aprovados ou a plataforma antiga `katalu.com.br`. CSS duplicado deve ser removido **após** verificar os consumidores e conservar paridade, não por mera contagem de arquivos. Não liberar valores, permissões ou pagamentos dentro da missão visual.

A captura sintética valida invariantes geométricos, não substitui a inspeção da interface real. Registrar a cobertura ainda não verificada explicitamente.

## Padronização reforçada — 07/12/2026

Arquitetura **única**: entrada `src/styles.css`, tokens `src/ui/vitrina/tokens.css`, componentes `src/ui/vitrina/primitives.tsx` e CSS `primitives.css`. Os componentes PageShell, Section, Stack, Cluster, Card (superfície `vt-card`), ActionBar, StatGrid e Alert (alias do `InlineStatus` com um único ícone) pertencem à **mesma lista e arquivo**, sem segunda pasta/layout. Não existe segundo workflow de autoridade.

Escala alvo para novo código: `--vt-space-1/2/3/4/6/8/12` = 4/8/12/16/24/32/48px. Tipografia, pesos, cantos, sombras, larguras e controles estão em `tokens.css`; classes novas usam `vt-`. `--shop-*` permanecem isolados por loja. Espaçamento entre irmãos deve pertencer ao pai por `gap`, e a área de ações usa `ActionBar`.

### Gate de CSS

O workflow **existente** `.github/workflows/visual-authority-gate.yml` executa `npm run check:css`, `node --test tests/design-system-authority.test.mjs`, testes e capturas Playwright. `release-production.yml` conserva seu gate de release. O script `scripts/check-ui-css.mjs` bloqueia violações novas em CSS; o modo `--inventory` detalha dívida legada para migração por telas. Valores ou aliases antigos só podem ser retirados depois de provar ausência de consumidor.

### Screenshots e aceitação

O mesmo workflow registra, em artefatos de CI, antes/depois (fixture) em 375/768/1280 e executa os testes de painel autenticado simulado e Control já existentes. **Captura com fixture não é sessão real de cliente**. Condição de merge: check verde, teste axe, inspeção humana das três larguras e inexistência de problemas de overflow/ícones duplicados.

## Inventário dos 37 workflows da main — fusão proposta, sem apagar gates

Leitura dos caminhos e de 12 YAMLs relevantes em 07/12/2026. **Base: 37 workflows. Atual: 37**, após remover o workflow duplicado `ui-css-evidence.yml` introduzido no PR #179 e incorporar o que ele fazia a `visual-authority-gate.yml`. A contagem não é meta para desabilitar verificações.

| Sobreposição | Evidência do workflow | Destino proposto | Condição de retirada |
| --- | --- | --- | --- |
| `visual-authority-gate.yml` + `miguel-panel-final-ui.yml` | Ambos executam typecheck, build, Playwright e `ui-merchant-final-visual.cjs`; o segundo é acionado somente em branch histórica | Manter o gate visual como autoridade, incluir screenshots da branch antiga como teste registrado | Evidência de matriz completa + PR com todos os checks |
| `visual-authority-gate.yml` + `miguel-adminshell-unified.yml` | Ambos usam Chromium e testes de painel; adminshell roda em branch específica | Incorporar `ui-merchant-admin-shell-unified.cjs` e `ui-panel-layout.cjs` no gate unificado | Não perder cenários de shell |
| `reconstruction-miguel-ui.yml` | Roda `ui-reconstruction`, `ui-panel-layout`, `ui-control` e trial, no fluxo de integração | Centralizar testes visuais no gate existente, manter teste de trial no grupo de jornada | Cobertura do CI de integração confirmada |
| `checkout-unified-check.yml` + `checkout-transparent-ui.yml` | Ambos usam teste de checkout público em Playwright; caminhos/branches diferentes | Execução de checkout no gate visual e de pagamentos no CI financeiro separado | Comparar disparadores e casos sob `tests/`, não colapsar pagamentos na UI |
| `eva-visual.yml` + `eva-visual-integrated.yml` | Gatilhos exclusivos da branch histórica de Eva, mas comandos e artefatos divergem | Auditar passo a passo contra `reconstruction-integrated.yml` antes de remover | Prova de paridade, não só nome parecido |
| `quality.yml`, `reconstruction-integrated.yml` e `release-production.yml` | Compartilham build/check, mas quality é reutilizável e release tem gates de schema e publicação | Preservar os três enquanto análise de dependências não estiver completa | **Nunca** desabilitar segurança, PG17, segredos ou deploy healthcheck |

Workflows de PostgreSQL 17, estoque, Auth, Asaas, segurança, backup e publicação são **fora do escopo de remoção visual**. Um workflow específico de uma branch antiga pode continuar sendo disparado manualmente. Não apagar só porque o branch não está ativo.

**Regra de fusão:** cada remoção futura precisa registrar nome/trigger, lista de passos, caminho para equivalência, run verde no mesmo SHA e ausência de cobertura perdida. Até lá, os 37 arquivos permanecem.

## Catraca monotônica da dívida CSS

O limite está armazenado em `docs/ui-css-budget.json` com chaves `offscale`, `important`, `duplicateClasses` e `cssFiles`. `scripts/check-css-ratchet.mjs` mede todos os arquivos `src/**/*.css`, compara com o conteúdo do **merge-base do Git** (não apenas os arquivos alterados), e falha se qualquer **arquivo** aumentar os valores fora da escala, `!important` ou quantidade de classes duplicadas, ou se o total global aumentar. Se as ocorrências caírem, o budget precisa baixar para o valor exato do projeto, senão CI falha. O script é **somente leitura**: `node scripts/check-css-ratchet.mjs --print-budget > /tmp/css-budget-proposto.json` emite um novo orçamento para revisão. Depois de revisar, copie o JSON para `docs/ui-css-budget.json` no mesmo PR. `node scripts/check-css-ratchet.mjs` verifica o teto exato e impede regressões. Isso obriga a diminuir a dívida a cada PR que reduza valores, sem deixar o limite artificialmente alto para futuros PRs. 

Exemplo: limite original `offscale=2148`; após migrar grupo checkout para `2062`, o PR seguinte que instalar a catraca grava o novo teto. Os testes e visuais continuam no mesmo `visual-authority-gate.yml`.

## Codemod sem escrita implícita e segurança do release

`node scripts/ui-css-codemod.mjs --group panel` exibe relatório JSON. `node scripts/ui-css-codemod.mjs --group panel --patch > /tmp/panel-ui.patch` emite um patch unificado puro; `git apply --check /tmp/panel-ui.patch` verifica a aplicação e `git apply /tmp/panel-ui.patch` só escreve CSS mediante comando explícito de revisão. O script de análise não escreve em arquivos arbitrários nem contém chamada a shell.

O scanner obrigatório do release #182 identificou três novas operações `fs.writeFileSync` em scripts de UI e um parsing parcial de YAML. Este ajuste **remove os sinks de escrita da própria ferramenta** e entrega o SHA base por variável de ambiente tipada. Não altera o scanner, allowlist de segurança, contratos, pagamentos, Supabase ou permissões; o deploy segue bloqueado até todas as verificações de segurança passarem.
