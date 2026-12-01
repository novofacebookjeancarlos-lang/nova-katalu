---
name: katalu-pedidos
description: Use ao construir ou revisar carrinho, pedidos whatsapp e faturamento na Katálu.
---

# Carrinho, pedidos WhatsApp e faturamento

Leia o AGENTS.md e a especificação Katálu 2.0. Regras aplicáveis: PED-01, SEG-04, seção 10.

1. Receba IDs e quantidades e calcule preço e estoque no servidor.
2. Distinga solicitação, confirmação e pagamento. Registre o retrato do pedido.
3. Garanta transições idempotentes, baixa única e devolução de saldo segundo o estado.
