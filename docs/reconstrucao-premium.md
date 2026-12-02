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
