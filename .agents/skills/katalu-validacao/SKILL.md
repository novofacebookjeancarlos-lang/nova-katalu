---
name: katalu-validacao
description: Use ao construir ou revisar validação de formulários, rpcs e integrações na Katálu.
---

# Validação de formulários, RPCs e integrações

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: ARQ-09, PED-01, SEG-07.

1. Defina schemas Zod nas fronteiras de confiança.
2. Valide no servidor e use centavos inteiros. Preserve formatos já aceitos.
3. Teste entradas inválidas e valide invariantes no banco.

## Referências

- https://github.com/colinhacks/zod
