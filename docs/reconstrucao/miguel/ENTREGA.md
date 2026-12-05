# Miguel — Reconstrução de UI: inventário e contrato de integração

**Origem:** `de948c1e544663159453e8d522ef903213d4d36c` (main, 05/12/2026).  
**Branch isolada:** `reconstrucao/miguel-interface`.  
**Não foi integrado o PR #143, nem feita mudança em produção ou banco.**

## 1. Estilos realmente substituídos

O ponto central de tokens está em `src/ui/vitrina/tokens.css`, carregado apenas por `src/styles.css`; visual de botões, campos, cartões, tabelas, filtros, modais, estados e indicadores está em `src/ui/vitrina/primitives.css` e os componentes em `primitives.tsx`. O shell do painel foi reconstruído em `admin-shell.css`, a autenticação em `features/auth/access.css`, Control usa os tokens globais, e a organização de lojista em `components/merchant/workspace.css` e `navigation-shell.css`.

**Medição inicial:** 79 CSS no diretório `src`, 405,686 bytes de fonte. **Estado deste candidato:** 70 CSS no diretório `src`, 334,956 bytes. Diferentes CSS de operações e vitrines preservam suas classes e características específicas, mas não definem um segundo `:root` ou um plano de cores global. Nenhum arquivo removido fica sendo importado. O único `@import` de `tokens.css` passa a existir em `src/styles.css`.

**CSS removidos integralmente** (12):
- `src/features/platform-subscription/personalized-pricing/plan-builder.css`
- `src/features/platform-subscription/upgrade-marketplace.css`
- `src/styles/merchant-pix.css`
- `src/styles/merchant-plan.css`
- `src/styles/remote-merchant-components.css`
- `src/styles/remote-reference-control.css`
- `src/styles/remote-reference-foundation.css`
- `src/styles/remote-reference-merchant.css`
- `src/styles/remote-reference-onboarding.css`
- `src/styles/remote-reference-settings.css`
- `src/styles/remote-settings.css`
- `src/styles/remote-workspace.css`

**CSS reconstruídos/modificados em lugar do original** (19):
- `src/components/legal-shell.css`
- `src/components/merchant/navigation-shell.css`
- `src/components/merchant/onboarding-steps.css`
- `src/components/merchant/store-preview.css`
- `src/components/merchant/workspace.css`
- `src/features/auth/access.css`
- `src/features/control/control-access.css`
- `src/features/control/control.css`
- `src/features/control/design-system.css`
- `src/features/orders/merchant-orders.css`
- `src/features/platform-subscription/public-plans.css`
- `src/features/storefront/layouts/classico/classico.css`
- `src/features/storefront/layouts/segments/segments.css`
- `src/styles.css`
- `src/styles/settings-forms.css`
- `src/ui/vitrina/admin-shell.css`
- `src/ui/vitrina/dashboard.css`
- `src/ui/vitrina/management.css`
- `src/ui/vitrina/tokens.css`

## 2. Componentes e jornadas reconstruídos

- `src/ui/vitrina/primitives.tsx` + `.css`: componentes únicos de ação, superfície, entrada, mensagem, tabela e status.
- `src/components/merchant/navigation-model.ts`, `navigation.tsx`: grupos por responsabilidade, visibilidade por modalidade e atalhos canônicos, grupo ativo aberto e demais recolhidos, vitrine na mesma aba.
- `src/features/auth/access.*`, `credentials.ts`, `email-link.tsx`, `email-confirmation.tsx`: autenticação com próxima etapa contratação, sem configuração visual prévia.
- `src/features/commercial-ui/contracts.ts`, `client.ts`: leitura validada do catálogo, direitos, cotação e aceite, com erros sanitizados.
- `src/features/commercial-ui/plan-cards.tsx`, `src/features/landing/commercial.tsx`, `src/features/platform-subscription/public-plans.tsx`: planos públicos servidos pelo Adão, sem preços, capacidades ou configurações personalizadas hardcoded.
- `src/routes/checkout.tsx`: seleção de base, cotação, confirmação com identificador de operação estável para retentativa e estado **pendente** até observação do provedor; não marca pagamento como concluído.
- `src/features/platform-subscription/upgrade-marketplace.tsx`: "Turbine seu plano", direitos do Adão, ofertas publicadas e preços recebidos do servidor. Mudanças dependentes de valores proporcionais e fatura consolidada são exibidas como não contratáveis.
- `src/features/control/commercial-control.tsx` + `store-contract.tsx`: catálogo Control autenticado, direitos por loja e estado explícito do financeiro consolidado ainda indisponível; não apresenta dois financeiros com fontes diferentes.
- `src/components/variant-editor.tsx`, `merchant/product-draft.ts`, `src/features/storefront/layouts/classico/classico.css`, `segments/segments.css`: cadastro de variações com zero explícito, rascunhos existentes e vitrines Moda/Clássico mais compactas.

