# Finalização por WhatsApp no plano Loja Virtual

Não alterar `stores.sales_mode`, assinatura, limites ou integrações. `checkout_delivery_mode=whatsapp` é somente preferência de finalização. A projeção pública mantém o modo contratado no banco e reaproveita a experiência de catálogo no cliente. A RPC existente deve salvar a preferência; o canal de pedido WhatsApp deve ser permitido apenas para Catálogo ou Loja Virtual com a opção explicitamente selecionada. Impedir novos pagamentos online nesse modo, sem cancelar cobranças existentes.

## Gate de entrega

- Converter SQL proposto em migração oficial com CLI, confrontando definições e permissões com a main. Não aplicar a produção sem teste PG17.
- Validar estoque e concorrência entre pedidos online pendentes e pedidos WhatsApp, troca de modo com Pix em andamento, idempotência e isolamento de lojas.
- Reaproveitar editor de meios de pagamento e entrega do catálogo para a opção WhatsApp; esconder campos de integração/frete que não se aplicam. Confirmar número WhatsApp antes de publicar.
- Testar sacola e pedido real simulado nos layouts Moda, Clássico e Vitrine2, voltar para ambos os modos online, manter assinaturas e integrações, regressão no plano Catálogo e verificação mobile/desktop.
- Validar CI e publicar migração e Worker em ordem compatível.
