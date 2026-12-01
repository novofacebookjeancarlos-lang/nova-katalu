---
name: katalu-isolamento-lojas
description: Use ao construir ou revisar papéis, rls e isolamento entre lojas na Katálu.
---

# Papéis, RLS e isolamento entre lojas

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: DAD-01 a DAD-07, SEG-02.

1. Liste os acessos por papel antes de alterar policies.
2. Vincule sessão e loja pelo verificador de papéis. Imponha relações da mesma loja no banco.
3. Verifique leitura e escrita com duas lojas fictícias.

## Referências

- https://github.com/theory/pgtap
