# Plano de ação executável — Nova Katálu

**Projeto-alvo:** `novofacebookjeancarlos-lang/nova-katalu`, Supabase `kzimrbknxnmczssirguu`.  
**Referência funcional:** Katálu original (`hello-world-simple`), apenas leitura.  
**Data-base:** 01/12/2026. **Regra principal:** o projeto não será considerado pronto pelo layout; cada jornada exige teste funcional, de isolamento e operação.

## Contratos e decisões de produto
1. Quatro superfícies: marketing/auth, catálogo/loja pública, painel individual do lojista e Control exclusivo da plataforma. `/control` nunca compartilha autorização com lojista.
2. V1: **uma conta do lojista = uma loja/catálogo**; o banco deve impedir segunda loja por usuário. A loja é criada no cadastro/pré-configuração, não por administração.
3. Núcleo único de produtos, categorias, estoque, pedidos, clientes e relatórios para catálogo WhatsApp e loja virtual; diferenças só nas opções e no checkout.
4. Asaas trata **assinatura da plataforma**; Mercado Pago e Melhor Envio tratam **vendas/frete da loja**. Tokens por loja e rotas de webhook diferentes.
5. Assinatura com `paid_until` inclusivo em `America/Sao_Paulo`; só eventos confirmados pelo provedor liberam acesso. Refund/cancelamento/reconciliação têm estado explícito.
6. Cloudflare Workers para execução e R2 para mídia de novas lojas. Secrets exclusivamente no servidor e credenciais isoladas do legado.
7. Fonte de UX: 25 prints fornecidos pelo proprietário; jamais alegar paridade visual sem capturas lado a lado.
8. Reaproveitar a implementação correta já existente; não copiar 181 tabelas legadas como se cada uma fosse indispensável.

## Fases e critério de saída
| Fase | Entregável real | Aceite obrigatório | Estado |
|---|---|---|---|
| F0 — Integridade | CI verde, estado de branches, banco inventariado, ambientes separados, plano e critérios de arquitetura | `npm ci`, typecheck, testes, build e Playwright em CI | **em execução** |
| F1 — Contratos | Conta/loja única, vencimento inclusivo, migrações seguras, teste de isolamento | índice no banco, teste de duplicação, vencimento e criação inicial | **implementado com migrações/testes locais; banco hospedado não alterado** |
| F2 — Identidade | Cadastro, verificação de e-mail, perfil, onboarding pré-pagamento e reentrada | teste ponta a ponta: novo usuário, rascunho, retomada, pagamento pendente | **parcial: rota primeira loja e rascunho pré-pagamento** |
| F3 — Cobrança SaaS | Asaas adapter único, webhook autenticado, idempotência, conciliação, suspensão e renovação | sandbox: pago, atraso, estorno, retry, eventos fora de ordem | **parcial: pagador sandbox automático com reserva idempotente; sem homologação Asaas E2E** |
| F4 — Control | Layout distinto, guarda forte, métricas SQL por período, clientes, catálogos, assinaturas, suporte e auditoria | admin autorizado, não-admin bloqueado, paginação no banco, testes MFA e sessão de suporte | **parcial: indicadores globais por RPC privilegiada e testes de negação** |
| F5 — Painel lojista | Rotas por feature; CRUD de produtos, categorias, estoque, pedidos, clientes e relatórios; UX consistente | CRUD real autenticado, sem leitura de dados de outra loja | pendente |
| F6 — Catálogo | Busca, carrinho, WhatsApp, fotos R2, importação, compartilhamento, publicação e domínios | pedido, public API segura, mídia e estoque com conta de teste | pendente |
| F7 — Loja virtual | OAuth Mercado Pago e Melhor Envio por lojista, cotações, checkout, pagamento, webhook e reembolso | compra sandbox completa com valores calculados pelo servidor | pendente |
| F8 — Design e operação | Design-system, 25 referências, responsividade, acessibilidade, Cloudflare Worker homologado e observabilidade | capturas 390/768/1440/1920, axe, navegação por teclado, telemetria e deploy de homologação | pendente |

