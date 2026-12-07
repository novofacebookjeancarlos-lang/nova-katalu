# Roteiro de homologação do proprietário — nova Katálu

**Data:** 01/12/2026  
**Código de referência:** `main` e PR de continuação de integrações.  
**Banco permitido:** `kzimrbknxnmczssirguu` (NOVA Katálu). **Nunca usar o Supabase da Catálogo original.**  
**Estado de publicação:** a entrada na `main` não significa que a Cloudflare já tenha atualizado o site. Confirmar URL e commit implantado antes de testar no navegador.

> **Legenda:** Código implementado ≠ funcionalidade homologada. Marcar PASSOU somente após executar a ação no site publicado e observar o resultado. Usar duas contas de teste e dados fictícios. Não usar cartões ou CPF/CNPJ reais para testes de Sandbox.

## A. Contas, cadastro e loja
- [ ] A01 — Cadastro de novo usuário: receber confirmação de e-mail; validar link e voltar ao site com sessão.
- [ ] A02 — Antes de confirmar e-mail, `POST /api/billing/start` deve recusar contratação.
- [ ] A03 — Usuário sem catálogo abre `/onboarding`, informa a marca e cria a primeira loja.
- [ ] A04 — Depois de atualizar a página ou sair/entrar, informações do rascunho permanecem salvas.
- [ ] A05 — Tentar criar outra loja com a mesma conta: banco deve bloquear.
- [ ] A06 — Abrir o painel com outro usuário: nenhum produto, pedido ou cliente da primeira loja aparece.
- [ ] A07 — Testar pré-configuração no celular (390px) e desktop; não cortar botões, campos ou diálogos.
- [ ] A08 — Escolher modalidade Catálogo e alternar Loja Virtual antes de iniciar assinatura; recarregar e confirmar persistência.
- [ ] A09 — Depois de iniciar assinatura, mudança de modalidade deve ser recusada pelo servidor.

## B. Gestão do catálogo
- [ ] B01 — Criar categoria e produto com preço e variante, estoque inicial e imagem.
- [ ] B02 — Editar categoria, preço, estoque e produto; conferir gravação após recarregar.
- [ ] B03 — Abrir vitrine pública, filtrar/buscar produto e conferir estoque e preços.
- [ ] B04 — Criar carrinho e pedido pelo WhatsApp; verificar telefone, itens, quantidades e mensagem.
- [ ] B05 — Consultar pedidos e clientes no painel e verificar isolamento de loja.
- [ ] B06 — Enviar imagem JPG/PNG/WebP dentro do limite; URL da mídia deve abrir publicamente.
- [ ] B07 — Enviar arquivo acima de 5 MB ou tipo inválido: servidor deve recusar.
- [ ] B08 — Usuário de outra loja tentando acessar mídia privada ou gravar mídia da loja alheia deve receber bloqueio.

## C. Assinatura SaaS — somente Asaas Sandbox
- [ ] C01 — Finalizar as etapas de configuração sem pagamento: cadastro de produto/publicação devem permanecer protegidos.
- [ ] C02 — Tela final mostra contratação da assinatura; checkout identifica automaticamente o catálogo.
- [ ] C03 — Usuário deve informar nome e CPF/CNPJ de teste; **não** precisa de ID interno `cus_...`.
- [ ] C04 — Repetir tentativa após timeout no Asaas: não criar múltiplos pagadores ou assinaturas.
- [ ] C05 — Confirmar pagamento via webhook autenticado; painel só libera depois de confirmação do provedor.
- [ ] C06 — Repetir mesmo webhook: não gerar cobrança duplicada nem alterar período de forma incorreta.
- [ ] C07 — Enviar webhook com token inválido: HTTP 401, sem mudança no banco.
- [ ] C08 — Simular atraso, estorno, cancelamento e evento fora de ordem; validar estado e acesso.
- [ ] C09 — Conferir validade da assinatura até 23h59 do vencimento em São Paulo; bloquear no dia seguinte.
- [ ] C10 — Modo Loja Virtual não homologado não deve permitir iniciar cobrança.

## D. Control da plataforma
- [ ] D01 — Acessar `/control` com usuário cadastrado em `platform_admins`; conferir acesso.
- [ ] D02 — Lojista comum não acessa consultas globais, métricas ou comandos de suspensão.
- [ ] D03 — Ver total de lojas e assinaturas com valores reais do Supabase novo.
- [ ] D04 — Ver cobranças dos últimos 30 dias; confrontar com dados SQL (não uma soma parcial de lista).
- [ ] D05 — Suspender uma loja com motivo; consultar registro de auditoria e efeito na vitrine.
- [ ] D06 — Reverter suspensão com motivo; confirmar alteração e trilha auditável.

## E. Loja virtual — NÃO PRONTA PARA OPERAÇÃO
- [ ] E01 — OAuth Mercado Pago com lojista Sandbox, state e retorno ao painel — **aguardando aplicativo configurado**.
- [ ] E02 — OAuth Melhor Envio Sandbox, scopes, state e retorno — **aguardando aplicativo configurado**.
- [ ] E03 — Reconexão, desconexão e token expirado com renovação segura — **sem validação ponta a ponta**.
- [ ] E04 — Checkout com valor conferido pelo servidor e pagamento verificado via webhook MP — **não implementado/homologado**.
- [ ] E05 — Melhor Envio: cálculo, expiração de cotação, etiquetas, rastreamento e devoluções — **não implementado/homologado**.
- [ ] E06 — **Nunca habilitar `STOREFRONT_CHECKOUT_ENABLED` enquanto E04/E05 falharem.**

