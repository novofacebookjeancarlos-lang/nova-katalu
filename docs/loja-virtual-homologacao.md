# Loja Virtual — preparação técnica e homologação

**Referência:** PR #25 sobre PR #16. Ambiente real não ativado. Nenhuma cobrança ou compra de frete realizada nesta implementação.

## 1. Bloqueios por padrão

Para manter a loja virtual fechada até homologação completa:

- Worker: `ENABLE_COMMERCE_OAUTH=false`, `STOREFRONT_CHECKOUT_ENABLED=false`.
- Banco: `public.storefront_checkout_runtime.enabled=false` e `environment='sandbox'`.
- Pagamento: `MP_MODE=sandbox` e token OAuth específico do lojista, rotulado `commerce_connections.environment='sandbox'`.
- Frete: `ME_MODE=sandbox` e token OAuth próprio do lojista, idem.
- Controle de tráfego: `STOREFRONT_RATE_SECRET` privado, chave de 24 ou mais caracteres; a aplicação usa `CF-Connecting-IP` exclusivamente como entrada de HMAC-SHA256 e só armazena o hash.
- Webhook: `MP_WEBHOOK_SECRET` privado, assinatura `x-signature`/ `x-request-id` validada em tempo constante antes de qualquer consulta. Nunca confiar no status recebido no corpo.
- Criptografia OAuth existente: `INTEGRATIONS_ENCRYPTION_KEY` no servidor, nunca no navegador.

**Não habilitar a compra enquanto o ciclo de etiqueta e o Sandbox completo permanecerem pendentes.** O código atual é a fundação de checkout e pagamento, não uma certificação de logística completa.

## 2. Arquivos e migrações

Aplicar **somente após ensaio de restauração e revisão em banco de homologação**:
- `202612020008_storefront_checkout_foundation.sql` — cotação idempotente, total confiável, reserva de estoque e pedidos online.
- `202612020009_storefront_payment_state.sql` — estado do pedido, evento financeiro único, confirmação e estorno sem dupla movimentação.
- `202612020010_storefront_rate_limit.sql` — limiter por hash do IP/loja/operação em janela de 10 minutos.
- `202612020011_shipping_address.sql` — telefone e endereço do comprador, CEP validado contra a cotação.
- `202612020012_oauth_environment.sql` — identifica credenciais OAuth de Sandbox ou produção.

Rotas do Worker, todas protegidas por flags de lançamento:
- `GET /api/storefront/status?slug=...` — apenas disponibilidade, sem credenciais.
- `POST /api/storefront/quote` — carrinho com variantes/quantidades e CEP; preços e dimensões obtidos do banco e Melhor Envio da loja, com opção de retirada.
- `POST /api/storefront/checkout` — pedido idempotente, identidade do comprador, cotação válida e reserva transacional; criação de preferência Checkout Pro com chave estável.
- `POST /api/storefront/mp-webhook` — autentica assinatura, identifica a conta Mercado Pago do lojista, consulta o pagamento oficial e só então concilia o pedido.
- Painel da loja: `Configurações → Frete e retirada` para CEP, retirada e dimensões reais dos produtos.

## 3. Regras de segurança verificáveis

1. No navegador não trafegam service_role, refresh/access tokens OAuth, preço escolhido manualmente ou dados de outra loja.
2. O total, as fotos e o estoque vêm do banco; a cotação usa exclusivamente o carrinho canonizado.
3. A mesma `requestKey` não pode mudar produtos, quantidades, destinatário ou modo de envio.
4. Uma variante reservada não pode ser revendida se a disponibilidade cair abaixo da quantidade.
5. Um webhook repetido ou fora de ordem não debita estoque duas vezes, nem marca pedido como pago sem comprovação da API.
6. Se houver confirmação de pagamento mas estoque insuficiente, o pedido deve ficar como `paid_needs_review` / `fulfillment_status=blocked`, exigindo tratamento e eventual estorno. Não fingir envio.
7. O estorno devolve estoque uma única vez e grava `stock_adjustments`.
8. Ambiente de token de cada loja e modos globais MP/ME não podem ser misturados. Checkout comercial exige ativação explícita.
9. Formulário de entrega exige nome, e-mail, telefone e endereço com UF/CEP para envio; retirada não leva endereço.

## 4. Testes obrigatórios antes de ativar

- `npm ci`, `npm run check`, `npm test`, `npm run build`, Gitleaks e Playwright.
- Postgres local: pedidos, dois lojistas, cotação alterada, novo pedido excedendo reserva, identificação do comprador, valor adulterado, status do webhook, reembolso, carrinho/loja errados.
- Sandbox MP: OAuth de **cada loja**, preferência real, pagamento de teste, recusa, status pago, refund, evento duplicado, signature inválida e queda temporária do provedor.
- Sandbox ME: origem e destinatário válidos, embalagem, valor de frete personalizado, serviço indisponível, CEP incorreto, autorização expirada, renovação do token.
- **Etapa logística ainda pendente:** dados/documentos do remetente, documento fiscal/DC-e aplicável, inclusão do frete no carrinho, pagamento de etiqueta na carteira do lojista, geração, impressão, rastreio, cancelamento e devolução.
- Conta nova, duas lojas diferentes, celular/desktop e e-mails reais de autenticação; capturas e logs sem dados pessoais.

## 5. Por que o checkout não pode ser liberado agora

O código ainda não contém a etapa final de compra de etiquetas e rastreamento operacional do Melhor Envio. Para executar Sandbox E2E, também são necessárias contas e aplicativos externos configurados, redirecionamentos autorizados e credenciais que não devem ser presumidas nem fabricadas.

As APIs e requisitos atuais de etiqueta devem ser conferidos na documentação do Melhor Envio:
- https://docs.melhorenvio.com.br/reference/inserir-fretes-no-carrinho
- https://docs.melhorenvio.com.br/reference/compra-de-fretes-1
- https://docs.melhorenvio.com.br/reference/geracao-de-etiquetas

As datas e estados do projeto só são considerados liberados depois de observados no Worker publicado; CI verde significa implementação testada, não compra comercial homologada.
