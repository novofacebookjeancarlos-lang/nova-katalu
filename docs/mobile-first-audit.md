# Auditoria Mobile First — execução por rotas e componentes

Status: preparação; **nenhuma página declarada corrigida**. Não publicar somente a instalação da skill.

## Skills
- frontend-ui-engineering: Addy Osmani, `.agents/skills/frontend-ui-engineering/SKILL.md`
- frontend-design: já existente; preservar orientação Vitrina/Remote aprovada.
- web-design-guidelines: já existente; não duplicar.
- Seguir AGENTS.md, docs/STATUS.md, docs/especificacao-katalu-2.md e docs/skills.md antes de alterar interfaces.

## Escopo obrigatório
1. Autenticação, confirmação de e-mail, cadastro, onboarding e revenda.
2. Painel do lojista: navegação, visão geral, produtos, variações, categorias, estoque, importação ZIP, pedidos, clientes, aparência, banners, configurações e integrações.
3. Control: login/MFA, contas, lojas, contratos, financeiro, auditoria, monitoramento e suporte.
4. Loja pública: layouts Clássico, Segmentos, Vitrine 2, home, busca, categorias, detalhes, carrinho e checkout.
5. Landing, planos, políticas, domínios, ERP, Google Feed e demais rotas acessíveis.

## Procedimento para CADA rota
- Inventariar rota, componentes e estados (loading, empty, error, disabled, success).
- Inspecionar visualmente 320, 360, 390, 768, 1024, 1440 e 1920 px.
- Auditar overflow horizontal, legibilidade, toque, foco, teclado, zoom, formulários, tabelas, modais, menus, cards, banners, imagens, contraste e acessibilidade.
- Corrigir no componente e nos tokens canônicos de src/ui/vitrina, sem CSS paralelo, !important novo ou shell duplicado.
- Preservar regras comerciais, isolamento de lojas, checkout, integrações, funcionalidades e design aprovado.
- Testar fluxos reais e regressão; registrar arquivo/linha, antes/depois, evidências por viewport e status na matriz.
- Dividir por domínio em PRs pequenos; CI, typecheck, build, testes e verificação visual antes de integrar. Não declarar página concluída sem evidência.

## Critério de aceite
100% das rotas inventariadas com checklist individual, zero overflow indevido, ações acessíveis por toque e teclado, sem regressão funcional, sem CSS concorrente. Atualizar docs/STATUS.md em cada entrega efetiva.
