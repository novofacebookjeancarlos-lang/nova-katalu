# Matriz de homologação da Vitrina

A auditoria da Katálu forneceu o inventário de rotas e as evidências por ambiente. Os caminhos abaixo correspondem às áreas do ZIP original. Esta matriz lista os fluxos testáveis e as lacunas para paridade.

| Tela ou fluxo | Referência na Katálu | Rota Vitrina | Ações disponíveis | Estado | Evidência |
|---|---|---|---|---|---|
| Home, planos e ajuda | src/routes/index.tsx, planos, páginas públicas | /, /termos, /privacidade | Demonstração da vitrine, entrada no painel, cadastro, comparação e FAQ | Textos para homologação. Demonstração interativa do painel e termos comerciais pendentes | Build local |
| Entrada, cadastro e conta | auth.tsx, esqueci-senha.tsx, redefinir-senha.tsx | /acesso, /conta, /painel | Cadastro, confirmação pelo Supabase, login, recuperação, redefinição, e-mail e logout | Código integrado ao Auth. Entrega de e-mail e URLs de retorno precisam de teste publicado | TypeScript e build local |
| Plataforma mensal | checkout.loja-vitalicia, process-asaas-event, reconcile-billing | /checkout, /api/billing/* | Contratar ou recuperar, assinatura e conciliação | Credenciais sandbox, ciclo real e ações de cancelamento e reativação pendentes | PGlite cobre deduplicação, fora de ordem, estorno e recuperação após confirmação |
| Onboarding e publicação | onboarding.*, configurar.produtos, app settings | /painel | Nome, layout com cinco demos e checkout. Produtos, identidade e publicação pelo painel após ativação | A publicação exige assinatura válida e produto visível. Teste real depende de conta confirmada e mensalidade | Teste de interface com dados simulados em cinco larguras |
| Fotos | settings e módulos media | /painel | Envio de fotos e logo para Storage isolado, até cinco fotos por produto | Bucket exclusivo. Imagens têm URL pública. Validação publicada com login pendente | Teste local de escrita na própria pasta e bloqueio entre lojas |
| Produtos e categorias | _app.products.index, categories, settings.variacoes | /painel | Criação, edição, categoria, variações, preço e estoque | Filtros, exclusão e gestão avançada pendentes | PGlite e TypeScript |
| Pedidos e clientes | _app.orders, _app.customers | /painel | Consulta de pedidos e nome do comprador | Gestão de clientes e atualização de pedidos pendentes | PGlite cria pedido pendente idempotente |
| Frete e entrega | _app settings e src/lib/commerce | /loja/:slug | Carrinho | Cotação, frete próprio e integração pendentes | Sem aceite |
| Vitrine e WhatsApp | src/lib/public-catalog.functions, public-order, commerce | /loja/:slug, /loja/:slug/produto/:product | Quatro layouts, busca, variantes, preço, carrinho, pedido WhatsApp | Navegação por categorias e trilha de pedido confirmado pendentes | Isolamento e disponibilidade no PGlite |
| Mercado Pago | commerce e webhooks Mercado Pago | /loja/:slug | Criação de pedido online pendente | Pagamento e confirmação sandbox pendentes | Sem aceite |
| Cupons, promoções, financeiro e relatórios | _app.marketing, _app.financeiro | — | — | Pendentes | Sem aceite |
| Tema, contatos e domínio | settings.domain, storefront | /painel | Cores, fontes, logo, WhatsApp, rascunho e publicação | Verificação e roteamento de domínio próprio pendentes | PGlite testa publicação |
| Control e histórico | control.stores, control.financial, control.suporte | /control | Busca, filtro, assinatura, receita das cobranças exibidas, suspensão, reativação e auditoria | Suporte delegado, ajustes de usuário, liberação manual, financeiro agregado e conciliação administrativa pendentes | PGlite testa papéis, suspensão, reativação e auditoria |
| Miniaturas de produto (03/12/2026) | Capa e foto da variação; fallback sem foto | /painel, /control, /loja/:slug | Produtos, estoque, compras, pedidos, histórico, IA, importação, detalhes e sacola | Implementação em branch; validação visual específica e deploy pendentes | Teste unitário product-photo e verificações Playwright de pedidos/Control; resultados em CI |
| Isolamento de duas lojas | RLS e funções de owner da Katálu | APIs Supabase | Leitura e gravação restritas, inclusive upload | Validado localmente. Teste autenticado publicado pendente | tests/database.test.mjs |

## Skills aplicadas

Frontend Design, UI UX Pro Max e Bencium Controlled orientaram a identidade, formulários e hierarquia da landing e do Control. Composition Patterns e React Best Practices orientaram o compartilhamento da sessão, da mídia e da vitrine. Web Design Guidelines orientou rótulos, feedback e navegação. Supabase e Postgres Best Practices orientaram grants, políticas e trilha administrativa. Asaas Billing delimitou os testes ainda exigidos para a assinatura. Migração Katálu e Writing Plans orientaram esta matriz. Systematic Debugging e Verification Before Completion orientaram o diagnóstico e o registro dos resultados. A revisão de código foi local, sem revisão independente concluída.

## Evidência publicada em 30/11/2026

- Cloudflare Workers, aplicação vitrina-homologacao. Build do commit 2e13c9d implantado.
- Chrome desktop: home com CTA de cadastro, abertura e renderização do formulário em /acesso e Control anônimo pedindo login.
- Chrome com viewport 390 × 844: busca por Duna, adição ao carrinho, submissão no modo demonstração e navegação até a página de produto. A demonstração não cria pedido no banco.
- Supabase hospedado exclusivo: migrações de mídia e Control aplicadas. A validação de RLS da gravação de mídia, suspensão e reativação com histórico foi executada no Postgres local.
- Jornada autenticada publicada, recebimento de confirmação por e-mail, pagamentos sandbox e teste publicado de duas lojas seguem pendentes. Nenhum dos cinco fluxos completos atingiu o aceite publicado nesta revisão.

### Confirmação de e-mail e recuperação

DAD-02 e SEG-10. A confirmação usa o SDK Supabase com TokenHash no fragmento e exige ação explícita na rota. A recuperação usa uma rota e um tipo de token próprios. Os templates de produção ficam em `supabase/templates` e devem ser instalados no painel do projeto depois que as rotas e a logo estiverem publicadas. O Supabase pode responder `otp_expired` tanto para tokens expirados quanto consumidos. A interface reconhece reutilização no mesmo navegador por um marcador derivado e mostra uma mensagem combinada nos demais casos. A seleção de plano continua nos metadados da conta.
