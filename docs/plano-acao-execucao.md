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
| F1 — Contratos | Conta/loja única, vencimento inclusivo, migrações seguras, teste de isolamento | índice no banco, teste de duplicação, vencimento e criação inicial | **implementado na branch, ainda não homologado** |
| F2 — Identidade | Cadastro, verificação de e-mail, perfil, onboarding pré-pagamento e reentrada | teste ponta a ponta: novo usuário, rascunho, retomada, pagamento pendente | pendente |
| F3 — Cobrança SaaS | Asaas adapter único, webhook autenticado, idempotência, reconciliação, suspensão e renovação | sandbox: pago, atraso, estorno, retry, eventos fora de ordem | pendente |
| F4 — Control | Layout distinto, guarda forte, métricas SQL por período, clientes, catálogos, assinaturas, suporte e auditoria | admin autorizado, não-admin bloqueado, paginação no banco, testes MFA e sessão de suporte | pendente |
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
- **Neste primeiro lote:** índice único `stores.owner_id`, vencimento inclusivo em `shop_available` e `publish_store`, ajuste no painel para não selecionar múltiplas lojas e teste de fluxo inicial separado. Aplicação no Supabase hospedado e CI ainda dependem de validação.
- Não afirmar que pagamentos da loja, frete ou suporte estão prontos: não estão.

## Evidências exigidas por lote
Comando, resultado, SHA do commit, migração aplicada ou não aplicada, links para CI, imagens desktop/mobile, testes reais/sandbox, achados de segurança e pendências. Se falhar, corrigir antes de promover; nunca maquiar teste.
