export const upgradeMessages:Readonly<Record<string,string>>={
 PLAN_PRODUCTS_LIMIT:"O plano escolhido permite menos produtos do que você já cadastrou. Escolha um limite maior.",
 PLAN_PHOTOS_LIMIT:"Um ou mais produtos têm mais fotos (incluindo variações) do que o limite escolhido. Escolha um limite compatível ou fale com o suporte.",
 PLAN_USAGE_CHANGED:"O uso da loja mudou. Confira os limites e tente novamente.",
 PLAN_USAGE_UNAVAILABLE:"Não foi possível conferir o uso da loja. Tente novamente.",
 "Regularize a mensalidade antes do upgrade.":"Existe uma mensalidade em aberto. Regularize antes de solicitar o upgrade.",
 "Preço atualizado.":"O preço mudou. Atualize a página e confira novamente.",
 "Assinatura indisponível.":"A assinatura não está disponível para upgrade. Fale com o suporte.",
};
export const upgradeFallback="Não foi possível confirmar o upgrade. Consulte sua assinatura e tente novamente.";
export function upgradeErrorMessage(error:unknown){
 return error instanceof Error&&Object.hasOwn(upgradeMessages,error.message)?upgradeMessages[error.message]:upgradeFallback;
}
