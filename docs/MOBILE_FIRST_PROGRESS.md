# MOBILE FIRST — PROGRESSO E MATRIZ DE COBERTURA

Atualizado: 2026-12-13. Branch: `fix/mobile-responsive-foundation-20261213`; PR #285.
**Estado geral: EM ANDAMENTO. Nenhuma rota está marcada como validada visualmente.**
Este registro distingue inspeção de código, correção enviada ao GitHub e teste realmente executado. Não equivale a certificação de cobertura.

## Inventário estático do repositório (árvore `main`)

- 19 arquivos de rotas TSX, incluindo o shell `__root.tsx`; 18 arquivos de página.
- 71 arquivos CSS em `src/`; 152 arquivos TSX em `src/`.
- 189 arquivos de teste `.mjs` ou `.cjs` em `tests/` (contagem por extensão, sem execução).
- Shells/arquitetura identificados: `src/ui/vitrina/admin-shell.css`, `src/components/merchant/workspace.css`, `src/features/control/control.css`, `src/features/auth/access.css`, `src/features/store-setup/setup.css`, `src/styles.css`.
- Autoridade de tokens: `src/ui/vitrina/tokens.css`; componentes globais: `src/ui/vitrina/primitives.css`, `management.css`, `workspace-drawer.css`, `src/styles/merchant-tables.css`.
- Componentes públicos a inspecionar: `src/features/storefront/layouts/`, `src/features/storefront/shared/`, `src/features/storefront-checkout/`.
- Inventário de arquivos não significa leitura integral de cada arquivo.

## Matriz de rotas

| Rota / arquivo | Área / componentes relevantes | Problemas/hipóteses | Código alterado | Teste visual |
|---|---|---|---|---|
| `/` — `index.tsx` | Landing, hero, navegação | Grid em duas colunas em telas estreitas | `src/styles.css` (base) | NÃO |
| `/acesso` — `acesso.tsx` | Autenticação, formulário, confirmação | Conteúdo e sheet estreitos | `src/features/auth/access.css` | NÃO |
| `/checkout` — `checkout.tsx` | Contratação/checkout | Revisão de teclado e ações pendente | Nenhuma específica | NÃO |
| `/confirmar-email` — `confirmar-email.tsx` | Confirmação, mensagens | Sheet de confirmação | `access.css` compartilhado | NÃO |
| `/conta` — `conta.tsx` | Conta, configurações | Revisão de formulários pendente | Base compartilhada | NÃO |
| `/control` — `control.tsx` | Super admin, contas, tabelas | Tabelas e filtros estreitos | `control.css`, `accounts.css`, `admin-shell.css` | NÃO |
| `/cookies` — `cookies.tsx` | Documento legal | Revisão de largura pendente | Base compartilhada | NÃO |
| `/` — `index.tsx` | Home | Revisão individual pendente | Base compartilhada | NÃO |
| `/l/$slug` — `l.$slug.tsx` | Alias de loja | Revisão pendente | Nenhuma específica | NÃO |
| `/loja/$slug/produto/$product` — `loja.$slug.produto.$product.tsx` | Produto público, variações | Revisão de seleção e galeria pendente | Nenhuma específica | NÃO |
| `/loja/$slug` — `loja.$slug.tsx` | Vitrines e carrinho | Carrinho: alvos de toque e safe area | `storefront/shared/bag.css` | NÃO |
| `/onboarding` — `onboarding.tsx` | Assistente, passos, formulários | Passos e ações em telas estreitas | `store-setup/setup.css` | NÃO |
| `/painel` — `painel.tsx` | Lojista, produtos, pedidos, estoque, clientes, modais | Contenção, controles, navegação e tabela de clientes | `workspace.css`, `products.css`, `merchant-orders.css`, `admin-shell.css`, `customers.css`, `customers.tsx` | NÃO |
| `/privacidade` — `privacidade.tsx` | Documento legal | Revisão pendente | Base compartilhada | NÃO |
| `/privacidade/solicitacoes` — `privacidade_.solicitacoes.tsx` | Solicitações | Formulário pendente | Base compartilhada | NÃO |
| `/recuperar-senha` — `recuperar-senha.tsx` | Recuperação | Teclado/feedback pendentes | `access.css` compartilhado | NÃO |
| `/revenda-entrada` — `revenda-entrada.tsx` | Entrada revendedor | Revisão pendente | Base compartilhada | NÃO |
| `/revenda` — `revenda.tsx` | Revenda | Revisão pendente | Base compartilhada | NÃO |
| `/termos` — `termos.tsx` | Documento legal | Revisão pendente | Base compartilhada | NÃO |
| `__root.tsx` | Shell raiz, meta viewport | Viewport presente; demais estados pendentes | Nenhuma | NÃO |

**Observação:** rotas com segmentos dinâmicos exigem slugs/produtos reais ou fixtures. Seções internas do painel e do super admin não são rotas independentes; ainda precisam de matriz própria por aba e modal.

