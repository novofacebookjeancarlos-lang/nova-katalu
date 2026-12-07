# Autoridade única de CSS e layout da nova Katáluu

## Decisão permanente

A arquitetura não é "um único arquivo CSS gigante". É **uma única autoridade de estilo e carregamento global**, com módulos locais por feature:

1. Entrada global: `src/styles.css` é o único stylesheet ligado por `src/routes/__root.tsx`. Reúne Tailwind base, fontes, `src/ui/vitrina/tokens.css`, select, tabelas, primitives e marca, sem múltiplos links.
2. Tokens: `src/ui/vitrina/tokens.css` controla cores, superfícies, tipografia, raio, sombra, movimento, e a escala de espaçamento de 4 até 64px. `var(--vt-space-4)` = 16px.
3. Componentes centrais: `src/ui/vitrina/primitives.tsx` e `primitives.css`; `Panel` fornece `vt-panel` com `display:grid`, `gap` 16px e header sem margem duplicada. Ações usam `ActionButton` e feedback usa `InlineStatus`, com ícone integrado.
4. CSS por feature: mantém escopo local; **não define novo tema global**. A vitrine de cada cliente permanece isolada com tokens `--shop-*` e layouts Moda/Clássico próprios.
5. Exibição financeira: converter códigos de apresentação internos para rótulos legíveis, sem alterar IDs, valores, autorizacões, pagamentos ou contratos.

## Prevenção de regressões

- `node --test tests/design-system-authority.test.mjs`
- `npm run check`, `npm run build`, `npm test`
- `node tests/ui-visual-authority.cjs`: Chromium em 390/768/1440/1920, validando espaço entre cabeçalho/corpo, ação/título, título/fatura e checkout/Pix; overflow e ícone único.
- `node tests/ui-merchant-final-visual.cjs`: oito áreas do lojista, dois modos e quatro tamanhos; adicionada a assinatura paga preenchida, com histórico de faturas.
- `node tests/ui-control.cjs` e `node tests/ui-storefront-transparent.cjs`: testes de Control e vitrine/checkout.
- Workflow `.github/workflows/visual-authority-gate.yml` executa essas verificações em PRs de UI e publica screenshots. Exigir revisão humana de alinhamento, densidade e legibilidade antes de declarar todas as rotas visualmente aprovadas.

## Proteções

Não apagar arbitrariamente arquivos específicos de funcionalidades, dados de lojistas, imagens, componentes aprovados ou a plataforma antiga `katalu.com.br`. CSS duplicado deve ser removido **após** verificar os consumidores e conservar paridade, não por mera contagem de arquivos. Não liberar valores, permissões ou pagamentos dentro da missão visual.

A captura sintética valida invariantes geométricos, não substitui a inspeção da interface real. Registrar a cobertura ainda não verificada explicitamente.
