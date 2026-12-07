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

## Revisão de autoridade única (antes do merge)
- A autoridade já existia: `docs/fundacao/eva/ui-css-authority.md`, `tests/design-system-authority.test.mjs`, `.github/workflows/visual-authority-gate.yml`.
- Desfeita a criação paralela de `docs/ui-css.md`, `ui-css-evidence.yml`, `layout.tsx` e `layout.css`; responsabilidades fundidas a `primitives.tsx/.css` e ao gate existente.
- Aliases sem prefixo e `--ref-*` removidos do token oficial depois de migrar consumidores CSS identificados; teste de regressão verifica todos os CSS em `src/`.
- Corrigido `margin-top + margin-top:0` de `.commercial-action-bar`; autoridade de espaçamento fica no `Panel`.
- 37 workflows originais: nenhum workflow histórico removido sem prova; sobreposições inventariadas na autoridade visual.
- Gate incremental de escala rodará em CI; dívida histórica ainda não está zerada. Screenhots em 375/768/1280 são capturas de interface renderizada com fixtures, não autenticação real de cliente.
- PRs #179 e #180 abertos; **sem merge, sem deploy** até checks e inspeção de evidências.

## PR #180 checkout/financeiro (dependente de #179)
- Componente ActionBar único via primitives; nomes amigáveis usam mapa canônico existente.
- CSS do grupo `commercial-ui`, `initial-checkout` e `pix-checkout` agora usa escala vt sem valores fora da escala, hex soltos ou !important; teste `ui-commercial-css-scale.test.mjs` impede regressão.
- Provas de tela renderizada e CI completo ainda devem ficar verdes e ser inspecionados. Nenhuma regra financeira mudou.

### Release da fundação #179 — evidência de produção
- Merge main: `2889b3fa6a75b052e396a74508e3c099ac10fa5e`.
- GitHub Actions release `47803852421`: `homologar/candidate=success` e `publicar=success`.
- Etapas do Worker: Wrangler deploy **success**, `/api/health` com SHA publicado **success**, conferência de flags financeiras **success**.
- A verificação financeira recorrente é independente do healthcheck e ainda pode falhar; **não** abrir quarantined jobs por este deploy.
- #180 é o próximo grupo visual, pendente de CI green/merge/healthcheck; #181 docs separado.

## Releases #179 e #180 — auditoria de publicação
- #179 merge `2889b3fa6a75b052e396a74508e3c099ac10fa5e`, release `47803852421`: Wrangler e `/api/health` aprovados.
- #180 merge `676cbd82ba439efb046f8e9b0b311b11d10c250c`, release `47806354085`: primeira tentativa falhou por divergência de SHA no health; reexecução do job aprovou Wrangler, saúde e conferência de bindings no mesmo SHA.
- #181: exclusivamente relatório de dependências e diagnóstico financeiro em leitura; sem mutações em faturamento, banco, chaves ou filas.

## PR #182 — catraca e codemod (ainda não publicado)
- Gate versionado `scripts/check-css-ratchet.mjs` compara TODOS os CSS contra `origin/main` por arquivo e total; orçamento exato em `docs/ui-css-budget.json` = 2.062 fora da escala, 37 ocorrências `!important` distribuídas em 25 linhas, 131 classes duplicadas e 69 folhas CSS.
- A cada redução o teto exato deve baixar no mesmo PR; aumento por arquivo ou aumento do total reprova. `scripts/ui-css-codemod.mjs` processa lotes com exceções justificadas. `scripts/ui-css-pixel-diff.py` compara screenshots 375/768/1280 com tolerância e registra diferença de altura.
- Matriz dos 37 workflows em docs/fundacao/eva/ci-workflows-consolidation.md. Nenhum removido sem paridade. PRs de lotes #183-187 em draft, ainda não integrados.

