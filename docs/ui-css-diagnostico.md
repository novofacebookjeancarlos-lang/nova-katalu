# Diagnóstico CSS — baseline 07/12/2026 (main 244e095c)

## Método e evidências
Inventário da árvore GitHub do commit `244e095c`: **70 arquivos CSS** (69 sob `src/` + 1 fixture CSS em `tests/`). O teste existente `tests/ui-visual-authority.cjs` mede espaçamentos de checkout/financeiro, overflow horizontal e quantidade de ícones; não equivale a uma captura real autenticada do painel. O workflow `ui-css-evidence.yml` executará screenshots de fixture em 375/768/1280, de main e PR, anexando artefato ao run. Capturas de todas as rotas autenticadas ainda são **NÃO VERIFICADAS**.

## Inventário e responsáveis
- Entrada única: `src/styles.css`, importa tokens e primitives.
- Autoridade: `src/ui/vitrina/tokens.css`, `primitives.css`, `action-feedback.css`, folhas de painel/motion.
- Autenticação: `src/features/auth/access.css`; checkout/financeiro: `src/features/commercial-ui/{commercial-ui,initial-checkout,pix-checkout}.css`.
- Control: `src/features/control/{control,control-access,accounts,design-system,reports}.css`.
- Painel lojista: `src/components/merchant/*.css`, `src/features/{merchant-ai,orders,customers,commerce,platform-subscription,bulk-ai,erp-export,google-feed,store-setup}/*.css`.
- Landing: `src/features/landing/*.css`.
- Vitrine pública isolada: `src/features/storefront/layouts/**/*.css`, `src/features/storefront/shared/*.css`; branding `--shop-*` preservado.
- Outras folhas: `src/styles/*.css`, `src/components/*.css` e checkout da vitrine `src/features/storefront-checkout/*.css`.
- Fixture: `tests/fixtures/merchant-commerce-harness.css` não é uma folha do produto.

## Problemas confirmados no código
- Em `tokens.css` persistem aliases `--canvas`, `--surface`, `--text`, `--accent`, `--ref-*`: são consumidores históricos; excluir sem migrar quebra layout.
- Escala declarada contém 4/8/12/16/20/24/28/32/40/48/64px, enquanto a escala-alvo é 4/8/12/16/24/32/48px. `--vt-space-5/7/10/16` permanecem temporariamente para não quebrar consumidores existentes.
- `commercial-ui.css` usa explicitamente `padding:22px`, `padding:14px`, `gap:9px`, `gap:5px`, `border-radius:9px` e `margin-top` na `.commercial-action-bar`.
- `primitives.css` já define `.vt-card`, `.vt-panel`, `.vt-button`, `.vt-inline-status`; criar outra implementação dessas classes seria duplicação.
- `src/styles.css` ainda faz composição entre classes `.button`, `.kat-action`, `.access-submit`, `.kd-primary`; impedir introdução de novo prefixo, migrar consumidores no próprio PR de tela.

## Inventário quantitativo pendente
Contagem por valor **em todos os arquivos**, lista de todo `!important`, quem importa cada folha, classes dinâmicas, seletores duplicados e lista de classes sem uso **não foram validados integralmente nesta abertura**; números relatados pelo solicitante (132x 10px, 29 important etc.) são hipóteses de baseline, não medição independente. O comando `npm run check:css -- --inventory` permite gerar os arquivos e suas violações no runner; completar a análise por seletor e className antes de excluir CSS.

## Componentes repetidos e estratégia
- Card: `vt-card` já existe; reutilizar em vez de criar novas superfícies.
- Ação: `ActionButton` já existe; `ActionBar` novo padroniza espaçamento do pai.
- Aviso: `InlineStatus` desenha um ícone; `Alert` novo delega a ele, sem ícone adicional.
- Campo: `Field` já existe; `Stack` e `Section` agrupam campos e cabeçalhos.
- Tabela: `DataTable` já existe; `StatGrid` agrega métricas sem definir um segundo card.
- Remoções de arquivos ou aliases estão bloqueadas até prova de zero uso, busca em classes geradas dinamicamente e regressão visual.

## Riscos e faseamento
Fundação introduz componentes, tokens sem remoção insegura, gate de regressões e captura em CI. Não representa migração total de ~70 arquivos. Grupo 1 `/checkout` e financeiro usa rótulos centralizados já presentes em `contracts` e precisa de teste com dados realistas sem modificar pagamentos.
