---
name: katalu-produtos-estoque
description: Use ao construir ou revisar produtos, categorias, sku, variações e estoque na Katálu.
---

# Produtos, categorias, SKU, variações e estoque

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: DAD-03, DAD-04, PED-01.

1. Preserve IDs de variação ao regenerar combinações e descarte duplicatas.
2. Valide preço e estoque no servidor. Registre movimentos em transação.
3. Cubra cadastro, edição, geração repetida e baixa única.
