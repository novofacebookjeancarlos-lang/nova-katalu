# Cadastro de aplicativos de marketplaces — Brasil
Estado: PARCIAL, cadastro e homologação independentes por canal. Não registrar como integração operacional. Referência do callback: oauth-callback-addresses.md, publicado no release 47850255073. GET/HEAD direto não acessível nesta sessão; confirmar via navegador antes de cadastrar. Não enviar código OAuth, token ou credencial para testar callback.

## Dados comuns
Nome sugerido: Katáluu. Site: https://kataluu.com.br. Política: https://kataluu.com.br/privacidade. Termos: https://kataluu.com.br/termos. Solicitações LGPD: https://kataluu.com.br/privacidade/solicitacoes. Caminhos confirmados na árvore de rotas do GitHub; resposta HTTPS e adequação jurídica ao marketplace ainda precisam de verificação. Não alterar textos legais sem dono.
Descrição proposta (validar campo/tamanho no portal): "Katáluu é uma plataforma brasileira de catálogo e loja virtual que ajuda lojistas a administrar produtos, estoque e pedidos. A integração pretende permitir que vendedores autorizem suas próprias contas e gerenciem anúncios e pedidos de forma centralizada, respeitando permissões e regras do marketplace. A integração está em desenvolvimento e será liberada após homologação."
Preparar razão social/nome empresarial, nome fantasia, CNPJ/CCMEI quando solicitado, representante, endereço empresarial, contato de suporte, site, políticas e evidências de fluxo. A exigência exata de cada documento no portal BR NÃO VERIFICADA; preencher dados reais diretamente no portal, nunca no GitHub/chat. Não marcar aprovação já obtida.

| Canal | Portal | Callback HTTPS exato | Notificações |
|---|---|---|---|
| Mercado Livre | https://developers.mercadolivre.com.br/ | https://app.kataluu.com.br/api/integrations/marketplace/callback/mercado-livre | NÃO IMPLEMENTADO / não cadastrar URL de callback como webhook |
| TikTok Shop | https://partner.tiktokshop.com/ | https://app.kataluu.com.br/api/integrations/marketplace/callback/tiktok-shop | NÃO IMPLEMENTADO |
| Shopee | https://open.shopee.com/ | https://app.kataluu.com.br/api/integrations/marketplace/callback/shopee | NÃO IMPLEMENTADO |

Não há URL de notificação definitiva confirmada no código atual. Reservá-la somente no ingress único, após validar contrato oficial e implementar admissão durável, assinatura/reconsulta e ACK. Não inventar URL ou registrar endpoint que responde sucesso sem persistir. Se portal exigir webhook para aprovar cadastro, manter etapa pendente.

## Mercado Livre
Finalidade: aplicativo de integrador para vendedores terceiros no Brasil, categoria gestão de anúncios e pedidos conforme portal. Separado de Mercado Pago. Permissões pretendidas: identidade, catálogo/anúncios, estoque, preços, pedidos e notificações; apenas as mínimas aprovadas para o fluxo. Nomes históricos read/write/offline_access em M0 são trechos oficiais, não comprovação da lista exata atual do DevCenter. Não solicitar permissões de movimentação financeira, mensagens ou logística sem necessidade documentada.
Nomes internos propostos: MERCADO_LIVRE_CLIENT_ID, MERCADO_LIVRE_CLIENT_SECRET, MERCADO_LIVRE_REDIRECT_URI, MERCADO_LIVRE_MODE, MERCADO_LIVRE_ENABLED. Não cadastrar valores até contrato/configuração validados; flag desligada. Homologar somente test users MLB previamente atestados.

## TikTok Shop
Finalidade proposta: ISV/Connector para lojistas terceiros no Brasil; confirmar tipo/categoria, revisão e Development Shop BR no portal. Permissões pretendidas: seller/shop identity, produtos, estoque/preço, pedidos e notificações necessárias; pacote e escopos exatos dependem de API Reference e revisão BR. Não pedir acesso de creator/affiliate ou dados do comprador sem necessidade.
Nomes internos propostos: TIKTOK_SHOP_APP_KEY, TIKTOK_SHOP_APP_SECRET, TIKTOK_SHOP_SERVICE_ID, TIKTOK_SHOP_REDIRECT_URI, TIKTOK_SHOP_MODE, TIKTOK_SHOP_ENABLED. Últimos dois usados em descriptor fail-closed do candidato. Outros ainda precisam de ligação ao runtime. Flag desligada.

## Shopee
Finalidade proposta: integrador ERP/ISV multi-lojista BR. Confirmar categoria de parceiro, requisitos empresariais, sandbox, aprovações e escopos no portal. Permissões pretendidas: autorização da loja, produtos, estoque/preço, pedidos e notificações; nomes de escopos NÃO VERIFICADOS.
Nomes internos propostos: SHOPEE_PARTNER_ID, SHOPEE_PARTNER_KEY, SHOPEE_REDIRECT_URI, SHOPEE_MODE, SHOPEE_ENABLED; os dois últimos constam do descriptor do candidato; nomes de credenciais são proposta, não contrato instalado. Flag desligada.

Após criar cada app, enviar apenas status de aprovação, categorias/escopos concedidos e documentação sanitizada de INTAKE.md. Credenciais somente no gerenciador apropriado, nunca em arquivo versionado. Cadastro não é homologação.
