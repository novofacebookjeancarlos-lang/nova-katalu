# Compra de múltiplas variações — F6
- Pedido do proprietário: selecionar várias combinações e quantidades de um produto antes de adicionar, sem substituir a compra individual.
- Componente compartilhado nos seis layouts ativos (Geral, Moda, Fitness, Tênis, Beleza, Clássico), nas prévias e no detalhe compartilhado anterior. Respeita modo de compra e exibição de preço. Em WhatsApp sem sacola, prepara consulta com as opções, sem afirmar pedido registrado.
- Adição em lote atômica no carrinho local; valida estoque já na sacola, limite de 50 linhas e 999 unidades por variação. Sem SQL, mudanças de preço ou alterações de checkout. Servidor continua recalculando pedido e estoque; adição não reserva estoque.
- Testes unitários e extensão Playwright incluídos. Homologação visual e teste real pendentes; release conforme gates vigentes.
