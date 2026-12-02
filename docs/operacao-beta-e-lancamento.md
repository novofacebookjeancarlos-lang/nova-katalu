# Operação segura — Nova Katálu: beta, cobrança comercial e loja virtual

**Data:** 02/12/2026. **Destino único:** `novofacebookjeancarlos-lang/nova-katalu` e Supabase `kzimrbknxnmczssirguu`. **Não modificar o legado.**

## Estados independentes (não confundir)
- **Código aprovado:** testes, TypeScript, build, varredura de segredos e UI verdes no SHA do PR.
- **Banco homologado:** scripts de `supabase/migrations` aplicados do zero no Postgres de teste, com duas contas, papéis e regressão.
- **Publicado e validado:** Worker mostrando o mesmo SHA, com bindings, fluxo de Auth/e-mail, upload R2 e duas lojas reais testadas.
- **Apto a vender:** cobrança Asaas real e documentos comerciais validados. A UI atual ainda pode apresentar estado Sandbox, que não é cobrança real.

## Gate 0: proteção e restauração
1. Habilitar no GitHub a proteção de `main`: PR obrigatório, status checks `checks` e `secrets`, revisões, sem force push. A API GitHub conectada não administra essa opção.
2. Confirmar quais Workers/domínios usam o Supabase **novo**; conferir SHA publicado, `/api/health`, Cloudflare R2 e callback Auth.
3. Fazer backup consistente e testar **restauração em instância isolada**; registrar backup ID, horário e procedimento de rollback. A ausência de integração de backup impede afirmar esse gate.
4. Confirmar assinatura da migração existente e executar scripts novos em banco de homologação. Rodar `npm ci && npm run check && npm test && npm run build && npm run check:ui` mais Playwright Control e Gitleaks.

## Gate 1: migração e Control protegido
1. Executar as migrações versionadas no Supabase NOVO em ordem, sem trocar de ambiente antes do restore test:
   - `202612020002_closed_beta_invites.sql`: convites e vigência independente de pagamento;
   - `202612020003_control_mfa.sql`: exige JWT `aal2` nas RPCs administrativas;
   - `202612020004_asaas_environment.sql`: separa IDs Sandbox e produção;
   - `202612020005_billing_runtime_guard.sql`: não libera loja com pagamento de outro ambiente;
   - `202612020006_control_environment.sql`: receitas e lista de cobranças por ambiente.
2. Na Cloudflare, configurar **somente no servidor** `PLATFORM_BOOTSTRAP_EMAIL` com e-mail exato da pessoa responsável já verificado no Supabase Auth (não escolher conta por ordem ou nome). Nunca expor no frontend.
3. A pessoa responsável entra em `/control`, usa **Inicializar como responsável** uma única vez e registra TOTP por aplicativo. Sem MFA, as RPCs não permitem administrar.
4. Depois de inicializar, retirar `PLATFORM_BOOTSTRAP_EMAIL` da configuração do Worker.
5. Verificar bloqueio para usuário comum, alteração de status auditada e Control em 390/768/1440/1920 px.

## Gate 2: cinco convites sem cobrança
1. Em `/control?secao=beta`, emitir **no máximo cinco convites** a e-mails reais e verificados; enviar os códigos por canal seguro. O banco guarda somente SHA-256.
2. Cada convidado cria conta/loja, escolhe **Catálogo WhatsApp**, conclui a pré-configuração e ativa o código em `/checkout`.
3. A concessão dura exatamente 7×24h desde o resgate; não gera `billing_charges` nem `billing_events`. O vencimento bloqueia o catálogo público, preservando produtos; a suspensão do Control prevalece.
4. Testar com duas contas reais a publicação, 20 produtos de teste, categorias, variantes/estoque, logo/banner R2, carrinho, pedido WhatsApp gravado e isolamento entre lojas.
5. Testar sexto convite, e-mail diferente, convite já usado, vencimento e revogação auditada.
6. Não usar CPFs reais nem cobranças de produção nos testes Sandbox.

## Gate 3: Asaas Sandbox até comercial
1. `ASAAS_MODE=sandbox` (padrão), `ASAAS_SANDBOX_KEY` e `ASAAS_WEBHOOK_TOKEN` próprios do Sandbox. No banco, `platform_billing_environment.environment='sandbox'`.
2. Validar: pagador e mensalidade, Pix confirmado na API, evento autenticado, replay, webhook fora de ordem, atraso, estorno, período até 23h59 São Paulo, renovação e conciliação.
3. Testar conversão de beta para assinatura paga, sem duplicar clientes ou substituir produtos.
4. Antes da comercialização, resolver LGPD, termos, pricing, suporte e monitoramento.

## Gate 4: entrada em produção do Asaas
1. **Não reutilizar `provider_id`, `customer_ref` nem cobranças Sandbox em produção.** Migrar contas e pagamentos reais de forma assistida; conferir todos os contratos existentes.
2. Após validação jurídica e financeira, configurar `ASAAS_PRODUCTION_KEY`, `ASAAS_MODE=production`, `ASAAS_PRODUCTION_ENABLED=true`, token de webhook próprio de produção.
3. Alterar `platform_billing_environment.environment` para `production` via operação administrada e documentada no Supabase, com plano de recuperação e sem copiar cobranças falsas. `/api/health` deve ficar verde **somente** quando Worker e banco concordarem.
4. Testar assinatura com pagamento real de baixo valor autorizado, transações oficiais conciliadas, renovação, cancelamento e estorno antes de liberar contratação ampla.
5. O Control não soma pagamentos Sandbox como receita comercial após a virada.
6. O workflow manual `.github/workflows/release-production.yml` exige `PUBLICAR-NOVA-KATALU`, segredos, build e `/api/health`. CI verde não dispara deploy por si só.

## Gate 5: Loja Virtual
- Manter `ENABLE_COMMERCE_OAUTH=false` e `STOREFRONT_CHECKOUT_ENABLED=false`.
- Só ativar com OAuth válido por loja, credenciais cifradas, pagamento Mercado Pago na conta do lojista, total calculado no servidor, webhook autenticado, estoque idempotente, frete Melhor Envio e checkout/cancelamento sandbox testados.
- Não anunciar venda virtual com Pix/frete enquanto não houver evidência de compra completa.

## Pendências externas que o código não resolve
- Habilitação de proteção da branch nas configurações do GitHub.
- Backup/restauração verificável, credenciais e deployments Cloudflare.
- E-mail confirmado da pessoa responsável pelo Control e configuração do segredo temporário.
- Segurança da autenticação Supabase: revisão de proteções contra senhas vazadas e URLs/correio.
- Contas oficiais Asaas, Mercado Pago e Melhor Envio, suas credenciais de Sandbox e produção.
- Revisão dos documentos legais e endereço oficial de suporte.

**Princípio de aceite:** nenhum lote está `CONCLUÍDO` por conter apenas código. Anexar link de CI, SHA, migração aplicada, evidências do Worker, testes publicados e incidentes resolvidos.
