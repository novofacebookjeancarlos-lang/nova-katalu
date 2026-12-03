const catalogMessages: Record<string, string> = {
  "Informe nome e WhatsApp válido com DDD": "Confira seu nome e informe um número de WhatsApp com DDD.",
  "Catálogo indisponível": "Esta loja não está recebendo pedidos agora. Tente mais tarde.",
  "Sacola indisponível": "Um item da sacola ficou indisponível ou excedeu o estoque. Atualize a vitrine e confira as quantidades.",
  "Selecione uma forma de pagamento disponível": "Escolha uma das formas de pagamento oferecidas pela loja.",
  "Selecione uma forma de entrega disponível": "Escolha uma opção de entrega ou retirada disponível.",
  "Preencha o endereço de entrega corretamente": "Confira a rua, o número, o bairro, a cidade, o estado e o CEP.",
  "Informe o valor em dinheiro": "Informe com quanto você vai pagar em dinheiro.",
  "Informe um valor válido para troco": "Digite um valor válido para calcular o troco.",
  "O valor em dinheiro não pode ser menor que o pedido": "Informe um valor em dinheiro igual ou maior que o total do pedido.",
};

export function orderErrorMessage(error?: { message?: string } | null) {
  const message = error?.message ?? "";
  return Object.hasOwn(catalogMessages, message) ? catalogMessages[message]
    : "Não conseguimos registrar seu pedido agora. Sua sacola foi mantida. Tente novamente em instantes.";
}

export function onlineCheckoutError(operation: "quote" | "pay", status?: number) {
  if (status === 429) return "Você fez várias tentativas. Aguarde um pouco e tente novamente.";
  if (operation === "quote") {
    if (status === 400) return "Confira o CEP e os itens da sacola.";
    if (status === 422) return "Não há entrega disponível para estes produtos. Confira o CEP ou entre em contato com a loja.";
    if (status === 503) return "A entrega está temporariamente indisponível. Tente novamente ou fale com a loja.";
    if (status === 409) return "A cotação mudou ou venceu. Calcule o frete novamente.";
    return "Não conseguimos calcular o frete agora. Tente novamente ou escolha retirada, se disponível.";
  }
  if (status === 400) return "Confira os dados do comprador e da entrega antes de pagar.";
  if (status === 409) return "Não foi possível confirmar o pedido para pagamento. Confira a sacola e a cotação antes de tentar novamente. Se já iniciou o pagamento, aguarde a confirmação.";
  return "Não conseguimos abrir o pagamento agora. Se já iniciou o pagamento, aguarde a confirmação antes de tentar novamente.";
}
