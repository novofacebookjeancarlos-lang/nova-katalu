# Matriz de migração do MVP

Referência examinada em cópia do ZIP Katálu e no índice da auditoria anterior. A coluna de execução se refere ao ambiente local da auditoria original.

| Módulo | Katálu e dados | Permissões, erros e aceite da nova marca | Evidência original |
|---|---|---|---|
| Catálogo e produto | src/lib/public-catalog.functions.ts, src/components/public/store-catalog.tsx, produtos e variantes | Anônimo lê configuração publicada e produtos de loja ativa. Loja suspensa oculta vitrine. Busca e produto inexistente têm estados próprios. | Cache de suspensão falhou com fixture; integração de layout passou |
| Painel de produtos | src/routes/_authenticated/_app.products*, src/lib/products | Lojista da própria loja. Validar preço, estoque, fotos, categoria e variantes. | Código |
| Tema e domínio | src/lib/domains.functions.ts, src/lib/storefront | Dono edita rascunho. Publicação explícita. Domínio deve ter posse verificada antes de rotear. | Código; roteamento público local passou |
| Pedido | src/lib/commerce e src/lib/public-order.functions.ts | Validar estoque e preço no banco. Pedido WhatsApp é intenção; compra online é pendente até confirmação do provedor. | Integração SQL de comércio passou |
| Checkout SaaS | src/lib/commerce/embedded-checkout.server.ts, src/lib/billing-acquisition | Usuário autenticado. Mensalidade confirmada libera acesso. Tentativa repetida, confirmação atrasada, estorno e conciliação. | SQL isolado passou; releitura de valor falhou |
| Admin | src/routes/_authenticated/control.financial.tsx | Papel de plataforma explícito. Listar lojas, assinaturas e cobranças. | Código |
| Onboarding | rotas onboarding e src/lib/onboarding | Confirmar mensalidade, seguir etapas, salvar progresso e publicar após primeiro produto. | Código |