## Organização técnica-alvo
```text
src/
  routes/                  # adaptadores finos de rota/API
  features/
    auth/ onboarding/ platform-subscription/
    merchant/ products/ categories/ stock/ orders/ customers/
    catalog-public/ catalog-settings/ storefront-settings/
    payments-store/ shipping/ media/ control/ reporting/
  ui/                      # design system, sem regra de negócio
  shared/                  # contratos públicos, validação, mensagens
  server/                  # chaves, webhooks e privilégios
supabase/migrations/
tests/
docs/
design-system/
```
Critérios de arquitetura: no máximo 300 linhas por arquivo autoral (componentes idealmente 250), responsabilidades explícitas, validação no servidor, TypeScript estrito, RLS + FKs compostas `store_id`, commits versionados. Não migrar para novo padrão indiscriminadamente: extrair em etapas com regressão.

## Segurança e regras de alteração
- **Não executar DDL no Supabase hospedado sem migrar em homologação e conferir dependências**.
- Não desligar RLS, não habilitar função privilegiada genérica, não adicionar `service_role` ao browser.
- Sessões de suporte temporárias, ator verdadeiro e trilha por escrita, sem acesso a senha, e-mail, billing ou configuração de pagamento.
- `/control` deve exigir verificação no servidor; ocultar link não é controle de acesso. Rate limit e MFA devem ser considerados no fluxo real.
- Qualquer alteração de schema requer auditoria da aplicação, migração revisada, testes A/B, compatibilidade e estratégia de recuperação.
- Commits/PRs sempre com evidência e sem merge/deploy automático não aprovado.

## Observações da execução inicial
- No estado encontrado: 13 tabelas, 1 loja, 3 produtos, 12 variantes; nenhuma linha em `platform_admins`.
- `main` CI falhou esperando `Nova loja` em sessão com loja já existente. `npm ci`, `npm run check`, `npm test`, `npm run build` passaram naquele run, não nesta branch.
- A implementação existente já possui RLS básica e FK composta em catálogo, mas ainda usa `owns_store`, sem membros/papéis.
- **Primeiro lote na branch:** índice único `stores.owner_id`, vencimento inclusivo em `shop_available`, `publish_store` e `apply_billing_snapshot`, rota `/onboarding` isolada do painel, pré-configuração anterior ao pagamento, polling de ativação e teste de acesso no último dia pago.
- **Cobrança SaaS Sandbox:** removida exigência de ID manual do cliente Asaas; backend consulta/cria pagador por `externalReference`, com reserva de criação no banco e recuperação antes de nova tentativa. Nova coluna `customer_creating_since`; entradas inválidas devolvem 4xx. Falta validação ponta a ponta com Asaas e documentação dos dois preços comerciais.
- **Qualidade contínua:** GitHub Actions executa verificação de arquivos autorais alterados com máximo de 300 linhas. A dívida anterior deve ser refatorada em fases.
- **Evidência intermediária:** GitHub Actions run 46732286200 aprovado com typecheck, testes de banco, build, Playwright e segurança para o commit `80b90857` (antes dos ajustes de pagador Asaas). Builds posteriores precisam de confirmação independente.
- Aplicação no Supabase hospedado, deploy Cloudflare e teste de cobrança real **não executados**.
- Não afirmar que pagamentos da loja, frete ou suporte estão prontos: não estão.

## Evidências exigidas por lote
Comando, resultado, SHA do commit, migração aplicada ou não aplicada, links para CI, imagens desktop/mobile, testes reais/sandbox, achados de segurança e pendências. Se falhar, corrigir antes de promover; nunca maquiar teste.

