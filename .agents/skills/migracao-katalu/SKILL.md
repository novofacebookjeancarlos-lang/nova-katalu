---
name: migracao-katalu
description: Use ao reproduzir um comportamento da Katálu, revisar paridade do MVP ou planejar importação de lojas.
---
# Migração funcional
1. Consulte docs/matriz-mvp.md antes de portar um fluxo.
2. Siga rota, regras de acesso, persistência e estados de erro no código-fonte original.
3. Registre quando a evidência for execução e quando for inspeção estática.
4. Adicione aceite por fluxo e dois tenants fictícios. Use UUIDs novos e mantenha um mapeamento de IDs para uma importação futura.
