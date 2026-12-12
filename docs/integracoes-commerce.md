# Integrações de comércio — estado e homologação

**Projeto:** nova Katálu. **Não alterar a Catálogo original.** Todas as contas e tokens devem pertencer ao próprio lojista. A cobrança do SaaS (Asaas) permanece independente dos recebimentos da loja.

## Entregue em código
- `commerce_connections`: credenciais cifradas em AES-256-GCM, vinculadas por `store_id` e provedor, com nonce aleatório e autenticação do escopo. Dados secretos sem permissões para `anon` e `authenticated`; somente `service_role`.
- `commerce_oauth_attempts`: autorização com estado aleatório hasheado, nonce em cookie HttpOnly/SameSite=Lax, expiração em 10 minutos e resgate de uso único. Em falha de troca, iniciar autorização novamente.
- `commerce_connection_status(shop)`: expõe ao proprietário apenas nome do provedor e datas, nunca access/refresh token.
- Endpoints `/api/integrations/start`, `/api/integrations/callback`, `/api/integrations/disconnect` e interface própria no painel de loja virtual.
- Apenas usuário autenticado, identificado pelo Supabase e proprietário de loja na modalidade `storefront` pode iniciar/remover vínculos.
- Todos os endpoints de início/troca usam variáveis exclusivamente do servidor, e a feature fica desabilitada enquanto `ENABLE_COMMERCE_OAUTH` não for `true`.
- Mercado Pago Authorization Code com state e PKCE S256; Melhor Envio OAuth em sandbox com escopos explícitos mínimos para os fluxos previstos.

## Configuração obrigatória
1. Criar aplicativos **de homologação** em Mercado Pago e Melhor Envio, definindo callbacks HTTPS **exatamente** iguais às variáveis `MP_REDIRECT_URI` e `ME_REDIRECT_URI`, terminando em `/api/integrations/callback`.
2. Configurar `MP_CLIENT_ID`, `MP_CLIENT_SECRET`, `ME_CLIENT_ID`, `ME_CLIENT_SECRET`, `ME_USER_AGENT` com e-mail técnico verdadeiro. Nunca no `VITE_*`.
3. Gerar chave de 32 bytes criptograficamente aleatória codificada em base64 para `INTEGRATIONS_ENCRYPTION_KEY`; armazenar como segredo Cloudflare, com política de rotação e backup. Se perder a chave, será necessário reconectar as contas.
4. Aplicar migrações `202612010011_store_members_foundation.sql` e `202612010012_commerce_oauth_foundation.sql` após CI e verificar RLS/EXECUTE.
5. Em homologação isolada, definir `ENABLE_COMMERCE_OAUTH=true` e testar autorização, rejeição, cancelamento, retorno, estado expirado, repetição de callback, CSRF e desconexão.

## O que NÃO está homologado
- Renovação automática dos tokens MP/ME, cotação de frete, compra/etiqueta, pagamento de pedido, assinatura de webhook MP, conciliação e reembolso.
- Aplicativos/segredos de provedores não foram configurados por esta alteração. Sem habilitação OAuth, os botões devolvem indisponibilidade deliberadamente.
- Não habilitar `STOREFRONT_CHECKOUT_ENABLED` nem aceitar pagamentos da loja virtual enquanto ciclo de pedido, estoque, frete e webhooks não forem testados em sandbox.
- Não publicar diretamente em produção nem alegar checkout funcionando apenas porque OAuth foi codificado.

## Fontes oficiais
- Mercado Pago: https://www.mercadopago.com.br/developers/pt/docs/security/oauth/creation
- Melhor Envio: https://docs.melhorenvio.com.br/reference/fluxo-de-autoriza%C3%A7%C3%A3o
- Solicitação token ME: https://docs.melhorenvio.com.br/reference/solicitacao-do-token

## Segurança operacional
- Não incluir access token, refresh token, código de autorização, nonce ou chave criptográfica em logs, URLs públicas ou respostas do browser.
- A desconexão local apaga as credenciais armazenadas; uma eventual revogação no provedor deve ser verificada separadamente.
- Os tokens do Melhor Envio expiram e exigem renovação; não tentar pagamento/frete com credencial expirada.
