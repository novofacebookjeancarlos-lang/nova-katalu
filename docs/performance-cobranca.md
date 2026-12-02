# Otimização de conciliação Asaas — pacote 4 (parcial)

- `BILLING_RECONCILE_FAST_SETTLE=on` reutiliza o `adminDb` e o ambiente já conferido em `/api/billing/reconcile`, evitando duas consultas de verificação por cobrança. Sem a flag, usa o caminho anterior.
- Webhooks continuam usando `settle()` com verificação explícita de assinatura e ambiente. A implementação da RPC `apply_billing_snapshot` permanece a mesma.
- A função interna `settleVerifiedLinkedCharge` só pode ser usada depois de consultar `subscriptions` filtrando `provider_environment` e conferir `charge.subscription === provider_id`.
- **Pendente para homologação**: migration de cursor/`last_reconciled_at`, varredura diária, limite de assinaturas por execução, comparação de estados em N assinaturas × M cobranças, confirmação de filtros de pagamento suportados pelo Asaas.
- Nada foi alterado em produção. Flag desligada até testes de equivalência reais.
