# P2 — restauração real isolada, critérios e baseline
Estado: PARCIAL (preflight somente leitura); restauração NÃO EXECUTADA. Supabase oficial PG17.12, projeto kzimrbknxnmczssirguu, ledger 142 versões, release ca6f2ada40c3706991a5e3dc10487cacd8207736. Nenhuma branch existente. O conector create_branch não carrega dados reais; restore_project retoma projeto pausado, não clona backup. Não usar nenhum deles como prova de restauração.

## Baseline 07/12/2026 (contagens, não dados pessoais)
| Objeto | Linhas |
|---|---:|
| auth.users | 13 |
| public.stores | 9 |
| public.products | 51 |
| public.orders | 8 |
| public.subscriptions | 8 |
| public.billing_charges | 7 |
| public.commerce_connections | 2 |
| public.commerce_oauth_attempts | 21 |
| public.marketplace_jobs | 0 |
| public.marketplace_listings | 0 |
| ledger | 142 |

Esta fotografia é referência operacional, não manifesto do backup. Comparar à fotografia do ponto restaurado; diferenças temporais precisam de explicação, não editar dados para igualar.

## Execução quando disponível
1. Consultar Database > Backups no projeto oficial. Usar [Restore to a new project](https://supabase.com/docs/guides/platform/clone-project) com backup físico de plano pago, ou dump lógico autorizado segundo [Database Backups](https://supabase.com/docs/guides/platform/backups). Confirmar custo antes de criar recurso pago. Registrar timestamp do backup, SHA, hash/versão, início/fim do restore, sem colocar dump no GitHub/chat.
2. Isolar projeto e rede. Não conectar Worker oficial, Asaas, webhooks, R2 de produção nem enviar e-mails. Dados e credenciais restaurados são sensíveis; restringir acesso, neutralizar integrações e crons na cópia antes de disponibilizar a aplicação de teste. Não expor cópia.
3. Validar PG17, ledger exato e diff de schema vs Git (roles, RLS/ACL, constraints, funções, triggers, índices); executar verificador canônico do release no destino explicitamente isolado, sem alterar o original. Comparar contagens e integridade de FK, direitos/estoque, vínculos, dois providers e tentativas. Guardar só resultados sanitizados.
4. Auth: clone físico inclui registros de auth, não configurações/keys de Auth. Configurar só credenciais próprias do clone, URLs e SMTP isolados; testar login/MFA/reset de conta de teste controlada, autorização cross-tenant e revogação; sem acessar contas de clientes. 
5. R2 não está incluído no backup DB; verificar inventário, tamanho, checksum e amostras de objetos de teste numa cópia dedicada; restaurar mídias de teste a partir de backup/versionamento autorizado, verificar URLs e renderização. Não gravar ou excluir no bucket original. O backup Supabase também não inclui bytes do Storage API.
6. RPO medido = instante da interrupção hipotética menos timestamp dos últimos dados recuperáveis; RTO medido = tempo desde início até serviço isolado validado (DB+Auth+R2), incluir tempos separados. Valores atuais NÃO MEDIDOS. Proposta de meta, não garantia: RPO até 24h (backup diário) e RTO até 4h, a validar com proprietário e teste.
7. Documentar resultado, incidentes, rollback do clone e retenção/remoção com autorização. Não destruir backup ou produção. Só admitir migrations após checklist completo; P2 não autoriza nenhuma migration.

Bloqueio: acesso a clone/dump real e autorização de custos, se aplicável. Não há ação de clone/backup real no conector desta sessão. Alternativa: operador restaura backup via painel, informa apenas ID do projeto isolado (não keys), então executar verificações de leitura.
