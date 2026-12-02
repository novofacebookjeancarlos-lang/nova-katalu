# Matriz de reconstrução premium
Base 82de87da135fe89860b9f9e5ca4ea85c6f0a21cb. Branch de trabalho; produção preservada.

| Área | Status |
|---|---|
| /painel — shell, navegação | Novo shell independente; CI pendente |
| /painel — visão geral, produtos, categorias, estoque, importação, pedidos, clientes, financeiro, configuração, prévia | Pendente: reconstrução individual |
| /control — shell | Novo shell; CI pendente |
| /control — resumo, lojas, cobranças, auditoria, componentes | Pendente: reconstrução individual |
| /acesso, /onboarding, /conta, /checkout | Pendente |
| /, /termos, /privacidade | Pendente |
| /loja/$slug, /loja/$slug/produto/$product, /l/$slug | Preservar modelos e URLs; revisão pendente |
| /api/* | Contratos preservados |

React 19, TypeScript 5.8, TanStack Start/Router, Tailwind 4, Zod, Lucide. Referências shadcn/dashboard e shadcn-admin consultadas; componentes próprios, sem instalar bibliotecas sem lockfile validado. Mantidos logo, azul, DM Sans. Novo shell não usa seletores de navegação legados. Estilos do onboarding e componentes de conteúdo ainda não migrados preservados. Nenhuma mudança de banco, regras de negócio, integração ou infraestrutura. CI e revisão visual obrigatórias antes de merge.

## Commit 2 — Dashboard
Visão geral do lojista reconstruída em componentes compartilhados; métricas de pedidos, produtos, categorias e receita reais disponíveis no contexto atual. Resumo Control usa os indicadores reais do repositório. Skeletons e animação de entrada dos diálogos adicionados. Removida remontagem do editor ao navegar para preservar rascunhos. Atenção: as consultas atuais do painel podem ser limitadas pelo backend; validação de agregação e paginação completa pendente. CI e revisão visual pendentes.

## Commit 3 — Conta, assinatura e componentes de gestão
Conta e checkout da assinatura passam ao shell compartilhado, mantendo fluxos de autenticação e cobrança. Folha antiga de navegação substituída, seletores redundantes da conta removidos. Tabelas do Control recebem paginação local (15 registros). CSS de gestão e diálogos substituído por estilos tokenizados. Catálogo administrativo começa a consumir tokens comuns; formulários e consultas existentes preservados. Validação pendente.

## Commit 4 — Acesso e início do onboarding
Novo shell visual de login/cadastro/recuperação e criação inicial da marca, sem utilizar a classe antiga access-workspace. CSS substituído; ilustração usa imagens de demonstração existentes. Autenticação, confirmação de e-mail, criação de loja e validações preservadas. Teste de seleção do novo shell atualizado, mantendo verificações de cor, tipografia, overflow e acessibilidade. Etapas posteriores do onboarding continuam pendentes.

## Commit 5 — Isolamento de prévias
Falha preexistente observada no CI da main (run 46934763777, teste ui-forms linha 227: título da prévia Tênis escuro em vez de branco). Estilos genéricos administrativos excluem descendentes de vitrines antigas e novas. A correção ainda requer execução dos testes; nenhuma alteração em layouts públicos.

## Ciclo de 2 de dezembro — diálogos administrativos

Base auditada: `ab946c4`. A [pesquisa externa](pesquisa-ui-premium.md) registra adoção, manutenção, licença detectada e candidatos por superfície. A revisão cobriu as rotas públicas, autenticadas e seus pontos de entrada visual. Os arquivos TSX acima de 200 linhas na base são `src/routes/checkout.tsx` (227) e `src/components/merchant/product-form.tsx` (211).

| Verificação | Local e severidade | Correção |
|---|---|---|
| ARQ-03, interação isolada da lógica de negócio | `src/ui/vitrina/dialog.tsx:16`, média | Unificar botões de saída e Escape, conservar o foco e o estado modal até o fim da animação, bloquear interações repetidas e conservar os estados ocupados existentes. |
| Acessibilidade, valor de indicador e landmarks | `src/ui/vitrina/dashboard.tsx:12` e `src/ui/vitrina/admin-shell.tsx:15`, média | Expor o valor final como texto para leitores de tela e usar cabeçalho semântico na barra móvel. |
| Validação seção 16, variantes de financeiro | `tests/ui-forms.cjs:342`, média | Exercitar financeiro do catálogo com dados de teste e manter a asserção de faturamento da loja virtual no modo correspondente. |

- [x] Diálogos administrativos compartilhados: saída animada, teclado, movimento reduzido e folha móvel.
- [x] Control com Playwright e axe, usando respostas simuladas: 360, 390, 768, 1024, 1440 e 1920 px. Inclui tabulação, Escape, Cancelar, restauração de foco, preferência de movimento e suspensão simulada.
- [x] Capturas antes e depois do diálogo de suspensão nas seis larguras e inspeção visual de 390 e 1440 px.
- [ ] Validação autenticada em homologação dedicada: clientes, categorias, estoque, despesas, pedidos e autorização de Control.
- [ ] Revisão completa de shell, indicadores e atalhos do painel lojista.
- [ ] Revisão de produtos: listagem, filtros, cadastro/edição, imagens, variantes, cores, tamanhos, preços, categorias, estoque, ações em massa e exclusão.
- [ ] Revisão de pedidos e clientes: lista, filtros, detalhes, contatos, histórico, WhatsApp, confirmação e cancelamento.
- [ ] Revisão de Financeiro: indicadores, gráficos, filtros, despesas, pagamentos, estados vazios e tooltips.
- [ ] Revisão de configuração, conta e checkout: aparência, temas, mídia, pagamentos, entrega/retirada, contatos, redes, assinatura e perfil.
- [ ] Revisão de login, cadastro, confirmação de e-mail, recuperação e onboarding completo.
- [ ] Revisão da home: navegação, hero, demonstrações, carrosséis, planos, depoimentos, FAQ, CTAs e rodapé.
- [ ] Revisão de cada uma das cinco vitrines: entrada, categorias, galeria, produto, favoritos, variantes, sacola, WhatsApp, checkout, troco e entrega.
- [ ] Homologação dedicada, comparação visual ampla, gravação das interações e publicação verificada no Cloudflare.

A navegação pelas vitrines encontrou problemas de acessibilidade anteriores à reconstrução compartilhada. As páginas de listagem com banner composto somente por imagem ganharam um título sem alteração da composição. O rótulo da sacola passou a reproduzir o texto e a contagem que aparecem no botão. No Fitness, as superfícies azuis com texto branco, o selo de desconto e o preço anterior ganharam contraste. Os fluxos de sacola, estoque e pagamento conservam as implementações existentes.

- [x] As cinco vitrines de demonstração passaram no axe e na verificação de largura da página em 360, 390, 768, 1024, 1440 e 1920 px, com movimento reduzido.
- [x] TypeScript, 39 testes automatizados, build para Workers e inspeção de credenciais privilegiadas no bundle público passaram localmente.
- [x] Após integrar a atualização de roteamento da main, passaram a checagem de arquitetura, TypeScript, 42 testes automatizados, build e varredura do bundle público. A suíte Playwright de formulários e fluxos passou em 390, 768, 1024, 1440 e 1920 px. O mesmo roteiro passou em uma execução separada a 360 px, largura agora incluída na suíte. Evidências de navegador usam demonstrações locais e respostas de teste.
