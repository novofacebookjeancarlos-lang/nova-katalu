---
name: katalu-testes
description: Use ao construir ou revisar testes de lógica, banco, navegador e acessibilidade na Katálu.
---

# Testes de lógica, banco, navegador e acessibilidade

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: DAD-06, seção 16.

1. Escolha o ponto de teste pela regra em risco. Use o runner atual para lógica e PGlite ou Postgres para invariantes.
2. Use Playwright e axe-core para jornadas e acessibilidade. Simule integrações em testes repetíveis e exercite sandbox em separado.
3. Registre ambiente, comando, resultado e lacunas.

## Referências

- https://github.com/microsoft/playwright
- https://github.com/dequelabs/axe-core
- https://github.com/mswjs/msw
