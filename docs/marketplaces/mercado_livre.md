# Mercado Livre — M0
Consulta: 2026-12-07. Estado: PARCIAL (documentação); integração NÃO INICIADA / not_homologated. Apenas fontes oficiais. Nenhuma chamada autenticada.

## a) Autorização
OAuth 2 authorization code, troca POST https://api.mercadolibre.com/oauth/token, Bearer; read/write/offline_access e permissões funcionais mínimas no DevCenter. Access token 6 horas; refresh de uso único, substituição atômica. Validade máxima do refresh não confirmada. Redirect HTTPS estático e igualdade exata; state único vinculado à loja; PKCE se configurado. Aplicação ML separada do Mercado Pago (desde 30/08/2026). Não inferir HMAC de API de pagamentos.
Fonte: https://developers.mercadolivre.com.br/desenvolvimento-in-house ; https://developers.mercadolivre.com.br/pt_br/api-docs-pt-br/crie-uma-aplicacao-no-mercado-livre

## b) Teste
Não existe sandbox segregado; usuários de teste usam a API normal. Até 10 usuários por conta; somente compras entre usuários de teste. Modo interno sandbox significa allowlist de identidades de teste, jamais autorização de operação real. Criar vendedor e comprador MLB; manter isolados.
https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes

## c) Catálogo
POST /items; descrição em POST /items/{id}/description. Consultar categoria e GET /categories/{id}/attributes antes de publicar; required e conditional_required; GTIN obrigatório conforme categoria, motivo EMPTY_GTIN_REASON somente onde admitido. Imagens e quantidade de variações limitadas por categoria, inclusive max_pictures_per_item_var; validar formato/dimensões/restrições específicas antes de M3. Novo desenvolvimento deve considerar User Products: não presumir que variações clássicas ou título sejam aplicáveis. Mapear família, item, user_product e variante conforme capability. Status ativo/pausado/fechado e moderação: não presumir aprovação após HTTP 200; consultar anúncio. Regras específicas de imagem e moderação ainda NÃO VERIFICADAS.
https://developers.mercadolivre.com.br/pt-br/publicacao-de-produtos
https://developers.mercadolivre.com.br/pt_br/variacoes
https://developers.mercadolivre.com.br/pt_br/identificadores-de-produtos/identificadores-de-produtos
https://developers.mercadolivre.com.br/pt_br/publicacao-de-produtos/user-products

## d) Estoque e preço
PUT /items/{id} no modelo aplicável; confirmar disponível por variante. Para multiorigem, GET /user-products/{id}/stock e operações por localização/warehouse conforme contrato oficial; PUT de item pode ser ignorado ou rejeitado, Full não é estoque editável pelo seller. GET /items/{id}/prices consulta preço; POST /items/{id}/prices/standard documentado como ainda indisponível na página consultada: não implementar como disponível. Alterar preço separadamente dos outros atributos e verificar resultado. Limites de frequência por endpoint não confirmados.
https://developers.mercadolivre.com.br/pt_br/produto-sincronizacao-de-publicacoes
https://developers.mercadolivre.com.br/pt_br/produto-consulta-de-usuarios/api-de-precos
https://developers.mercadolivre.com.br/pt_br/gestao-de-estoque-multiorigem-user-products
https://developers.mercadolivre.com.br/pt_br/publicacao-de-produtos/estoque-distribuido

## e) Pedidos e pós-venda
Notificações de pedidos e envios; consultar GET /orders/{id} com token do seller, validar seller e recurso antes de importar. HTTP 200 em até 500 ms após persistência durável; deduplicar, recuperar missed_feeds (histórico até 2 dias); não confiar no corpo recebido. HTTPS obrigatório; não foi confirmado esquema HMAC próprio para todas as notificações ML (não copiar x-signature do MP); validar origem segundo guia e consulta autenticada obrigatória. Inscrever tópicos de pedidos/pagamentos/envios relevantes; estados, pagamentos, cancelamentos, reclamações e devoluções são reconciliações separadas; não repor estoque apenas porque chegou notificação. Fluxo de etiquetas, estados exatos, janelas de envio/cancelamento e endpoint de pesquisa incremental não suficientemente verificados: bloquear ações até leitura detalhada. Após 15/06/2026 apps com elevada falha/intermitência podem perder notificações.
https://developers.mercadolivre.com.br/pt_br/desenvolvimento-in-house
https://developers.mercadolivre.com.br/pt_br/descricao-de-produtos/produto-receba-notificacoes
https://developers.mercadolivre.com.br/pt_br/gerenciamento-de-pagamentos/seguranca-de-aplicacoes
https://developers.mercadolivre.com.br/pt_br/gerenciamento-de-vendas/gerenciamento-de-vendas

## f) Taxa e repetição
429 local_rate_limited: cooldown, backoff com jitter, respeitar Retry-After quando fornecido (política interna proposta); 409 concorrência: reconciliar e não duplicar. Não inventar RPM universal. Números e política específica por endpoint pendentes.
https://developers.mercadolivre.com.br/pt_br/mensagens-post-venda/autenticacao-e-autorizacao
https://developers.mercadolivre.com.br/pt_br/gestao-de-estoque-multiorigem-user-products

## g–h) Cadastro e Brasil
Brasil suportado (DevCenter brasileiro, MLB). Criar aplicação corporativa ML, configurar redirect, notificações e permissões; consultar Developer Partner Program para integradores terceiros (o quick start in-house não comprova habilitação comercial multi-seller). Documentos empresariais exigidos, aprovação DPP/certificação e requisitos de publicação da aplicação: NÃO VERIFICADOS; proprietário deve confirmar no portal. Não anunciar integração homologada.
https://developers.mercadolivre.com.br/pt_br/api-docs-pt-br/crie-uma-aplicacao-no-mercado-livre
https://developers.mercadolivre.com.br/pt_br/suporte-para-integradores

## i) Nomes propostos de configuração (sem valores)
MERCADO_LIVRE_CLIENT_ID, MERCADO_LIVRE_CLIENT_SECRET, MERCADO_LIVRE_REDIRECT_URI, MERCADO_LIVRE_MODE, MERCADO_LIVRE_ENABLED. Nomes internos propostos, não exigências de nomenclatura do provedor. Reusar criptografia existente; tokens individuais não são variáveis de ambiente.

## Lacunas de acesso
A abertura direta de https://developers.mercadolivre.com.br/pt_br/realizacao-de-testes/autenticacao-e-autorizacao e https://developers.mercadolivre.com.br/pt_br/produto-sincronizacao-de-publicacoes retornou indisponibilidade da ferramenta; excertos oficiais indexados e quick start foram acessíveis. Necessária leitura integral de contratos e requisitos pendentes antes de M3. Sem fixtures inventadas.