**Interfaces obsoletas também removidas**:
- `src/features/control/finance.tsx`
- `src/features/control/plan-settings.tsx`
- `src/features/control/store-upgrades.tsx`
- `src/features/control/subscription-operations.tsx`
- `src/features/platform-subscription/personalized-pricing/plan-builder-card.tsx`
- `src/features/platform-subscription/personalized-pricing/preview-state.ts`
- `src/features/platform-subscription/personalized-pricing/trial-confirmation.tsx`
- `src/features/platform-subscription/personalized-pricing/unified-plan-options.tsx`
- `src/features/platform-subscription/plan-sections.tsx`
- `src/features/platform-subscription/upgrade-mark.tsx`
- `src/features/platform-subscription/upgrade-screen.tsx`

## 3. Autoridades e fronteiras

**Adão:** `/api/commercial?view=catalog` e `view=state`; `POST /api/commercial` actions `quote`, `accept` e provisionamento mínimo de lojista após e-mail confirmado; oferta versionada e direito efetivo do servidor. O código Miguel não avança artificialmente `onboarding_step=6`, não gera direitos, nem considera sucesso de cotação como pagamento. Apenas a seleção de **modalidade** é passada do cadastro ao checkout.

**Roberto:** um único contrato Asaas e observação financeira verificada. O contrato público atual não expõe os itens contratados, quantidades e valores de pró-rata, pendências, histórico de cobranças nem alterações agendadas em DTO confiável. **Dependência concreta:** endpoint canônico com carrinho completo, cotação da alteração (valor agora/mensal consolidado), agenda, cancelamento e histórico. Sem isso o botão de confirmação de adicionais fica desativado, em vez de inventar uma operação paralela.

**Felipe:** cadastro, estoque, pedidos, frete, Mercado Pago e Melhor Envio continuam nos componentes de operação com autoridade transacional. Esta branch só altera a apresentação, não os escritores de estoque.

**Eva:** integrar contratos dos agentes, migrar as visões financeiras e as antigas telas que ainda dependem de projeções legadas. Nenhuma produção foi publicada por Miguel; a migração de históricos de layouts/contratos é responsabilidade da integração.

## 4. Verificação de qualidade

Workflow `.github/workflows/reconstruction-miguel-ui.yml`: `npm ci`, `npm run check`, `npm test`, build, testes de navegador com Chromium, axe e screenshots em **390/768/1440/1920 px**. A suíte de navegação do lojista registra imagens individuais e testa ausência de overflow. Control e jornada comercial são testados separadamente. Fixtures **exclusivas de testes**, sem chamadas reais ao Asaas/Supabase.

**Pendência visual:** testes automatizados não substituem inspeção individual; revisar imagens da execução mais recente antes do merge. A presença de telas dependentes de APIs em construção não autoriza apresentar dados antigos como resultados definitivos.

## 5. Revisão final de contratos e testes antigos

- **Control público e administrativo têm contratos diferentes.** O cliente público usa `offerId`, `state`, `version`; a leitura privada do Control usa `publishedOfferId`, `status`, `publishedVersion`, `salesEnabled`, `featureEnabled`. Foram separados validadores e três testes de regressão em `tests/control-commercial-contract.test.mjs`. Rascunhos sem preço não são vendidos nem mostrados como disponíveis.
- **Projeção financeira legada retirada da interface Control.** A visão geral e a lista de lojas/usuários não usam `control_metrics`, `paid_until`, mensalidade antiga nem inferência de status pago. O direito é apresentado por `commercial_control_store_snapshot`; o resumo financeiro consolidado permanece explicitamente indisponível até o DTO Roberto. A operação administrativa de suspensão e bloqueio de contas permanece separada dos direitos pagos.
- O teste antigo `tests/ui-control.cjs` foi reconstruído para as telas canônicas e inclui regressões de **MFA inválido, bloqueio de administrador, autenticação incorreta**, isolamento das leituras e axe em quatro larguras. O teste paralelo redundante `tests/ui-reconstruction-control.cjs` foi removido.
- Screenshots foram configurados em viewport fixo com animações desabilitadas para evitar capturar frames inconclusos ou páginas extremamente longas. Cada seção gera PNG individual por resolução.
- Dependências das autoridades permanecem explícitas: Adão/Eva precisam entregar as RPCs definitivas no ambiente integrado, Roberto deve definir dados de mensalidades e alterações sem autorização sintética, Felipe deve verificar operações reais e Eva é a única autorizada a integrar/publicar.

## 6. Edição administrativa de preços, sem cálculos locais

O Control agora implementa a sequência server-authoritative: **definir recurso em rascunho → preparar definição autorizada → publicar versão imutável com vendas inicialmente pausadas → habilitar venda mediante confirmação explícita**. A interface nunca cria direitos ou faturas. O valor inserido em reais é apenas codificado como centavos para transporte, sem pró-rata, desconto, precificação ou cálculo de mensalidade no frontend. Somente o proprietário habilitado pelo Control poderá executar as ações, protegidas pelas funções canônicas do Adão. Ofertas podem ter dependências e loja exclusiva.

O teste `tests/ui-control.cjs` exerce publicação versionada, impossibilidade de ativação automática, ativação explícita, MFA inválido e acesso negado com fixtures isoladas. A compra pelo lojista de adicionais continua bloqueada até disponibilização do DTO financeiro de Roberto.
