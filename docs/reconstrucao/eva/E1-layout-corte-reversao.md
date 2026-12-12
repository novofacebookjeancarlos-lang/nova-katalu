# E1 — Corte reversível do layout Geral para Clássico (revisão)

Estado: **MIGRATION APLICADA NO SUPABASE EM 06/12/2026**, conforme autorização posterior do proprietário para prosseguir sem backups. Versão no ledger: `20261206233011`. A `main` e o Worker oficial ainda não foram alterados. PR canônico: #171; #172 é uma preparação redundante, não aplicar ambas.

## Comparação antes/depois, evidência em SELECT remoto (06/12/2026)

| Superfície | Antes: geral | Antes: classico | Depois esperado: geral | Depois esperado: classico |
|---|---:|---:|---:|---:|
| `stores.draft` | 5 | 4 | 0 | 9 |
| `stores.published` | 1 | 3 | 0 | 4 |

O PG17 isolado usa dados sintéticos com essa distribuição e as **definições reais** dos normalizadores do banco. Valida os demais campos JSON; a mudança de `settingsByLayout` só é admitida quando necessária para preservar opções de layout antigo, e o incremento de `draft_revision` é conferido. A migração canônica converte também layouts especializados antigos quando encontrados, preservando opções compatíveis em `settingsByLayout.classico`; os testes PG17 cobrem um caso sintético `fitness`.

## Verificações efetivamente realizadas e critérios para merge

1. **Dispensa expressa de backups pelo proprietário em 06/12/2026:** nenhum backup de produção/Auth/R2 foi criado nesta execução; o risco de recuperação de alterações desconhecidas foi assumido explicitamente. Não apresentar o dump sintético de CI como backup real.
2. PG17 isolado aprovado (5 rascunhos + 1 publicado migrados; dados sintéticos). Confirmação da equivalência dos outros campos antes da aplicação: 0 divergências; 9 lojas.
3. Supabase aplicou a migration canônica e o ledger registrou `20261206233011_canonical_storefront_layouts`. Consulta pós-migration: `geral` 0/0, `classico` 9/4; nenhum outro layout. A normalização restringiu IDs e opções a `colecoes`/`classico`.
4. Validar saúde HTTP real do Worker, login/painel/vitrine/checkout seguro, arquitetura, typecheck, build, testes, Gitleaks e Semgrep, antes de mesclar #171 e #169. O CI de saúde usa somente GET e não toca em pagamentos.
5. Prosseguir com **uma alteração de produção por vez**, aguardando health pós-deploy; conferir a SHA publicada. Não tocar em `production_sales_approved`, quarentena ou qualquer segredo.


## Reversão, sem backup completo (limitação assumida)

- A migration foi aplicada atomicamente. Uma falha durante a execução teria produzido rollback do PostgreSQL; a aplicação reportou sucesso.
- Para uma **reversão futura**, primeiro reverter o código dependente e recuperar as duas definições originais de normalizador, verificadas no Git histórico. Identificar individualmente quais lojas tinham `geral` (5 rascunhos e 1 publicada) antes de atualizar os JSONs; nunca executar `classico → geral` globalmente.
- Sem registro restaurável dos JSONs originais e sem backup completo, não há garantia de restauração exata após uma edição posterior do lojista; **não afirmar rollback integral disponível**. Suspender novas alterações se falhar saúde/isolamento e reportar imediatamente ao proprietário.
- O fluxo de correção jamais deve envolver reprocessamento financeiro, mudança de flags, exclusões em cascata ou desativação de RLS/CI.

## Bloqueios atuais

- **Backup omitido por determinação do proprietário**; recuperação integral não comprovada.
- A validação de saúde HTTP pós-migration e o merge sequencial do código dependente ainda precisam ser comprovados pelos respectivos runs.
- Requisitos de ativação de venda, Pix real e reprocessamento de quarentena continuam **zona vermelha** e não integram E1.
