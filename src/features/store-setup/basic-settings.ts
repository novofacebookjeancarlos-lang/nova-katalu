import type { SalesMode, Theme } from "../../lib/catalog.ts";
import { paymentNames } from "../storefront/config/footer.ts";

export type SetupStep = "identity"|"payment"|"delivery"|"review";
export const setupSteps:readonly {id:SetupStep;label:string}[]=[
  {id:"identity",label:"Dados da empresa"},
  {id:"payment",label:"Pagamento"},
  {id:"delivery",label:"Entrega e retirada"},
  {id:"review",label:"Revisão"},
];

export function normalizedWhatsapp(value:string){
  const digits=value.replace(/\D/g,"");
  return !value.trim().startsWith("+") && (digits.length===10||digits.length===11) ? "55"+digits : digits;
}
export function validateSetupStep(theme:Theme,mode:SalesMode,step:SetupStep):string|undefined{
  const footer=theme.settings?.footer??{};
  if(step==="identity"){
    if(theme.name.trim().length<2 || theme.name.trim().length>120)return "Informe o nome da sua loja (de 2 a 120 caracteres).";
    const phone=normalizedWhatsapp(theme.whatsapp??"");
    if((mode==="catalog"||phone.length>0)&&(!/^\d{10,15}$/.test(phone)||phone.startsWith("0")))return "Informe um WhatsApp válido com DDD e, se necessário, DDI.";
  }
  if(step==="payment"&&mode==="catalog"&&!(footer.payments??paymentNames).length&&!footer.cashPayment)return "Selecione pelo menos uma forma de pagamento para os pedidos.";
  if(step==="delivery"&&mode==="catalog"){
    if(footer.delivery===false&&footer.pickup===false)return "Habilite entrega ou retirada para receber pedidos.";
    if(footer.delivery!==false&&footer.chargeDelivery&&(!Number.isSafeInteger(footer.deliveryFeeCents)||Number(footer.deliveryFeeCents)<0||Number(footer.deliveryFeeCents)>99999999))return "Informe uma taxa de entrega válida ou desative a taxa fixa.";
  }
  if(step==="delivery"&&mode==="storefront"){
    const cep=theme.settings?.originPostalCode??"";
    if(cep&&!/^\d{8}$/.test(cep))return "Informe um CEP de origem com oito números.";
  }
}
export function normalizeBasicTheme(theme:Theme):Theme{
  return {...theme,name:theme.name.trim(),segment:theme.segment?.trim(),whatsapp:normalizedWhatsapp(theme.whatsapp??"")};
}
