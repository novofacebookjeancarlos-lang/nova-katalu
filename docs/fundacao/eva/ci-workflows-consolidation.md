# Plano de consolidação dos 37 workflows — sem perdas de proteção

Revisão de arquivos YAML da `main` em 07/12/2026. **Nenhuma exclusão neste PR.** O estado "FUNDE" e "REMOVER após prova" descreve **candidatos**, não autorização para apagar. Antes de eliminar um workflow, extrair exatos triggers, jobs e steps; executar substituto no mesmo SHA; preservar evidências, políticas de ambiente, permissions, secrets e cenário PG17. Se um teste não existir no destino, **não remover** o workflow de origem.

| Workflow | Decisão | Evidência/condição |
| --- | --- | --- |
| `architecture-review.yml` | **MANTÉM** | PR main: structural-audit e revisão de arquitetura; não é check visual |
| `checkout-transparent-ui.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | Mesmo ui-storefront-transparent.cjs; exigir paridade de triggers para storefront e cobertura de harness |
| `checkout-unified-check.yml` | **MANTÉM** | Inclui cliente, trial e contratos; não pode ser substituído por CSS gate |
| `control-p0.yml` | **MANTÉM** | Control com testes de segurança e database; visual gate só cobre UI |
| `e1-canonical-layout-pg17.yml` | **MANTÉM** | Migração layout oficial em PG17 com ensaio de SQL |
| `eva-auth-local.yml` | **FUNDE → eva-integration-preview.yml (condicional)** | Ambos chamam auth-local; verificar isolamento do GoTrue na versão reutilizável |
| `eva-foundation.yml` | **REMOVER após prova** | Compatibilidade manual; verificar todos os workflow_dispatch consumidores e seu job antes de excluir |
| `eva-integration-preview.yml` | **MANTÉM** | Evidência integrada efêmera de Auth, PostgreSQL, objetos, semgrep |
| `eva-lock-candidate.yml` | **MANTÉM até prova de encerramento** | Só branch histórica e lockfile; cobertura de lock não demonstrada |
| `eva-pg-validation.yml` | **FUNDE → eva-integration-preview.yml (condicional)** | Mesmos pg-integrated e scripts de Auth, mas negativos PG exigem matriz comparada |
| `eva-team-validation.yml` | **MANTÉM** | Orquestra validação coordenada de equipe |
| `eva-validate-reusable.yml` | **MANTÉM** | Workflow callable; referência de SHA e validação integrada |
| `eva-visual-integrated.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | Tem hook da preview, preservar reuso efêmero antes de retirar |
| `eva-visual.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | Executa visual-gate.mjs; adicionar mesmo comando ao gate canônico antes de excluir |
| `felipe-integrated.yml` | **MANTÉM** | Quotas, PG e integridade operacional |
| `felipe-operacoes-validation.yml` | **MANTÉM** | Jornadas de operações e serviços; não só UI |
| `felipe-postgres.yml` | **FUNDE → felipe-integrated.yml (condicional)** | SQL próprio, requer comparar scripts PG e casos com integrated |
| `felipe-quota-pg17.yml` | **MANTÉM** | PG17 especializado em quota; risco de estoque/limites |
| `felipe-reconstruction-pg17.yml` | **MANTÉM** | PG17 de reconstrução operacional |
| `felipe-visual.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | Testes visuais de Felipe, exigir matriz exata antes de fechar |
| `foundation-check.yml` | **MANTÉM até prova de encerramento** | Workflow histórico em branch, não possui cobertura demonstrada pela UI |
| `fundacao-adao-check.yml` | **MANTÉM** | Autoridade comercial; não tocar regras de contrato |
| `fundacao-roberto-validation.yml` | **MANTÉM** | Asaas/PG17/security, isolamento financeiro obrigatório |
| `media-diagnostic.yml` | **MANTÉM** | Diagnóstico do R2 e catálogo; não é duplicado do CSS |
| `miguel-adminshell-unified.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | Executa ui-merchant-admin-shell-unified e ui-panel-layout, ausentes no gate atual |
| `miguel-panel-final-ui.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | O gate já executa ui-merchant-final-visual.cjs; comparar casos e branches |
| `pr-storefront-security.yml` | **MANTÉM** | Semgrep obrigatório em mudanças da vitrine |
| `product-metadata-migration.yml` | **MANTÉM** | Ensaios de migration PG17, não colapsar num teste visual |
| `quality.yml` | **MANTÉM** | Callable/manual, testes UI e segurança gerais |
| `reconstrucao-adao-check.yml` | **MANTÉM** | Verificação de SQL e contratos |
| `reconstruction-integrated.yml` | **MANTÉM** | Release exige mesmo SHA, migração, schema e gates |
| `reconstruction-miguel-ui.yml` | **FUNDE → visual-authority-gate.yml (condicional)** | Abrange ui-reconstruction, panel-layout, trial-lifecycle; migrar todos antes de apagar |
| `release-production.yml` | **MANTÉM** | Única publicação com Wrangler, segredo, proof e health check; não alterar destino |
| `roberto-scan-dedup-pg17.yml` | **MANTÉM** | Teste específico de SQL financeiro PG17 |
| `security-wrangler-example.yml` | **MANTÉM** | Guarda configuração de Workers/semgrep, independente da UI |
| `storefront-media-validation.yml` | **MANTÉM** | PG replay e validação de mídia, distinta de layout |
| `visual-authority-gate.yml` | **MANTÉM — ÚNICO GATE VISUAL** | Autoridade UI, axe, Playwright, before/after, CSS ratchet |

## Protocolo de prova para cada fusão
1. Extrair a matriz de `on: pull_request`, `push`, `workflow_call`, `workflow_dispatch`, `paths`, `branches`, `concurrency` e `environment` de ambos os YAMLs.
2. Inventariar todos os comandos/testes, inclusive `bash` que invoca scripts com subtestes.
3. Implementar no destino os passos ausentes; executar CI em SHA igual à origem e anexar logs, PNGs e relatórios comparativos.
4. **Só então**, se a paridade de cobertura e trigger estiver demonstrada e nenhuma proteção faltar, abrir PR isolado para excluir o workflow redundante.
5. Post-merge: validar workflow único acionado por alteração que antes disparava cada um, e verificar health do release.

### Métrica e ressalva
Há 37 YAMLs e 37 continuam. Os únicos eliminados nesta frente foram os **propostos por engano no PR #179**, antes de integrar: `ui-css-evidence.yml`, substituído pelo `visual-authority-gate.yml` existente. A redução futura não será feita por quantidade arbitrária nem sacrificará PostgreSQL, auth, segredos, release ou segurança.
