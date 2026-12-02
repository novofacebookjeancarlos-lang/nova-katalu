# Katálu — operação comercial com cobrança real

## Objetivo
Esta release é **produção paga**, não beta, cortesia, trial, convite ou demonstração. Nenhum usuário obtém acesso por código ou tempo gratuito. O cliente cria a conta e o catálogo, informa dados de faturamento, abre uma mensalidade real gerada no Asaas e, **somente depois da confirmação pelo servidor**, publica e utiliza a vitrine.

Repositório: `novofacebookjeancarlos-lang/nova-katalu`.
Supabase novo: `kzimrbknxnmczssirguu`. **Não utilizar a base da Katálu anterior.**

## Fluxo comercial obrigatório
1. Conta nova confirma e-mail, cria a única loja e conclui pré-configuração até o passo 6.
2. `/checkout` apresenta o plano e preço definidos pelo servidor (`CATALOG_MONTHLY_CENTS`). Nenhum valor é aceito do navegador.
3. `POST /api/billing/start` valida o token Auth e a propriedade da loja, o documento, cria/localiza pagador e assinatura real recorrente via `https://api.asaas.com/v3`. Operações incertas entram em conciliação em vez de duplicar cobranças.
4. O comprador **paga uma cobrança real no Asaas**. Um clique no link não ativa o sistema.
5. O webhook autentica `asaas-access-token`, consulta o ID da cobrança novamente na API real e reconcilia `apply_billing_snapshot`, com idempotência. A conciliação protegida por `BILLING_JOB_TOKEN` cobre atrasos.
6. Somente `status='active'`, `provider_id` vinculado, ambiente `production` e `paid_until` vigente permitem `publish_store`, `shop_available` e operações de loja. Suspensão, vencimento e estorno bloqueiam a loja e preservam os dados.
7. `Meu plano` mostra mensalidades, vencimento, situação e renovação. Renovação consulta cobranças existentes, **não cria um novo pagamento duplicado**.

## Configuração real no Cloudflare
- Segredos de servidor: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `ASAAS_PRODUCTION_KEY`, `ASAAS_WEBHOOK_TOKEN`, `BILLING_JOB_TOKEN`, credenciais R2.
- Uma chave `ASAAS_PRODUCTION_KEY` **presente** seleciona produção automaticamente, para manter compatibilidade com a configuração já feita no Worker. `ASAAS_MODE=production` é aceito, mas não obrigatório; `ASAAS_MODE=sandbox` juntamente com a chave real causa erro seguro.
- A aplicação **não utiliza** a chave de Sandbox como substituto da produção. `/api/health` retorna indisponível se o ambiente do Worker e o do banco divergirem.
- `platform_billing_environment.environment='production'` é configurado pela migração; registros existentes são rotulados como Sandbox e **não serão contabilizados como cobranças reais**.
- Confirmar no painel Asaas que o webhook de produção aponta para `https://DOMINIO/api/billing/webhook` e envia eventos `PAYMENT_*` com token exclusivo, não uma API key.

## Checklist de implantação sem atalhos
- [ ] `main` protegida, PR aprovado e CI verde no SHA publicado.
- [ ] Backup real do Supabase e **restauração comprovada** em ambiente isolado.
- [ ] Scripts SQL da release aplicados em ordem no **projeto novo**, sem perder os dados das duas lojas existentes.
- [ ] Confirmar em produção que `platform_billing_environment` e `ASAAS_PRODUCTION_KEY` usam produção; verificar `/api/health`.
- [ ] Admin correto inicializado com `PLATFORM_BOOTSTRAP_EMAIL`, MFA TOTP `aal2` ativado e segredo temporário removido.
- [ ] `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, nome do Worker e URL pública configurados no GitHub Actions.
- [ ] Testar e-mail, login, recuperação, cadastro, produtos, categorias, R2, publicação, tema e pedido WhatsApp no site real.
- [ ] Fazer **uma compra real autorizada** do plano pelo Asaas, confirmar registro em `billing_charges`, `billing_events`, `subscriptions` e liberação/expiração.
- [ ] Testar webhook repetido, atraso e conciliação; verificar que pedido e assinatura não duplicam.
- [ ] Validar cancelamento/estorno e bloqueio de vitrine, especialmente uma loja sem `provider_id` e cobranças Sandbox.
- [ ] Revisar termos, privacidade/LGPD, preço efetivo, suporte, observabilidade, backup e recuperação.
- [ ] Manter loja virtual de checkout/frete **desligada** até testes completos de Mercado Pago e Melhor Envio por lojista (PR separado).

**Critério de liberação:** somente chamar de "pronto para vender" após deploy e comprovação de pagamento **real**, webhook e assinatura funcionando no próprio domínio. Build e CI aprovados não substituem isso. A fase inicial com poucos lojistas é uma liberação comercial gradual, e **todos pagam**.

## Evidência do Pix na versão comercial
O painel usa `/api/billing/start` para solicitar ao Asaas uma mensalidade PIX de valor definido no servidor e consulta `/payments/{id}/pixQrCode`. O QR Code e o código copia-e-cola vêm da cobrança oficial da mesma assinatura. A tela consulta `/api/billing/account?payment={id}`, enquanto o registro de pagamento e a liberação da loja dependem exclusivamente da conciliação no Postgres, validada pelo webhook e pelo provedor real.

**Controle de publicação:** o Worker `vitrina-homologacao` observado no painel não é o Worker comercial indicado pelo workflow. Não usar esse Worker como evidência de produção. Confirmar primeiro a URL final, os segredos de servidor (sem exibir valores), o SHA ativo e a migração aplicada no Supabase novo. Provar uma transação real com recibo em `billing_charges`; não atribuir pagamentos ao cliente antes da confirmação.
