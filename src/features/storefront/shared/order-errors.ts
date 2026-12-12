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

const paymentProviderMessages:Record<string,string>={
 MP_ACCOUNT_REVIEW:"A conta Mercado Pago da loja precisa concluir a verificação cadastral. Fale com a loja antes de tentar pagar.",
 MP_AUTHORIZATION:"A autorização do Mercado Pago da loja precisa ser renovada. Fale com a loja para reconectar a conta.",
 MP_CONFIGURATION:"O pagamento da loja está com a configuração incompleta. Fale com a loja.",
 MP_ORDER_DATA:"Não foi possível validar os valores do pedido. Fale com a loja.",
 MP_REDIRECT:"O Mercado Pago retornou um link de pagamento inválido. Fale com a loja para recuperar seu pedido.",
 MP_RESPONSE:"O Mercado Pago não confirmou o link de pagamento. Não inicie outro pedido; fale com a loja.",
 MP_NETWORK:"A comunicação com o Mercado Pago falhou. Não inicie outro pedido; fale com a loja.",
 MP_REJECTED:"O Mercado Pago recusou a preparação do pagamento. Fale com a loja para verificar a integração.",
 MP_UNAVAILABLE:"O Mercado Pago está temporariamente indisponível. Não inicie outro pedido; fale com a loja.",
 MP_SAVE:"O link de pagamento não pôde ser registrado. Não inicie outro pedido; fale com a loja.",
 MP_PREPARE:"Não foi possível preparar o pagamento. Fale com a loja antes de tentar novamente."
};
export function paymentProviderMessage(code?:string,status?:number):string|undefined {
 if(!code||!Object.hasOwn(paymentProviderMessages,code))return;
 return paymentProviderMessages[code]+" (Código: "+code+(Number.isInteger(status)&&status!>=400&&status!<=599?" / HTTP "+status:"")+")";
}
