# Checkout transparente Pix — implementação incremental (F7)

Objetivo: pagamento na própria vitrine, com a conta OAuth do lojista, mantendo Checkout Pro até homologação. Asaas não muda. Especificação: seção 10 (Pedidos), 11.2, 15 e 16 de docs/especificacao-katalu-2.md.

- [ ] Contrato e testes de integridade do Pix: módulo pix-contract.ts; valor exclusivamente do pedido persistido, soma em centavos, documento validado estruturalmente, rejeição de resposta divergente.
- [ ] Adaptador de pagamento via /v1/payments e token OAuth existente, sem expor token ou aceitar valor informado pelo navegador.
- [ ] Persistir tipo de tentativa e ID do pagamento antes de disponibilizar o novo fluxo; proteger a seleção do modo em transação, garantir exclusão mútua Pro/Pix, idempotência e conciliação após timeout. Alinhar validade do Pix e reserva de estoque; não liberar reserva de cobrança incerta.
- [ ] Criar endpoint de acompanhamento com prova de posse de alta entropia, escopo da loja, rate limit, no-store e resposta mínima. Usar estado confirmado no banco, nunca query string ou QR como comprovação.
- [ ] Integrar QR Code e Pix copia e cola na vitrine, polling com encerramento em sucesso/erro, retomada de tentativa e acessibilidade. Cartão depois com tokenização oficial, sem dados brutos no backend.
- [ ] Validar em sandbox: adulteração de valor, quantidade, estoque e frete; cotação expirada; documento; isolamento entre lojas; cobrança duplicada; replay de webhook; expiração, reembolso, recuperação e checkout Pro. Rodar typecheck, build e regressão antes de autorização de produção.

Não ativar o novo caminho enquanto os itens de persistência, conciliação e segurança não estiverem homologados. Nenhuma mudança no banco hospedado, Cloudflare ou cobrança real neste lote.
