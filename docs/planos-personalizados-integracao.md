# Branch integrada de homologação — 03/12/2026
Base main ab88f15c (release parcial). Reaplica fundação multi-contrato #70 e propostas #75/#81/#83/#87/#84. Conflitos resolvidos mantendo navegação por grupos e novas telas de compras/logística de main. O SQL personalizado permanece em docs, não em migrations. A fundação #70 está em migrations nesta branch isolada, não aplicada. Nenhuma cobrança real. Não mesclar este PR antes de revisão, aprovação do SQL e homologação.
## Sequência descartável
1. Aplicar migrations da branch em PGlite/PostgreSQL descartável.
2. Executar docs/personalized-plans-schema.proposed.sql, depois personalized-invoice.proposed.sql, personalized-coverage.proposed.sql e personalized-usage.proposed.sql.
3. Próximos lotes: reserva de contrato e checkout Sandbox, autorização/limites, reserva de vídeo/analytics, painel, notificações e testes integrados. Revisar referências dos consumidores de subscriptions e do checkout da loja após novas migrações comerciais.

## Checkout inicial
SQL candidato `personalized-checkout.proposed.sql`, depois de coverage. Contratação sandbox protegida por flag, seleção recalculada e confirmação explícita de valor. Reserva única por loja/contrato e termos imutáveis. Asaas usa a referência estável anterior do plano e do upgrade. Pix separado por contrato, sem cobrança de produção. O checkout antigo é bloqueado para contratos personalizados nesta branch; não publicar a branch sem aplicar a sequência aprovada. UI e mudança de plano ainda pendentes.
