# E1 — Corte reversível do layout Geral para Clássico (revisão)

Estado: **SOMENTE PREPARAÇÃO**, não aplicar ao Supabase hospedado antes da prova de backup e restauração. A `main` e o Worker oficial permanecem inalterados. PR canônico: #171; #172 é uma preparação redundante, não aplicar ambas.

## Comparação antes/depois, evidência em SELECT remoto (06/12/2026)

| Superfície | Antes: geral | Antes: classico | Depois esperado: geral | Depois esperado: classico |
|---|---:|---:|---:|---:|
| `stores.draft` | 5 | 4 | 0 | 9 |
| `stores.published` | 1 | 3 | 0 | 4 |

O PG17 isolado usa dados sintéticos com essa distribuição e as **definições reais** dos normalizadores do banco. Valida os demais campos JSON; a mudança de `settingsByLayout` só é admitida quando necessária para preservar opções de layout antigo, e o incremento de `draft_revision` é conferido. A migração canônica converte também layouts especializados antigos quando encontrados, preservando opções compatíveis em `settingsByLayout.classico`; os testes PG17 cobrem um caso sintético `fitness`.

## Pré-requisitos de promoção (zona amarela)

1. Gerar **backup privado integral do PostgreSQL incluindo dados e Auth** com `pg_dump -Fc` e TLS verificado; preservar snapshots de mídia R2 separadamente; registrar checksum e ambiente/horário. Nunca enviar dados privados para PR, artifacts públicos, chat ou repo.
2. **Restaurar** dump em PostgreSQL 17 isolado e verificar contagens, chaves, integridade de dados, schemas `auth`, `billing_private`, `commercial_private` e `public`. Para R2, testar recuperação separada de objetos. Um dump fictício no CI não atende este critério.
3. Executar a migration `20261206221000_canonical_storefront_layouts.sql` no clone restaurado, registrar 5+1 conversões e igualdade de `draft - 'layoutId'` e `published - 'layoutId'`, verificar o trigger de Google Feed e `draft_revision`.
4. Validar ledger Git/Supabase, dependências do PR #169, testes de login/painel/vitrine/checkout seguro, arquitetura, Gitleaks, Semgrep e scripts do projeto.
5. Aplicar a migration **antes de qualquer merge** que remova a compatibilidade com `geral`; 1 alteração de produção por vez; conferir `supabase_migrations.schema_migrations`, health e fumaça.

## Reversão segura

- **Antes da aplicação**, executar no host privado autorizado, junto com o dump, um snapshot criptografado restrito das seis superfícies afetadas (`id`, `draft`, `published`) e das duas definições `pg_get_functiondef` originais. Nunca fazer backup parcial em repositório.
- Se a migration falhar, ela está em uma transação: `ROLLBACK` preserva o estado anterior automaticamente.
- Se a migration aplicar mas o health/fumaça falhar: **parar novas alterações**, restaurar as definições originais dos normalizadores e os campos JSON exatos do snapshot privado, condicionando a restauração por `id` e validando se não houve edição legítima depois do snapshot. Não aplicar `classico → geral` indiscriminadamente: lojas originalmente `classico` devem continuar assim.
- Se integridade não puder ser demonstrada com a restauração pontual, executar restauração do backup completo em ambiente isolado, verificar consistência e promover recuperação controlada; não executar `DROP CASCADE` nem tentativa de correção sobre produção corrompida.
- Para rollback do código, reverter o merge e aguardar health antes de outra publicação.

## Bloqueios atuais

- Falta prova de `pg_dump` real, restauro e R2; o conector disponível só autoriza SQL por projeto, não exportação PostgreSQL privada autenticada.
- Nenhum secret será lido/criado; `production_sales_approved` e jobs permanecem intocados.
- Requisitos de ativação de venda, Pix real e reprocessamento de quarentena continuam **zona vermelha** e não integram E1.
