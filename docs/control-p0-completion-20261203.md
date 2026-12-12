# Control P0 — operações adicionais
- Cortesia por até 90 dias, limitada aos termos ativos do contrato, independente de cobrança; invalidada por bloqueio, mudança de termos ou suspensão. Não altera status de pagamento.
- Upgrade administrativo usa o fluxo Asaas existente, somente upgrade com preço de tabela e confirmação do responsável. Não oferece downgrade ou preço arbitrário.
- Permissões de administrador: apenas responsável definido no servidor; conta de destino confirmada, sem loja ou associação; encerra sessões, protege conta principal.
- Exclusão: prévia de FKs e mídia, exclusão somente de loja vazia sem vínculos impeditivos; não apaga histórico financeiro nem R2. Auth Admin remove a conta depois da loja, com erro explícito se operação parcialmente concluída. Contas com histórico ainda exigem tratamento/retention e encerramento do contrato.
- Estorno integral Pix: bloqueio permanente por cobrança, valida valor e vínculo remoto, sem retentativa de POST incerto, conciliação pelo estado oficial. **Desabilitado** até homologação com Asaas sandbox e configuração KATALU_CONTROL_REFUNDS_ENABLED=true no Worker; não houve estorno real.
- Nenhuma ação sobre conta real executada. Migrações aplicadas; CI pendente no commit.
- Referências: https://docs.asaas.com/reference/estornar-cobranca e https://docs.asaas.com/reference/listar-estornos-de-uma-cobranca .
