---
name: katalu-migracoes
description: Use ao construir ou revisar schema, backfill e restauração na Katálu.
---

# Schema, backfill e restauração

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: ARQ-07, SEG-18.

1. Compare schema, histórico remoto e versão do Worker.
2. Aplique mudanças por migração versionada. Faça expansão e retirada em etapas quando houver incompatibilidade.
3. Reaplique do zero, teste atualização e registre restauração.

## Referências

- https://github.com/supabase/cli
