# Diagnóstico CSS — baseline 07/12/2026 (main 244e095c)

## Método e evidências
Inventário da árvore GitHub do commit `244e095c`: **70 arquivos CSS** (69 sob `src/` + 1 fixture CSS em `tests/`). O teste existente `tests/ui-visual-authority.cjs` mede espaçamentos de checkout/financeiro, overflow horizontal e quantidade de ícones; não equivale a uma captura real autenticada do painel. O workflow **já existente** `.github/workflows/visual-authority-gate.yml` agora reúne o gate, inventário e screenshots de fixture e das rotas renderizadas com autenticação **simulada**, em 375/768/1280, para main e PR. A execução é evidência de renderização, **não** de login real de cliente em produção; capturas reais com conta do proprietário ainda são **NÃO VERIFICADAS**.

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
- **Corrigido nesta fundação:** os aliases `--canvas`, `--surface`, `--text`, `--muted`, `--line`, `--accent` e `--ref-*` foram removidos de `tokens.css` após migrar os consumidores CSS identificados em `banner-manager.css`, `merchant-tables.css` e `select.css`. Um teste varre todos os arquivos CSS de `src/` para impedir reaparecimento.
- Escala declarada contém 4/8/12/16/20/24/28/32/40/48/64px, enquanto a escala-alvo é 4/8/12/16/24/32/48px. `--vt-space-5/7/10/16` permanecem temporariamente para não quebrar consumidores existentes.
- `commercial-ui.css` ainda usa valores soltos (22px, 14px, 9px, 5px etc.), a serem migrados pelo PR #180. O padrão `margin-top` e seu override de `margin-top:0` da `.commercial-action-bar` **foram removidos na fundação**, conservando o `gap` parental do `Panel`.
- `primitives.css` já define `.vt-card`, `.vt-panel`, `.vt-button`, `.vt-inline-status`; criar outra implementação dessas classes seria duplicação.
- `src/styles.css` ainda faz composição entre classes `.button`, `.kat-action`, `.access-submit`, `.kd-primary`; impedir introdução de novo prefixo, migrar consumidores no próprio PR de tela.

## Inventário quantitativo pendente
O inventário automatizado (`node scripts/ui-css-inventory.mjs`, opção `--summary`) registra arquivo, linhas, prefixos, valores, `!important`, seletores duplicados e candidatos sem uso. A aferição geral em CI permanece necessária: contagem preliminar de **2.148** ocorrências numéricas fora da escala (regex simplificada; inclui fontes), **37** ocorrências de `!important` na main, e **69 CSS de produto + 1 fixture = 70**. Esses valores não indicam dívida zerada. O novo gate compara, por arquivo e declaração, o CSS do PR com o Git baseline; ele **impede aumento da dívida**, não finge que a dívida histórica desapareceu. Classes dinâmicas exigem revisão manual antes de delete.

## Componentes repetidos e estratégia
- Card: `vt-card` já existe; reutilizar em vez de criar novas superfícies.
- Ação: `ActionButton` já existe; `ActionBar` novo padroniza espaçamento do pai.
- Aviso: `InlineStatus` desenha um ícone; `Alert` novo delega a ele, sem ícone adicional.
- Campo: `Field` já existe; `Stack` e `Section` agrupam campos e cabeçalhos.
- Tabela: `DataTable` já existe; `StatGrid` agrega métricas sem definir um segundo card.
- Remoções de **outros** arquivos e tokens legados (`--vt-space-5/7/10/16`) continuam bloqueadas até prova de zero uso, busca em classes geradas dinamicamente e regressão visual. A auditoria de aliases sem prefixo está protegida por teste.

## Riscos e faseamento
Fundação estende **o mesmo arquivo** de primitives, tokens e gate visual da main; não introduz segundo sistema. Não representa migração total de ~70 arquivos. Grupo 1 `/checkout` e financeiro usa rótulos centralizados já presentes em `contracts` e precisa de teste com dados realistas sem modificar pagamentos.
