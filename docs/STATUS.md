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

## Marketplaces M1 — 07/12/2026
- Proposta aditiva em PR independente da M0 #190: CHECKs de conexão/tentativa, identidade externa, vínculo e fila/inbox única, RLS/ACL. Workflow PG17 isolado com fixture e backup/rollback sintético; aprovação exige resultado do SHA e revisão independente. Nenhuma alteração no banco real; aguardar OK explícito antes de aplicar. M2 não iniciado. Ao integrar M0/M1, preservar ambas as entradas de STATUS.

## Marketplaces M2b — 07/12/2026
- M1 #191 integrada em e6095101b5ffcc491542ddde0d6665e9f892b7b3, migration instalada por autorização expressa do proprietário sem backup real; ledger 139/139, 2 conexões e 21 tentativas preservadas. Release oficial 47826694750: homologar/candidate e publicar aprovados; SHA e6095101b5ffcc491542ddde0d6665e9f892b7b3 no Worker, diagnóstico financeiro separado em andamento. M2 #192 atualizado com persistência por RPCs sobre marketplace_jobs, commerce_channels, orders, commerce_order_listings e commerce_apply_stock_operation, broker único de OAuth e composição sandbox fail-closed. Duas migrations M2 (RPCs/estoque e projeção) apenas em branch, sem aplicação real. Gates e ensaio concorrente PG17 pendentes. M3/M5 sem APIs inventadas, M4 ainda pendente. Financeiro #193 independente.
- Próximos passos: (1) validar replay/concorrência M2b em PG17 e revisar segurança/fluxo de token; (2) aplicar nova migration somente após aprovação específica e gates, antes do código dependente; (3) integrar cron/rotas quando existir adapter documentado e direitos canônicos. Nenhum canal homologado.

- M2b CI inicial 47828853382 reprovou em chamada SQL de reconciliação (qualificação indevida de variável event_key, sem alteração de dados reais); corrigida para stock_key inequívoca. Adicionados testes PG17 de projeção de estoque, margem, ACK fenced, supersessão de versão e cron inerte. Revalidar SHA final integralmente. #191 publicado, não ativar nenhum canal.

- Adicionada intenção de publicação e ACK transacional genéricos, sem tabela/rota nova; terceiro SQL M2 e teste de publicação fake antes do ciclo de pedidos. CI deste candidato ainda não verificado. Nenhuma migration M2 aplicada.

## Marketplaces M0 — 07/12/2026
- PR #190: revisão R1 com arquivos/linhas, matrizes a–i e decisões de schema mínimo em docs/marketplaces. Mercado Livre/TikTok PARCIAL (índice oficial; páginas integrais inacessíveis); Shopee NÃO VERIFICADO. Nenhum canal homologado. Sem merge, produção ou alteração financeira. CI do SHA atualizado deve ser conferido antes de integrar. M1 em PR separado, sem aplicação remota.

## Marketplaces M1 — aplicação oficial 07/12/2026
- Proprietário dispensou backup/restauração real e autorizou a aplicação, declarando dados de teste. #191 SHA dddb7483e632a35c9df9221ec05c8ffb31e3b7ac: 7/7 checks verdes, 426 testes, replay PG17 de 156 migrations e rollback isolado aprovados. SQL blob 942e5af3e7794b763684552cd9d14435cfd129c4 aplicado ao projeto oficial novo; sem alteração de código do Worker.
- Preflight ledger: 138/138 versões, nenhuma divergência. Apply retornou sucesso; versão automática 20261207130035 foi alinhada exclusivamente no registro novo para 20261207123000, sem reaplicar DDL. Postflight: ledger 139/139, zero ausentes/extras; 1 conexão MP, 1 ME, 8 tentativas MP e 13 ME preservadas; novos CHECKs validados; RLS ativo e ACL anon/authenticated negadas; 0 listings/jobs; índice de identidade presente. Sem DROP de dados, cobrança, anúncio ou alteração de estoque.
- Healthcheck pós-aplicação aprovado nos três hosts novos, SHA publicado c63d640757eef7cae53902b223afbcb6b1af1e1b, job 146652629272 / run 47823065779. Smoke autenticado MP/ME ainda não comprovado; não mergear antes dessa validação. #192 e #194 permanecem propostas desacopladas, sem flags; #193 P0 financeiro separado.
- Próximos 3 passos: (1) conferir health pós-aplicação e testar conexão MP/ME no painel autenticado sem cobrar ou comprar etiqueta; (2) integrar #191 e #190 somente com os gates e smoke exigidos, conferir SHA/health; (3) completar M2 persistente e concorrência PG17, M4 e adaptadores após documentação oficial integral.

