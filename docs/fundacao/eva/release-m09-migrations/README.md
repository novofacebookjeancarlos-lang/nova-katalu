# M09 — pacote versionado para homologação, sem autorização de produção

19 arquivos SQL: 18 propostas de origem congelada, seguidas de TOTP fase 2. São cópias byte a byte dos blobs do manifesto, não novas regras financeiras. O runner integrado instala estes arquivos e valida a restauração. Não mover para supabase/migrations, aplicar via Supabase CLI, repair ou executar no banco oficial sem aprovação explícita.

## Gates
- Validar 104 migrações históricas via ledger, não modificar aliases antigos.
- Verificar 19 versões únicas, ordem, blobs e dependências; propostas 1–18 antes de TOTP fase 2.
- Comparar fingerprint completo, testar backfill e locks em cópia privada aprovada; nenhuma exportação real para artifacts.
- A proposta 09 só pode entrar na produção após comprovar consumidores de assinatura única; validar grants e RLS no schema efetivo.
- Gate final: jornada econômica, Control HTTP, Auth, isolamento, revisão humana visual, arquitetura, Semgrep, dependências, Gitleaks, recuperação.
- Backup privado criptografado; preservar filas/webhooks, suspender novas admissões não homologadas, reconciliar pendências. Plano de rollback não destrutivo; restaurar dados somente com autorização e replay reconciliado.
- Operador com navegador: GitHub Rulesets/Branches e Environments; Cloudflare Workers Builds, Git integration, deploy hooks, previews e R2 bucket public access; comprovar isolamento antes de mover exclusivamente branch EVA. Nunca atualizar main ou publicar durante homologação.
- Após GO e autorização: aprovar SHA/tree e schema, conferir destino novo, migração coordenada, validar health e release por host, ativar gradualmente app/control/checkout/vitrine; manter serviços não homologados desabilitados. Não purge cache anterior nem alterar Worker antes de autorização.
