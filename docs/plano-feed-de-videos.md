# Feed de vídeos compráveis

**Estado: planejado.** O lojista seleciona um produto existente, envia um vídeo vertical e salva. Quando o vídeo fica pronto, a vitrine mostra o clipe com foto, nome, preço e ação de compra do produto na base.

| Ordem | Entrega | Aceite |
|---|---|---|
| 1 | Cadastro por loja com produto, vídeo, legenda, capa, posição e estado. | A chave composta loja/produto impede vínculos entre lojas. A projeção pública mostra somente vídeos prontos e produtos publicados. |
| 2 | Gerenciador no painel para enviar, vincular, ordenar, ocultar e excluir. Avaliar Cloudflare Stream para processamento e entrega. | Progresso, falhas recuperáveis e confirmação. Reenvio de evento de processamento é idempotente. |
| 3 | Carrossel no desktop, feed vertical no celular e card de produto. | O card usa preço e disponibilidade do catálogo. A compra reaproveita variações e a sacola. |
| 4 | Homologar com duas lojas. | Um vídeo toca por vez, com controle de áudio e pausa, legendas, teclado e respeito a movimento reduzido. Ocultação remove o item da projeção. |