## Marketplaces — autorização de publicação 07/12/2026
- #191 integrado por autorização expressa do proprietário; merge main e6095101b5ffcc491542ddde0d6665e9f892b7b3. Workflow oficial de release deve confirmar SHA no Worker e gates. Smoke autenticado MP/ME ainda NÃO VERIFICADO; não considerar integração homologada. M2/M5 continuam drafts. Não ativar marketplaces nem vendas.

## Marketplaces — publicação M1 confirmada (07/12/2026)
- PR #191 integrado à main no SHA e6095101b5ffcc491542ddde0d6665e9f892b7b3. Release oficial [47826694750](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47826694750): candidato, comparação TLS do schema, deploy Worker, health do SHA e flags financeiras aprovados. Ledger 139/139 após instalação da M1. Nenhum canal ativado; smoke autenticado MP/ME permanece não verificado.
- Cron financeiro natural do mesmo release comprovou billing_account, billing_wallet, durable_queue, incremental_scan e HTTP 200 ([job 146663379807](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47826694750/job/146663379807)); quarentenas antigas continuam sem resolução individual, #193 separado. Não reabrir jobs ou autorizar venda real por esta evidência.
- M2 #192: versão 79b8e44226666ca333ba631987869d1b152655e2 aprovou 436 testes e PG17 real isolado com provedor falso, fila, token, concorrência, dedup, 429, retorno, projeção e ACK. Candidato final 499e46425841e329c8b6cf7d9496668c16c0a1db: 7/7 checks verdes, 436 testes, 0 falhas, replay PG17 de 159 arquivos, publicação fake e ciclo de estoque/pedido/retorno aprovados ([run 47830828157](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47830828157/job/146668942727)). M2 FUNCIONA no ensaio isolado com adaptador falso; não em produção. Nenhuma migration M2 aplicada. Documentação integral do Mercado Livre continua inacessível; M3 não implementada.
- Próximos três passos: (1) fechar CI final #192 e revisão da M2; (2) autorização explícita para as três migrations M2, aplicar e verificar ledger/ACL/health antes de publicar o código, mantendo registry vazio; (3) documentação integral, aprovação/credenciais de teste e M3/M4 antes de ciclo real de qualquer canal.

## Marketplaces M2 — aplicação e publicação autorizadas 07/12/2026
- #192 SHA aprovado 499e46425841e329c8b6cf7d9496668c16c0a1db, 7/7 checks verdes. 436 testes, replay PG17 159 arquivos e ciclo integrado com adapter falso aprovado. Autorização explícita do proprietário para produção, sem ativar canais.
- Instaladas em ordem as migrations 20261207140000_marketplace_motor_operations, 20261207140100_marketplace_stock_projection e 20261207140200_marketplace_publication_intent. Supabase retornou success nas três; registros automáticos 20261207133614/20261207133640/20261207133659 alinhados aos timestamps canônicos sem reaplicar SQL. Ledger 142/142, zero ausentes/extras. 14 RPCs SECURITY INVOKER restritos ao backend, RLS e ACL preservadas; 2 conexões e 21 tentativas OAuth preservadas; zero anúncios, jobs e pedidos marketplace.
- #192 integrado em 12dff873a331b8df0d00bb2444805cdce9726983. Release oficial [47832666057](https://github.com/novofacebookjeancarlos-lang/nova-katalu/actions/runs/47832666057) iniciado; confirmar resultado e SHA do Worker antes de declarar publicação concluída. Registry vazio, nenhuma flag alterada; sem homologação real, sem alteração na plataforma antiga.
- Próximos três passos: (1) verificar release/health e flags; (2) integrar documentação #190 sem conflito em mudança separada; (3) obter guias integrais do Mercado Livre e acesso de teste para M3/M4, sem inventar API nem ativar canal. Financeiro #193 permanece separado.
