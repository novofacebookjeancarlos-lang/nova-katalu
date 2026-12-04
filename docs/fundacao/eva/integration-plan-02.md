# Integração coordenada — snapshot 04/12/2026

Base comum b976c0f821c559b7ad1d2e4eb842b3004447890c. Esta análise compara caminhos alterados, NÃO prova conflitos semânticos nem merge limpo.

- Roberto: 9f75595e7869772defeaeba53aafcb6a3bd77ca2, 3 commits, 16 arquivos, behind 0, too_large=null
- Felipe: f086155ad2fad45c5db36dd43a161e9325c7d5d8, 28 commits, 20 arquivos, behind 0, too_large=null
- Adão: f0a3af48bfb1d3683a0e2373044c21d9a1ede91b, 2 commits, 12 arquivos, behind 0, too_large=null
- EVA: 419a92f037c6e1e0e29fe4b20e40c4a114370049, 38 commits, 36 arquivos, behind 0, too_large=null

## Sobreposições
Nenhum caminho compartilhado detectado neste snapshot.

## Ordem proposta
1. EVA: gates/ledger e dependências aprovadas, sem aplicar SQL. 2. Roberto: contratos de cobrança/idempotência e compatibilidade de schema. 3. Adão: núcleo comercial e permissões de domínio. 4. Felipe: integração/checkout contra contratos aprovados. Revisar dependências reais com cada agente. Coordenador decide ordem de merge.

## Ensaio efêmero (sem push)
Usar checkout por SHA em runner limpo, `git merge-tree --write-tree` e depois merge local com `--no-commit --no-ff` apenas numa cópia descartável; nunca no ref oficial. Conflito => parar, publicar somente nomes e responsáveis. Sem conflito => commit local sintético, instalar lockfile consolidado, validar todas as suítes, ledger SQL + propostas aprovadas, PGlite + PostgreSQL isolado, SAST/Gitleaks, build e browser. Não carregar segredos nem deploy. Capturar SHAs e hash do merge local, descartar workspace. Antes do merge real: revalidar SHAs/refs e obter autorização; release main é produção. Rollback: manter último artefato/Worker ID e compatibilidade de schema, não reverter migrações automaticamente.
