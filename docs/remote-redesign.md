# Contrato visual — Vitrina / Remote Web Onboarding

## Referência aprovada
Arquivo entregue pelo proprietário: `Remote Web Onboarding.zip`, com 25 imagens PNG de 1920 × 1320 pixels, numeradas 01–25. O conteúdo é referência de **interface**, não de logotipos, textos, marcas, dados de clientes, marcas d’água ou funcionalidades estrangeiras.

- 01: marketing / landing (expressamente deixada para o fim).
- 02–09: cadastro e acesso; painel esquerdo azul, painel principal branco, mensagens de erro e envio.
- 10: introdução do onboarding com trilha de progresso e CTA.
- 11–19: onboarding com campos, opções, menus suspensos, erros e estados.
- 20–21: confirmação de e-mail em modal sobre tela escurecida.
- 22–23: processamento e sucesso da verificação.
- 24–25: dashboard com barra lateral branca, topo discreto, alerta de atenção e cards.

**Cores verificadas por amostragem dos pixels nos arquivos enviados**:
- Barra lateral azul: `#173C98`.
- Fundo/canvas: `#F3F5F9`.
- Azul do CTA: aproximadamente `#2B63F6` (amostra dos botões no PNG 11).
- Superfície: `#FFFFFF`.
Os valores de tipografia não foram extraídos de arquivos-fonte originais. Inter/sans-serif é uma aproximação, não uma fonte comprovadamente idêntica. Não afirmar igualdade pixel a pixel sem comparar capturas reais.

## Regras
1. **Nenhuma alteração na Katálu original**: usar somente o repositório `nova-katalu` e a infraestrutura isolada da Vitrina.
2. **Não mexer na landing page antes da conclusão dos fluxos internos**.
3. Recriar a apresentação de cada tela; preservar contratos Supabase, Asaas, pedidos, produtos, mídia e permissões.
4. Usar design tokens centralizados. Os módulos usam `src/components/remote-ui.css` que importa foundation e screens.
5. Edição da interface pública da loja e personalização configurável são áreas separadas. Não forçar a cor do SaaS dentro de vitrine do lojista.
6. Erros, loading, sem dados, estado ativo, desabilitado e acessibilidade têm prioridade igual ao estado principal.
7. A barra lateral branca aplica-se ao dashboard; a barra lateral azul ao onboarding e à autenticação, conforme prints.
8. Nunca reutilizar o logotipo da Remote ou a marca d’água do Mobbin.

## Matriz de implementação
| Área Vitrina | Referência | Implementação |
|---|---|---|
| Acesso, cadastro, recuperação e redefinição | 02–09, adaptadas | `src/routes/acesso.tsx` |
| Onboarding | 10–19 | `src/components/merchant/onboarding-shell.tsx`, `shop-editor.tsx` |
| Painel do lojista | 24–25 | `src/components/merchant/overview.tsx`, `navigation.tsx` |
| Produtos e editor | Linguagem 24–25, sem captura exata | Estilos compartilhados; funcionalidade anterior preservada |
| Pedidos | Linguagem 24–25, sem captura exata | `src/features/orders/merchant-orders.tsx` |
| Clientes | Linguagem 24–25, sem captura exata | `src/features/customers/customers.tsx` |
| Categorias e estoque | Linguagem 24–25, sem captura exata | `src/components/merchant/categories.tsx`, `inventory.tsx` |
| Faturamento | Linguagem 24–25, sem captura exata | `src/features/billing-reports/sales-report.tsx` |
| Conta e assinatura | Linguagem 24–25, sem captura exata | `src/routes/conta.tsx`, `checkout.tsx` |
| Control administrativo | Linguagem 24–25, sem captura exata | `src/routes/control.tsx` |
| Landing page | 01 | **Adiada expressamente** |

## Aceite e validação
Antes de promover o PR para `main`, exigir `npm run check`, `npm test`, `npm run build` e `npm run check:ui` aprovados; comparar capturas em 1440px e 390px; registrar divergências com os PNGs e proteger a Katálu original. A primeira implementação não equivale a garantia de réplica 100% idêntica.
