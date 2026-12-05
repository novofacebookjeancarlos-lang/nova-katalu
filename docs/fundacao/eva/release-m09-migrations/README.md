# M09 — pacote versionado para homologação, sem autorização de produção

19 arquivos SQL: 18 propostas de origem congelada, seguidas de TOTP fase 2 e proteção da integridade de auditoria na mesma proposta EVA19 ainda não aplicada. São cópias byte a byte dos blobs do manifesto, não novas regras financeiras. O runner integrado instala estes arquivos e valida a restauração. Não mover para supabase/migrations, aplicar via Supabase CLI, repair ou executar no banco oficial sem aprovação explícita.

## Gates
- Validar 104 migrações históricas via ledger, não modificar aliases antigos.
- Verificar 19 versões únicas, ordem, blobs e dependências; propostas 1–18 antes de TOTP fase 2.
- Comparar fingerprint completo, testar backfill e locks em cópia privada aprovada; nenhuma exportação real para artifacts.
- A proposta 09 só pode entrar na produção após comprovar consumidores de assinatura única; validar grants e RLS no schema efetivo.
- Gate final: jornada econômica, Control HTTP, Auth, isolamento, revisão humana visual, arquitetura, Semgrep, dependências, Gitleaks, recuperação.
- Backup privado criptografado; preservar filas/webhooks, suspender novas admissões não homologadas, reconciliar pendências. Plano de rollback não destrutivo; restaurar dados somente com autorização e replay reconciliado.
- Operador com navegador: GitHub Rulesets/Branches e Environments; Cloudflare Workers Builds, Git integration, deploy hooks, previews e R2 bucket public access; comprovar isolamento antes de mover exclusivamente branch EVA. Nunca atualizar main ou publicar durante homologação.
- Após GO e autorização: aprovar SHA/tree e schema, conferir destino novo, migração coordenada, validar health e release por host, ativar gradualmente app/control/checkout/vitrine; manter serviços não homologados desabilitados. Não purge cache anterior nem alterar Worker antes de autorização.

## Compatibilidade de upgrade
O runner clona a reconstrução canônica descartável ANTES de aplicar propostas, insere o fixture de lojas, usuários, produto, variante, pedido, assinatura e cobrança pendente, instala os mesmos 19 arquivos e compara campos existentes. Verifica negativa de primeiro pagamento e ACL de Control/mídia. Não equivale a validar a distribuição de dados reais, volume, locks ou duplicidades do banco oficial. Antes da janela autorizada, operador deve conferir em cópia privada controlada: unicidade de contratos/índice substituído, orphans/FKs, quantidades de jobs e cobertura, MFA de admins existentes, uso de quotas e estado de assinaturas; registrar somente contagens/fingerprints sem PII. Abortar se qualquer pré-condição divergir. Backup real somente após autorização e nunca em artifacts.

## Handoff de publicação
1. Registrar isolamento GitHub/Cloudflare e fixar o controlador autorizado antes de executar CI. Nenhum ref integrado remoto.
2. O pacote permanece fora de supabase/migrations enquanto candidato. A promoção para o ledger canônico altera a árvore; não reutilizar resultados de uma árvore diferente. Revalidar versões, instalação, restauração, build e release gates na árvore que será publicada, com aprovação explícita.
3. Antes da migração oficial, conferir schema fingerprint, unicidade de contratos, chaves, MFA e compatibilidade com dados existentes em cópia privada autorizada; preservar um backup criptografado e um registro de eventos posteriores. Sem PII nos artifacts.
4. Manter novas admissões comerciais bloqueadas durante a transição quando necessário, preservar webhooks e filas duráveis; restaurar ou reverter Worker apenas com estratégia de reconciliação e aprovação. Conferir R2 privado e planejar invalidação de cache antigo somente na janela aprovada.
5. Não executar deploy nesta homologação. O hash integrado deverá ser identificado pelo CI, não pelo hash do controlador.
