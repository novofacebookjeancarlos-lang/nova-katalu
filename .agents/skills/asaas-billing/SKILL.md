---
name: asaas-billing
description: Use para integrar ou revisar a assinatura mensal, cobranças, webhook, conciliação e sandbox Asaas.
---
# Cobrança da plataforma
- Consulte [assinatura](https://docs.asaas.com/reference/criar-nova-assinatura), [webhook](https://docs.asaas.com/docs/receba-eventos-do-asaas-no-seu-endpoint-de-webhook) e [confirmação sandbox](https://docs.asaas.com/reference/confirm-payment).
- Vincule a assinatura ao tenant e preserve uma referência estável. Em resposta incerta, recupere pelo identificador antes de repetir o POST.
- Valide token do webhook e consulte a cobrança oficial. Registre evento e aplique uma transação idempotente.
- Derive vigência das cobranças confirmadas. Reavalie em estorno. Compartilhe processamento com a conciliação e teste eventos duplicados, atrasados e perdidos.
- Use cliente fictício e dados exclusivos da conta sandbox. O pedido da loja tem ciclo independente.