## Bloqueio do release #182 — correção de segurança de tooling (sem bypass)
- #182 foi integrado na `main` (SHA `fe658c951ecc644eef313aaa7e754732e5e626ad`), com quatro checks de PR verdes, **mas NÃO foi publicado**: release `47818494370` reprovou no scanner Semgrep obrigatório antes do deploy.
- Evidência em `semgrep/review.json`: três operações novas de escrita em scripts de UI (`check-css-ratchet.mjs` e `ui-css-codemod.mjs`) e parsing parcial da expressão de SHA base em workflow. Aprovações antigas de testes GoTrue/loopback permanecem válidas; não são a causa do bloqueio.
- Correção nesta branch: ferramentas de CSS ficam estritamente read-only, emitem orçamento JSON ou patch para revisão explícita, e o workflow recebe SHA base por `env`. Não há mudança de regras ou exceções do scanner.
- Não publicar a nova fundação sem homologação do scanner, deploy e `/api/health` no mesmo SHA. A produção anterior (#181) permanece a última publicação confirmada.

## Marketplaces — continuidade 07/12/2026
- #190 documentação revisada, CI estrutural verde, não integrado. #191: ensaio sintético PG17 aprovado; gate canônico falhou inicialmente por inventário e depois por ausência da entrada Eva; correção no SHA dddb7483e632a35c9df9221ec05c8ffb31e3b7ac, conferir CI final. Produção PG17.12, ledger 20261207004319, M1 ausente. Baseline somente leitura: 1 conexão MP + 1 ME; 8 tentativas MP + 13 ME. Sem branch de backup real, sem aplicação, merge ou deploy.
- M2a: núcleo desacoplado e fixture mock em PR independente, sem runtime/schema dependente, estado MOCKADO/PARCIAL. M3/M5 bloqueados por referências integrais inacessíveis; M4/M6 ainda não iniciadas. Nenhuma operação externa.
- Próximos 3 passos: (1) confirmar todos gates #191 e restaurar backup real em destino isolado sem cron/webhooks ativos; (2) comparar schema/contagens, testar rollback e smoke MP/ME, aplicar M1 somente se condições cumpridas; (3) concluir bindings M2b e concorrência PG17, depois M4 e adaptadores somente com documentação integral. Financeiro permanece frente separada prioritária.

## Marketplaces — checkpoint de continuidade (07/12/2026)
- #191 SHA dddb7483e632a35c9df9221ec05c8ffb31e3b7ac: 7/7 gates verdes; 426 testes, replay canônico PG17 156 migrations sintéticas e ensaio M1 isolado aprovado. Sem cópia de backup REAL restaurada: M1 NÃO aplicada/mergeada, #190 também não integrado. Produção preservada.
- #192 SHA e3e1b36ae9efa0c617da7e5b3f810946c027c39a: 2/2 checks verdes, 436 testes gerais e 10 mock marketplace; replay PG17 155 migrations da main. M2a MOCKADO/PARCIAL, M2b bind/cron/concorrência real bloqueados por M1. M4 painel não iniciado; RPC commercial_operational_access ainda aceita somente integration.tiktok_shop entre os três e M2 não fornece operações reais.
- M5 esqueleto de Shopee/TikTok fail-closed em PR empilhado, sem protocolo; M3/M5 implementação bloqueada por docs integrais inacessíveis; M6 bloqueada por documentação, cadastro/aprovação e credenciais. Não há canal homologado.
- Financeiro #193 separado: 5 IDENTITY_MISMATCH, 6 PAYMENT_RECONCILE, 4 projeções queued com zero tentativas. Sem reprocessamento. Próximos 3 passos: (1) operador disponibilizar backup real recente restaurado em destino isolado sem efeitos externos, e diagnóstico sanitizado do cron/carteira prioritário; (2) executar diff/contagens/rollback M1, aplicar só se todas condições e smoke MP/ME cumpridas; (3) M2b com authorities existentes e concorrência PG17, M4 canônica, M3/M5 somente com docs integrais e M6 em teste autorizado.
