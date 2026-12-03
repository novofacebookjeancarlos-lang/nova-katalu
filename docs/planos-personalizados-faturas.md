# Candidato — vínculo imutável de fatura à revisão
PAG-01 a 03, DAD-03. SQL em docs; sem aplicar nem habilitar. Depende do #75.
- RPC exclusiva service_role, somente Sandbox, exige vínculo contrato/loja/assinatura/revisão/valor/data. Chamador futuro deve autenticar webhook e consultar pagamento na API oficial; jamais encaminhar dados do cliente diretamente. Não cria cobrança.
- Evento e fatura atômicos; replay idempotente, não rebaixa pago para atrasado, rejeita fatura de outra loja e alteração de data/valor. Fatura existente usa snapshot histórico; fatura nova seleciona revisão ativa/pendente pela data.
- Não atualiza paid_until, status de assinatura ou termos ativos. Próximo lote deve revisar transação de ativação, continuidade das cobranças anteriores, estorno, tolerância e regra de ciclo antes de conectar a rota. Mudanças simultâneas de revisão devem usar o lock da loja. Nenhuma concessão derivada da função isolada.
- Teste PGlite: node --experimental-strip-types --test tests/personalized-invoice-proposal.test.mjs. CI pendente. Nenhum pagamento real, DDL hospedado ou merge.
