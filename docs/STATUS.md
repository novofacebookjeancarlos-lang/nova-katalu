# STATUS — Nova Katáluu

Atualizado: 2026-12-07 (abertura de continuidade; horário exato da consulta não capturado).
Fonte: GitHub main e Supabase oficial, consultas somente leitura.

## Main e publicação
- Main verificada: `244e095c80be2b45c91a05569346df6230c018b2` (PR #177).
- Workflow `release-production.yml` run #169 / ID 47732516678: `publicar` = sucesso; build/check/test e segurança = sucesso; etapa "Conferir versão e saúde publicada" = sucesso. SHA do código publicado indicado pelo run: 244e095c. Confirmação independente no Cloudflare: não realizada.
- `diagnostico-financeiro` do mesmo run = falha na etapa "Observar cron financeiro no SHA publicado". Não tratar o sucesso agregado do workflow como saúde financeira.

## PRs e CI
- Abertos na busca em 07/12: #174 (draft, inventário premium), #156 (escrita autenticada de produtos, depende de migration), #143 (Miguel, legado). A lista precisa ser reavaliada antes de qualquer merge.
- #169 e #171 não apareceram na lista de PRs abertos consultada; **não inferir merge ou fechamento sem consultar individualmente**.
- CI detalhado dos PRs abertos: não verificado.

## Banco e migrations
- Projeto: `kzimrbknxnmczssirguu`.
- Banco lista 138 migrations no ledger; diretório `supabase/migrations` da main lista 155 arquivos. As convenções de nomes/versions diferem em etapas antigas: **não interpretar diferença bruta de contagem como drift**; comparar versões normalizadas e conteúdo antes de qualquer mutation.
- Últimas migrations instaladas no ledger: `20261206203000` (controlled_initial_sale), `20261206233011` (canonical_storefront_layouts), `20261207004319` (billing_scan_unresolved_dedupe). Os três arquivos existem na main.
- `billing_private.accounts`: 1 conta no ambiente `production` com `production_sales_approved=true`. **DIVERGÊNCIA CRÍTICA** da referência anterior que indicava falso; nenhuma flag foi alterada nesta sessão. Mudanças nessa flag são ZONA VERMELHA.
- `billing_private.jobs`: 3 done; 2 queued; 5 quarantined/IDENTITY_MISMATCH; 6 quarantined/PAYMENT_RECONCILE. Nenhum job alterado.

## Frente em andamento
Abertura de continuidade: levantamento apenas; primeira alteração permitida será este STATUS.md em PR docs-only. Nenhuma operação financeira, migration, alteração de permissão, merge ou mudança de produção executada.

Objetivo: localizar causa-raiz da falha do diagnóstico/cron e da fila.
Altera: nada no banco ou finanças antes de diagnóstico; somente documentação.
Prova: SQL read-only e run de Actions citado acima.
Reversão: PR docs-only pode ser fechado; nenhuma modificação produtiva.
Risco: alta criticidade financeira; não tocar em jobs em quarentena sem aprovação explícita.

## Divergências contra a passagem anterior
1. SHA passou de `05f8100` para `244e095c`.
2. `docs/STATUS.md` ausente na main (404, criação em PR docs-only).
3. Layout `canonical_storefront_layouts` já aplicado em banco.
4. Flag pública de vendas agora `true`, antes `false`. Requer alerta ao proprietário; não reverter automaticamente.
5. Fila e quarentena mudaram: 2 queued, 11 quarantined, 3 done.
6. Diagnóstico financeiro ainda falha, embora deploy e healthcheck do workflow tenham passado.

## Pendências de aprovação do dono (ZONA VERMELHA)
- Qualquer modificação da flag `production_sales_approved`, atualmente verdadeira.
- Reprocessar/desbloquear/editar os 11 jobs em quarentena.
- Realizar primeiro Pix real, cobranças, estornos ou tocar em secrets.
- Diante de cobrança indevida, vazamento, isolamento quebrado ou indisponibilidade: escalar imediatamente.

## Problemas e desconhecidos
- Causa exata da falha do cron/diagnóstico: não verificada.
- Conciliação e ciclo de Pix real/recorrência/cancelamento: não homologados nesta sessão.
- Paridade total migrations Git x ledger: não concluída.
- Backup e restauração completos Auth/R2/Postgres: não verificados.
- Integrações reais: não homologadas nesta sessão.
- Nenhuma etapa anterior "em andamento" pôde ser lida porque STATUS não existia.

## Próximos 3 passos exatos
1. Abrir log da etapa financeira fracassada e inspecionar configuração/código do cron, apenas leitura.
2. Comparar migrations por versão, verificar PRs #169/#171 e o CI dos PRs atuais.
3. Preparar PR isolado de correção financeira se a causa for demonstrada, preservando quarentena, flags e os gates, sem executar primeira cobrança nem alterar secrets.

## Decisões
- A verdade é o GitHub e o banco, não o resumo anterior.
- Não supor que `production_sales_approved=true` signifique autorização do dono nesta sessão ou homologação de Pix real.
- Nenhum dado pessoal ou valor de secret armazenado aqui.
