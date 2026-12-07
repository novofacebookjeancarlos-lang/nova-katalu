# STATUS — Nova Katáluu
Atualizado: 2026-12-07 — frente UI exclusiva.
Main de referência: `244e095c80be2b45c91a05569346df6230c018b2`.
PRs #169 e #171: integrados à main.
Migration `20261206233011_canonical_storefront_layouts`: presente no ledger do Supabase. Os 9 registros em `public.stores`: **0 draft geral, 0 published geral, 0 layouts não canônicos**. Momento exato de aplicação em relação ao merge #169 não confirmado pelo ledger sem timestamp de aplicação.
UI em andamento: PR exclusivo `ui/fundacao-css-unificada-20261207` para `src/ui/vitrina/layout.tsx`, `layout.css`, tokens centralizados e gate.
Diagnóstico: `docs/ui-css-diagnostico.md`; 70 arquivos CSS no repositório (inclui fixture).
CI: workflow `ui-css-evidence.yml` cria screenshots de fixture antes/depois em 375,768,1280, além de typecheck/build e gate; execução e resultado dependem de abertura de PR. Capturas autenticadas de todas as telas pendentes.
Não alterar banco, migrações, cobranças, credenciais, plataforma original nem flag de vendas.
Riscos: aliases/valores legados com consumidores, sem remoção até prova. CSS gate inicialmente incremental, não prova dívida zero.
Próximos passos: (1) CI e evidência no PR fundação, (2) inventário completo por arquivo e seletor, (3) PR isolado `/checkout` e financeiro.

## Grupo checkout/financeiro — PR #180 (dependente da fundação)
- Ajuste de layout: ActionBar canônica e nomes comerciais amigáveis em cotação, cards por tokens.
- O mapa canônico de nomes e status já existia na main; não o duplicar nem alterar neste PR.
- Testes reais de código renderizado dependem de CI; telas com dados de fixture não validam cobrança real.
