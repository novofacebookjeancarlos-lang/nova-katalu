---
name: katalu-ci-dependencias
description: Use ao construir ou revisar ci, lint, segredos e dependências na Katálu.
---

# CI, lint, segredos e dependências

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: ARQ-05, SEG-01, SEG-13.

1. Use scripts e lockfile do projeto. Rode lint, tipos, testes e build antes de publicar.
2. Fixe versões de ferramentas e SHAs das ações. Use permissões mínimas.
3. Avalie Gitleaks para segredos, OSV para dependências, actionlint para workflows e Renovate para PRs de atualização.

## Referências

- https://github.com/gitleaks/gitleaks
- https://github.com/google/osv-scanner
- https://github.com/rhysd/actionlint
- https://github.com/renovatebot/renovate