## F. Publicação
- [ ] F01 — GitHub Actions de `main`: npm ci, TypeScript, testes, build, gitleaks e Playwright aprovados no SHA implantado.
- [ ] F02 — Cloudflare: Worker da nova Katálu implantado, bindings e segredos verificados, código executando no domínio novo.
- [ ] F03 — URL pública nova responde HTTP 200; cadastro, login e vitrine navegam em celular e desktop.
- [ ] F04 — Verificar logs dos webhooks e do Worker sem registrar dados sensíveis, access tokens, CPF/CNPJ ou segredos.
- [ ] F05 — Desligar integrações não homologadas; confirmar que a Catálogo original continua inalterada.

## Interpretação do resultado
**Pode testar agora em ambiente novo:** A, B, C01–C03, C07, D01–D06 (dependendo de conta administrativa existente).  
**Exige Sandbox validado:** C04–C09 e E01–E03.  
**Não colocar em produção comercial:** E04–E06 e funcionalidades relacionadas a pagamento de compradores/frete não implementadas.

Não alegar teste executado se somente leu o código ou se apenas rodou teste automatizado local.


## P8 — ciclo real controlado das seis integrações (07/12/2026)

Este complemento substitui instruções operacionais incompatíveis das seções históricas acima. Baseline publicada: ca6f2ada40c3706991a5e3dc10487cacd8207736. Nenhum ciclo real foi executado nesta revisão. Não habilitar flags, usar credenciais reais, gerar cobrança, frete pago, anúncio ou modificar cliente real sem autorização específica. Usar loja de teste isolada e dados sintéticos; se não houver sandbox oficial, interromper antes de efeitos externos. Registrar SHA, ambiente, horário UTC, identificadores redigidos, resultado e evidência antes/depois. Nunca anexar tokens, dados pessoais ou segredos.

| Integração | Procedimento em ordem | Aceite e reversão |
|---|---|---|
| Mercado Pago | Conferir configuração oficial de OAuth e webhook; abrir integrações da loja teste, conectar conta de teste autorizada, conferir estado, criar pedido de teste na vitrine, pagar exclusivamente no sandbox oficial, observar webhook e conciliação, voltar à loja e conferir pedido. | Mesmo pedido e valor conferidos pelo servidor, evento repetido sem duplicação, nenhuma alteração de outra loja. Desconectar somente a conta teste; não estornar pagamento real. |
| Melhor Envio | Conectar conta sandbox, configurar origem e produto com peso/dimensões, cotar CEP de teste, conferir serviços e totais, selecionar entrega e testar fluxo de checkout e rastreamento suportados no sandbox. | Cotação e serviço coerentes, falha clara para CEP inválido, ausência de compra real de etiqueta. Não executar contratação de frete real. |
| Bling | Conferir callback autorizado no portal (atualmente /api/billing/account?bling_callback=1), conectar conta teste, criar três SKUs sintéticos em ambiente isolado, importar produtos/estoque, repetir sincronização, gerar pedido teste e conferir exportação. | Identidade por SKU/loja, sem duplicação, estoque consistente, erro tratável e reconexão. Não exportar pedidos reais nem sobrescrever estoque real. |
| Google Shopping | Conferir direito comercial, flag e configuração de feed em ambiente isolado; gerar feed de catálogo sintético e validar XML, preço, URL, disponibilidade e imagens; conferir mudança de estoque e repetir job autorizado de teste. | Feed válido e restrito à loja; sem publicação real no Merchant Center nem reprocessamento de jobs de produção. |
| Domínio | Usar subdomínio de teste controlado, conferir direito comercial, solicitar domínio no ambiente isolado, configurar DNS de teste conforme destino mostrado, observar certificado e resolução, verificar isolamento e remover apenas o hostname de teste. | Domínio resolve para a loja correta, HTTPS válido, nenhum impacto em domínio de cliente. Não cadastrar hostname que gere custo sem aprovação. |
| IA | Conferir direito comercial e saldo de teste; em ambiente isolado usar produto fictício para solicitar texto e imagem; conferir autorização, débito de crédito, status, histórico e comportamento em erro. | Operação vinculada à loja e consumo reconciliado, sem acesso cruzado ou dupla cobrança. Usar mock quando não houver orçamento autorizado; consumo real de API exige aprovação. |

Rotas verificadas no código: /api/integrations/status, /api/integrations/start, /api/integrations/disconnect, /api/integrations/callback; Bling ainda usa callback legado acima. Não confundir pagamentos da assinatura SaaS (Asaas) com vendas da loja (Mercado Pago). O roteiro não substitui documentação oficial e não garante disponibilidade de sandbox.

**Registro de aceite:** [ ] acesso e ambiente; [ ] fluxo positivo; [ ] erro e repetição segura; [ ] isolamento; [ ] reconciliação; [ ] evidência; [ ] limpeza controlada. Estado inicial de todos: NÃO VERIFICADO em ciclo real nesta sessão.
