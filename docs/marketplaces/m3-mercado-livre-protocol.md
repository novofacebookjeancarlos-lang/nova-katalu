# M3 — Mercado Livre: contratos isolados de autorização e leitura

07/12/2026. Solicitação empresarial do primeiro app enviada pelo agente; permissão de criação e credenciais pendentes. Callback de cadastro já publicado. Este pacote não ativa rotas, conexões, webhooks ou cron.

Fontes primárias consultadas:
- https://developers.mercadolivre.com.br/pt_br/autenticacao-e-autorizacao?nocache=true
- https://developers.mercadolivre.com.br/pt_br/obtencao-do-access-token
- https://developers.mercadolivre.com.br/pt_br/gerenciamento-de-vendas
- https://developers.mercadolivre.com.br/pt_br/gestao-de-estoque-multiorigem-user-products
- https://developers.mercadolivre.com.br/produto-receba-notificacoes

Amostras públicas indexadas e guia do agente permitem implementar requests e validação de respostas, não homologar todos os contratos. OAuth com state e PKCE quando habilitado, form-urlencoded, token rotativo, GET users/me e identidade MLB. Nenhum segredo no log, host fixo, redirect rejeitado, fetch injetado, resposta limitada. Sem conversão de ID inseguro para Number. Leitura de pedidos descarta PII, valida vendedor, pedido e BRL. Notificação é dica não autenticada e não altera estoque; somente reconsulta autenticada e confirmação de conta poderá gerar efeitos. Não adotar PUT items/available_quantity genericamente: conta multi-origem depende de user_product_id, store_id, network_node_id, x-version e confirmação de quantidade; ainda verificar contratos completos.

SEG-08/SEG-11 e ARQ-01: novos módulos isolados, reaproveitar broker getScopedProviderToken e núcleo M2 posteriormente; nenhum segundo repositório de estoque/token. Não expor funções em endpoint ou registrar adapter. Testes de fixtures em npm test; CI e revisão independente pendentes. Receber app aprovado, confirmar PKCE, escopos, tipo de conta de teste e schemas reais. Próximo: integrar start/claim/session/identity/refresh no broker canônico, reconciliar anúncio por variante e depósito, homologar leitura e escrita controladas. Não confundir facts com OrderSnapshot: mapping de cancelamento, devolução, fraude e descontos ainda exige evidência.
