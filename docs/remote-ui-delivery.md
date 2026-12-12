# Vitrina — reconstrução visual Remote (01/12/2026)

## Referência e escopo
Fonte aprovada: ZIP "Remote Web Onboarding" fornecido pelo proprietário (25 PNGs). Telas 02–09: autenticação, 10–19: onboarding, 20–23: confirmação, 24–25: dashboard. Tela 01: landing page, implementada após as telas internas. Paleta amostrada no screenshot: #173C98 (barra), #F3F5F9 (fundo); azul CTA #2E61ED aproximado.

## Alterações em main
- `/acesso`: nova estrutura split-screen, formulário centrado, cadastro com nome, ver/ocultar senha e confirmação por modal; autenticação continua Supabase.
- `/painel`: nova sidebar, navegação responsive, progresso do onboarding, componentes de tabelas, métricas, categorias, produtos, pedidos, estoque, clientes, relatórios e aparência ressignificados pelo kit visual.
- `/control`: dashboard administrativo com menu, métricas, busca, filtros, cobrança e histórico preservados.
- `/conta` e `/checkout`: novo shell visual unificado. O checkout permanece no modo de teste Asaas existente.
- Skill: `.agents/skills/vitrina-design-system/SKILL.md`; estilos em `src/styles/remote-*.css`.

## Contratos preservados
Sem alteração das migrações, do Supabase dedicado, das RPCs de administração, da implementação Asaas, do Cloudflare ou da Katálu original. Nenhum token/segredo foi incluído. Layouts públicos das lojas dos clientes continuam com seus temas próprios.

## Verificação
A pipeline `.github/workflows/quality.yml` em `main` executa TypeScript, testes automatizados, build Vite, detector de segredos e validação Playwright+axe-core nas larguras de 1440px e 390px. Consulte as execuções do GitHub Actions para o SHA final antes de declarar entrega aprovada.

## Limitações e aceite
A referência cobre 25 estados de alguns fluxos, não todas as áreas administrativas. As telas sem print específico reutilizam seus padrões visuais, e não podem ser apresentadas como cópias pixel-perfect verificadas. A paleta principal foi extraída; tipografia exata não está confirmada. O deploy efetivo no Cloudflare só pode ser confirmado no painel do provedor ou site publicado. Landing page reconstruída por último em src/routes/index.tsx e src/styles/remote-landing.css; hero roxo e prévia do painel são ilustrações da Vitrina, não capturas de dados reais. Sem confirmação visual comparativa de cada rota nesta revisão.