## Lote de continuidade — onboarding, ativação e Control (01/12/2026)
- Etapa 6 do onboarding pré-pagamento apresenta uma chamada explícita para a assinatura, sem liberar a edição/publicação dos produtos antes de confirmação.
- Checkout agora monitora a ativação pelo Supabase e retorna automaticamente ao painel quando o estado válido for confirmado; a regra de acesso está centralizada e testada na virada do dia em São Paulo.
- O Control usa `control_metrics()` para lojas cadastradas, assinaturas ativas e receita efetivamente paga nos últimos 30 dias, sem somar apenas os 200 itens exibidos. A função nega acesso a quem não é administrador da plataforma.
- A migração `202612010009_control_metrics.sql` é **somente código de revisão**, ainda não aplicada ao banco hospedado.
- Não se confundir com conclusão das fases F2-F4: permanecem pendentes homologação Asaas Sandbox, autenticação e MFA fortes do Control, indicadores por período avançados, paginação no servidor e suporte.

## Lote de implementação avançada — 01/12/2026
- **Migrações aplicadas ao Supabase NOVO `kzimrbknxnmczssirguu`:** `one_store_and_inclusive_expiry`, `inclusive_billing_coverage`, `asaas_customer_creation_guard`, `control_metrics`, `choose_sales_mode`. Aplicadas individualmente via Supabase e verificadas no histórico; índice único, coluna de reserva e funções presentes.
- A base de destino tinha uma loja, uma assinatura, nenhuma cobrança e zero proprietário com lojas duplicadas antes da aplicação. Não foram copiados dados da Katálu original.
- **Migrações ainda não aplicadas:** `202612010011_store_members_foundation.sql` (membros/papéis de loja) e `202612010012_commerce_oauth_foundation.sql` (credenciais criptografadas, estado OAuth). Exigem CI verde e homologação de RLS antes da aplicação.
- **Cobrança:** conciliação paginada com falha explícita em limite operacional; preço definido no servidor; contratação de loja virtual bloqueada por padrão; cadastro de cobrança exige e-mail confirmado.
- **Onboarding:** escolha de catálogo vs loja virtual por RPC com autorização e restrição antes de assinatura, recuperação de criação da primeira loja após erro de rede.
- **Mercado Pago e Melhor Envio:** infraestrutura de OAuth por lojista em branch, tokens AES-256-GCM, estado de uso único e isolamento no banco. Feature `ENABLE_COMMERCE_OAUTH=false` até homologação e configuração dos aplicativos no servidor.
- **Control:** indicadores globais em SQL seguro; permanece pendente paginação do cadastro, suporte, MFA, auditoria abrangente e métricas segmentadas.
- **Observabilidade:** não considerar o checkout e-commerce pronto; pagamento do cliente, cotação real de frete, renovação de credenciais e webhooks ainda dependem de implementação/teste completo.
- O último CI completamente verde pode corresponder a commit anterior; conferir SHA exato antes de promover. Não foi feito merge da branch nem deploy Cloudflare.

## Checkout Pix no painel — 02/12/2026

- F3, DAD-03 e DAD-04. Primeira mensalidade e renovação exibem o QR Pix e o código copia e cola em `/checkout`. O servidor confere valor em centavos, estado e vínculo na cobrança oficial do Asaas. O status consultado pelo painel é o da cobrança específica da loja, registrado pelo webhook.
- Validação local com cobrança e confirmação simuladas. Nenhuma migração de banco. A confirmação de um pagamento real depende de pagamento pelo titular.

## Decisão operacional — publicação rápida (03/12/2026)
Por solicitação explícita do proprietário, o workflow Qualidade passa a ser manual (Actions > Qualidade > Run workflow), preservando integralmente testes de banco, regressões, arquitetura, Playwright/axe e evidências. O release oficial da main usa um único job e um único build, sem repetir npm test ou navegador. Mantém typecheck, Gitleaks, scanner do bundle, validações de credenciais, escopo do Worker e projeto Supabase, marcadores de migração, DNS/TLS e healthcheck após deploy. Publicações seguem serializadas; não cancelar uma implantação ativa durante o Wrangler deploy. Validação completa pode ser agrupada após lotes de mudanças, sem declarar como testado o que não foi executado. A exceção não autoriza cobranças reais de teste, liberação de flags ou alterações de banco sem validação específica. Não houve alteração de código de aplicação, dados, preços ou permissões neste ajuste.
