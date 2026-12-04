# Feedback de ações — lote inicial
Escopo F8: Control, painel e vitrine. Evidência: merchant-shipping.tsx exibia a mensagem após a listagem (severidade alta de UX); CEP incorreto recebia texto genérico; checkout desabilitava cálculo sem explicar CEP incompleto. 
- Provider global, toast acessível e estilos, sem dependência nova; validação nativa apresenta aviso geral.
- Migrar origem, dimensões, publicação, campanha do Control, edição de loja e checkout público. Não alterar preços, RLS ou fluxos financeiros.
- Revisar individualmente as demais telas: cadastro/login, onboarding, produtos, clientes, categorias, pedidos, estoque, financeiro, integrações, IA, domínio, carrinho WhatsApp e demais operações do Control. Mapear validações específicas e resultados reais; não interpretar textos arbitrários como sucesso.
- Testes necessários: CEP vazio/7/8 dígitos; máscara/colagem; erro de rede; confirmação só após resposta; toast com página rolada e drawer; dimensões inválidas; navegação por teclado; 390/768/1440/1920; npm run check, npm test, npm run check:ui. Não executados nesta edição remota.
- Skills consultadas: vitrina-design-system, frontend-design, ui-ux-pro-max, bencium-controlled-ux-designer, composition-patterns, react-best-practices, web-design-guidelines, writing-plans, systematic-debugging, requesting-code-review, verification-before-completion, katalu-validacao e katalu-melhor-envio. Referência visual e revisão independente não verificadas nesta sessão.

## Segundo lote
Confirmações compartilhadas do editor (configuração, produtos, categorias, estoque e pedidos), erros de categoria/estoque/importação, clientes, domínio, operações de contas, upgrades, cortesia e acesso. Tipos neutros em respostas que podem significar processamento ou pendência, sem afirmar conclusão indevida. Ainda requer revisão individual de campos e cenários, demais módulos e testes.

## Expansão de 04/12 — PR #133
- Base global: validação nativa traduzida junto ao campo; mensagens de obrigatoriedade, formato, intervalo, tamanho, CEP e seleção; remoção do erro quando corrigido; notificações dentro de diálogo nativo e Radix.
- Novos módulos: produtos/variações/mídia, financeiro, fornecedores/compras, marketing/cupons, Melhor Envio, Mercado Pago, Bling, exportação/Google Feed, IA/recarga, autenticação/conta, assinatura/upgrades, Control (acesso, suspensão, cobrança, estorno, suporte, monitoramento) e sacola pública. Respostas pendentes são informativas, não confirmação de pagamento.
- Testes acrescentados: field-feedback.test.mjs, cenários de validação no ui-forms.cjs e suspensão no ui-control.cjs. Verificar CI e validar todas as operações personalizadas que não usam constraint validation nativa, especialmente erros vindos do servidor sem campo associado.
