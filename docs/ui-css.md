# Autoridade CSS da plataforma Katáluu

**Uma fonte:** `src/ui/vitrina/tokens.css` define cores, espaçamentos, pesos, tipografia, raios, sombras, largura de conteúdo e alvos mínimos. `src/styles.css` é a entrada global. Arquivos CSS podem ficar ao lado dos componentes, mas não criam novos temas.

**Espaçamentos oficiais:** 4, 8, 12, 16, 24, 32, 48 px (`--vt-space-1/2/3/4/6/8/12`). Use `gap` nos pais (Stack, Cluster, Section, ActionBar) para separar irmãos. Não introduza novas margens verticais nos filhos. Tokens legados `--vt-space-5/7/10/16` e aliases sem prefixo ainda têm consumidores, e só serão removidos mediante migração comprovada.

**Primitivos:** `PageShell`, `Section`, `Stack`, `Cluster`, `Card`, `ActionBar`, `StatGrid`, `Alert` em `src/ui/vitrina/layout.tsx`, além de `Panel`, `Field`, `ActionButton`, `InlineStatus` e `DataTable`. Use `vt-` em classes novas e não recrie uma variante local de botão ou alerta. `Alert` utiliza um único ícone via `InlineStatus`.

**Vitrine de cada loja:** `src/features/storefront/**` mantém cores `--shop-*` e os dois layouts Clássico/Moda. Não aplicar cores da plataforma às vitrines; unificar apenas sua escala de distância.

**Gate:** `node scripts/check-ui-css.mjs` bloqueia novas propriedades de espaçamento/raio/fonte fora de tokens, cores hexadecimais soltas, `!important` e prefixos legados introduzidos no diff. O estoque anterior de problemas não está dispensado: deve ser removido grupo a grupo, com prova de uso e screenshots. Uma alteração só de documentação não cria dívida visual.

**Aceitação:** para cada grupo de telas, anexar 375/768/1280 antes e depois; Playwright, axe, typecheck, build, testes. Não confundir teste sintético de componentes com jornada autenticada. Um PR por grupo, sem negócio, banco ou migrações.
