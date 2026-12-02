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