## Alterações verificadas como commits na branch

1. `src/styles.css`: base mobile para grids compartilhados, formulários e navegação.
2. `src/ui/vitrina/admin-shell.css`: contenção e alvos de toque do menu.
3. `src/features/control/control.css`, `accounts.css`: filtros e controles do super admin.
4. `src/components/merchant/workspace.css`, `products.css`: contenção de telas do lojista.
5. `src/features/orders/merchant-orders.css`: interação touch em pedidos.
6. `src/features/store-setup/setup.css`: passos e ações do onboarding.
7. `src/features/auth/access.css`: sheet e campos de autenticação.
8. `src/ui/vitrina/workspace-drawer.css`, `management.css`: corrigidas regras existentes de altura mínima de botões, viewport e safe area; sem duplicar componentes.
9. `src/features/storefront/shared/bag.css`: alvos de toque e safe area do carrinho.
10. `src/styles/merchant-tables.css`: espaçamento responsivo de filtros.
11. `src/features/customers/customers.css`, `customers.tsx`: tabela de clientes passa a cards mobile, com rótulos de telefone e e-mail; desktop preserva tabela.\n12. `src/features/erp-export/erp-workspace.css`: removido `!important` do rodapé e adotado token de área de toque.\n13. `tests/ui-mobile-responsive-audit.cjs`: captura de screenshot e medição de overflow em nove larguras.

## Validação e limitações reais

- **Typecheck:** NÃO EXECUTADO.
- **Build:** NÃO EXECUTADO.
- **Testes unitários/regressão:** NÃO EXECUTADOS.
- **Playwright:** script criado, **NÃO EXECUTADO**.
- **Screenshots:** NÃO GERADOS.
- **CI GitHub:** verificações encontradas no SHA `1940ea19bbbeec522d06ae8b0c1fc0de76cd5301` (isolated, scanners, control, checkout, validate, structural); **em execução** na consulta, sem conclusão ainda.
- **Deploy:** NÃO REALIZADO.
- A tentativa de `git ls-remote` no contêiner falhou por DNS (`Could not resolve host: github.com`). Alterações feitas pelo conector GitHub, sem checkout local disponível.
- O teste automatizado precisa de servidor acessível; rotas autenticadas exigem storage state válido. Não interpretar redirecionamentos de login como validação da tela protegida.
- Regras mobile existentes foram modificadas em alguns componentes, mas há CSS adicional introduzido na fundação: **revisar e consolidar antes do merge** para evitar camadas concorrentes.

## Continuação técnica nesta sessão (commits após o ponto inicial do PR)

- Carrinho/checkout: em 420 px ou menos, a opção de entrega passa a três colunas com preço em linha própria; campos de endereço em uma coluna; feedback de sucesso/erro usa tokens sem `!important`.
- AdminShell: o cabeçalho do Control foi ajustado entre 761 e 900 px, faixa em que a navegação lateral já estava oculta.
- Navegação do lojista: alvos de toque dos itens internos utilizam altura mínima compartilhada.
- Integrações: ações e estado de atualização podem quebrar linha em telas pequenas, sem depender de texto em linha única.
- Drawers: contenção ajustada para safe area superior e histórico com quebras de texto.
- Superadmin: conteúdo das células possui contenção própria; texto de eventos administrativos pode quebrar linha.
- Autenticação: alvo do botão mostrar senha passa a 44 px com recuo correspondente no campo.
- Editor V2: nomes e detalhes de categorias não precisam extrapolar o card.
- Teste `tests/ui-mobile-responsive-audit.cjs`: adicionados rotas extras/produto por ambiente, sinais de respostas HTTP de erro, detecção de redirecionamento de áreas protegidas, ausência de sessão, elementos fora da viewport e controles pequenos.

**Validação desta continuação:** commits criados via conector GitHub; sem checkout local porque o contêiner não resolve `github.com`; testes do script e screenshots não executados. CI do novo HEAD ainda sem workflows retornados na consulta imediatamente após o commit. Nenhuma rota aprovada visualmente. **Missão em andamento.**

## Pendências e próxima ação exata

1. Obter checkout executável e instalar dependências; executar `npm run check`, `npm run build`, `npm test`, `npm run check:css` e `npm run check:css:ratchet`.
2. Inspecionar cada seção interna de `/painel` e `/control`, mapear todos os modais, tabelas, editores e formulários, com matriz por componente.
3. Executar `node tests/ui-mobile-responsive-audit.cjs` com `MOBILE_AUDIT_ORIGIN` apontando para app de teste, usando 320, 360, 375, 390, 414, 430, 768, 1024 e 1440 px; conferir screenshots e logs.
4. Corrigir falhas comprovadas no componente original e remover estilos redundantes; repetir testes em mobile e desktop.
5. Validar fluxos críticos sem alterar lógica de negócio; só então avaliar merge/publicação.

**Critério de conclusão:** nenhuma rota, aba, modal ou fluxo recebe CONCLUÍDO sem teste comprovado.
