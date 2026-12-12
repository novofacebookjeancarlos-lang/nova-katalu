export const socialNames = ["instagram","facebook","youtube","tiktok"] as const;
export const paymentNames = ["pix","visa","mastercard","amex","diners","elo","hipercard","hiper","discover","bradesco","santander"] as const;
export type SocialName = typeof socialNames[number];
export type PaymentName = typeof paymentNames[number];
export const cardPaymentNames = paymentNames.filter(name=>name!=="pix");
export const socialLabels: Record<SocialName,string> = {instagram:"Instagram",facebook:"Facebook",youtube:"YouTube",tiktok:"TikTok"};
export const paymentLabels: Record<PaymentName,string> = {pix:"Pix",visa:"Visa",mastercard:"Mastercard",amex:"American Express",diners:"Diners Club",elo:"Elo",hipercard:"Hipercard",hiper:"Hiper",discover:"Discover",bradesco:"Bradesco",santander:"Santander"};
export const footerTextFields = ["about","privacy","returns","shipping","measures","faq","email","phone","address","hours","document","whatsappMessage"] as const;
export type FooterTextField = typeof footerTextFields[number];
export type FooterSettings = Partial<Record<FooterTextField,string>> & {
  style?: "auto"|"light"|"dark";
  social?: Partial<Record<SocialName,string>>;
  payments?: PaymentName[];
  cashPayment?: boolean;
  delivery?: boolean;
  chargeDelivery?: boolean;
  deliveryFeeCents?: number;
  pickup?: boolean;
  pickupAddress?: string;
  floatingWhatsapp?: boolean;
  showSecurity?: boolean;
};
export const brandAsset = (name: SocialName|PaymentName|"whatsapp"|"google") =>
  "/storefront-brands/"+name+(["visa","mastercard","amex","diners","elo","bradesco","santander","pix"].includes(name)?".webp":".svg");
export function validTikTok(value?:string){
  if(!value?.trim())return true;
  try{
    const url=new URL(value);
    return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&
      (url.hostname==="tiktok.com"||url.hostname.endsWith(".tiktok.com"));
  }catch{return false;}
}
export function safePublicLink(value?:string){
  if(!value)return undefined;
  try{const url=new URL(value);return url.protocol==="https:"||url.protocol==="http:"?url.href:undefined;}catch{return undefined;}
}
