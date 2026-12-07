# Candidato integrado marketplaces — 07/12/2026

Integra os blobs exatos dos PRs #194, #199, #200, #201 e #202 sobre main ca6f2ada40c3706991a5e3dc10487cacd8207736; comparação por path/blob sem conflitos. Nenhum merge main, migração, flag, segredo, chamada externa ou publicação. Todos os PRs de origem permanecem rastreáveis. Revisão conjunta e gates obrigatórios; não publicar somente por passar testes sintéticos.

- PR #194: f603ffb7fc1f49880e81d56db63cceaf9442f160
- PR #199: 8c97f08a09b146fb020972546b7e8ad14b4b8a66
- PR #200: 7d89660436b1a8cb22815ca43b98b68290f83287
- PR #201: e4552516b9c7dde64c9d64dde551b5b390639f9e
- PR #202: 90e934e1f9779c42cd67ef5547afee255442a72e

UX: cartões dos canais, detalhes em drawer, preparação do catálogo real com links produtos/estoque, linguagem não técnica. Usa Vitrina sem nova folha CSS após reprovação de duplicação. Não mostrar ação comercial indisponível. CI do SHA UX atualizado pendente. Não alegar inspeção visual humana.

Lote adicional: descoberta paginada de pedidos TikTok/Shopee, sem persistência de PII e sem inferir efeitos financeiros/estoque de status da lista. TikTok POST /order/202309/orders/search, Shopee GET /api/v2/order/get_order_list (método corroborado por documentação de integração secundária, contrato autenticado do agente fornece parâmetros e resposta). Sources: https://partner.tiktokshop.com/docv2/page/get-order-list-202309 ; https://open.shopee.com/documents/v2/v2.order.get_order_list?module=94&type=1 ; https://github.com/EcomPHP/shopee-php/blob/master/src/Resources/Order.php. Schemas coletados em Kataluu-schemas-marketplaces-2026-12-07.json e Kataluu-marketplaces-schemas-complemento.json. Janela interna de 7 dias e página 50; rejeitar cursor repetido, IDs duplicados/inseguros, escopo diferente e app não atestado. Ainda não é importador: detail, semântica de quantidade, bundles, descontos, pagamentos, reconciliação e cursor durável exigem validação. Não solicitar dados sensíveis desnecessários. TikTok https://partner.tiktokshop.com/docv2/page/pcr7j9rd (03/11/2026) documenta masking conforme categoria e novos tipos; não assumir todos pedidos simples.

Shopee eventos 1/2/12: https://open.shopee.com/push-mechanism/15 ; https://open.shopee.com/push-mechanism/16 ; https://open.shopee.com/push-mechanism/12 ; relatório autenticado Kataluu-marketplaces-autorizacao-e-webhooks.md. Decoder verifica HMAC URL configurada + bytes exatos, limite de 128 KiB, partner quando presente/obrigatório, IDs exatos, páginas e evento hash. Normaliza indícios, sem ACK, sem alterar conexão, sem montar endpoint. Não usar evento de autorização como OrderSnapshot. Falta persistência durável, fencing por epoch, reconsulta e revogação ordenada, reconhecimento 2xx após commit. TikTok webhook permanece bloqueado até contrato de assinatura e ACK oficial. Mercado Livre notificações continuam hints não autenticados, precisam de reconsulta e limitação.

Estado de saída: motor M2 publicado; candidato técnico preparado e não homologado. ML OAuth inicial ainda RPC proposta e direito bloqueado; não há autorização funcional em produção; publicação efetiva, edição, price readback, Shopee detail e estoque readback, TikTok pedido completo, autenticação definitiva TikTok/Shopee, webhook admission e ações de conexão/revogação precisam de continuidade. Nenhuma credencial exposta ou armazenada. Revisão independente e sandbox autorizado obrigatórios. Não alterar plataforma antiga.

Gate Semgrep do candidato inicial apontou eva.file-execution em RegExp.exec no parser de resource de notificações ML (linha 39). Não há execução de arquivo, mas simplificamos para prefixo fixo e validação decimal já centralizada, preservando a restrição de recurso. Nenhuma regra, exceção ou baseline modificada. Revalidar SHA.
