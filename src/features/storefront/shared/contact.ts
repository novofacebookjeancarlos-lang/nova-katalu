import {variantUnitPrice} from "./display-price.ts";
import { paymentLabelsCatalog,addressText,type CatalogCheckout } from "./catalog-checkout-contract";
import { money } from "../../../lib/brand";
import type { Product, Variant } from "../../../lib/catalog";
import { publicStoreDomain, validStoreSlug } from "../../../lib/host-routing";
export function whatsappContact(phone:string|undefined,message?:string){
 const digits=phone?.replace(/\D/g,"");
 if(!digits||!/^\d{10,15}$/.test(digits))return undefined;
 const number=digits.length===10||digits.length===11?"55"+digits:digits;
 return "https://wa.me/"+number+(message?"?text="+encodeURIComponent(message):"");
}
export function productUrl(slug:string,id:string){
 const base=import.meta.env.VITE_USELINK_BASE_DOMAIN?.trim()||publicStoreDomain;
 return validStoreSlug(slug)?"https://"+slug+"."+base+"/produto/"+encodeURIComponent(id):"https://"+base+"/loja/"+encodeURIComponent(slug)+"/produto/"+encodeURIComponent(id);
}
export function productInquiry(phone:string|undefined,slug:string,product:Product,variant?:Variant,showPrice=false,quantity=1){
 const price=variantUnitPrice(product,variant);
 const lines=["Olá! Gostaria de saber mais sobre este produto.","","*PRODUTO*",product.name];
 if(variant&&variant.label!=="Padrão")lines.push("Opção: "+variant.label);
 if(variant)lines.push("Quantidade: "+quantity);
 if(showPrice&&price!=null&&(variant||product.variants.length<=1))lines.push("Valor unitário: "+money(price));
 lines.push("","*Ver produto:*",productUrl(slug,product.id),"","Podemos combinar a disponibilidade e a compra?");
 return whatsappContact(phone,lines.join("\n"));
}
export type CatalogReceipt={code:string;buyer:string;phone:string|null;total_cents?:number;checkout?:CatalogCheckout|null;items:{variant:string;name:string;label:string;quantity:number;price_cents?:number}[]};
export function orderMessage(receipt:CatalogReceipt,store:string,showPrice:boolean){
 const lines=["Olá! Acabei de registrar um pedido na *"+store+"*.","","*PEDIDO #"+receipt.code+"*","","*DADOS DO CLIENTE*","Nome: "+receipt.buyer];
 if(receipt.phone)lines.push("WhatsApp: +"+receipt.phone);
 lines.push("","*ITENS DO PEDIDO*");
 receipt.items.forEach((item,index)=>{
  if(index)lines.push("");
  lines.push((index+1)+". *"+item.name+"*");
  if(item.label&&item.label!=="Padrão")lines.push("   Opção: "+item.label);
  lines.push("   Quantidade: "+item.quantity);
  if(showPrice&&item.price_cents!=null)lines.push("   Subtotal: "+money(item.price_cents*item.quantity));
 });
 const c=receipt.checkout;
 const total=receipt.total_cents;
 if(showPrice&&total!=null&&c?.fulfillment==="delivery"&&c.delivery_fee_cents!==undefined)lines.push("","Subtotal dos produtos: "+money(total-c.delivery_fee_cents),"Taxa de entrega: "+(c.delivery_fee_cents?money(c.delivery_fee_cents):"Grátis"));
 if(!showPrice&&c?.fulfillment==="delivery"&&c.delivery_fee_cents!==undefined)lines.push("","Taxa de entrega: "+(c.delivery_fee_cents?money(c.delivery_fee_cents):"Grátis"));
 if(showPrice&&total!=null)lines.push("","*TOTAL: "+money(total)+"*");
 if(c){lines.push("","*PAGAMENTO*",paymentLabelsCatalog[c.payment]);
 if(c.payment==="cash"){lines.push(c.needs_change?"Precisa de troco":"Sem troco");if(c.needs_change&&c.tender_cents!=null)lines.push("Troco para: "+money(c.tender_cents));if(showPrice&&c.change_cents!=null)lines.push("Troco estimado: "+money(c.change_cents));}
 lines.push("","*RECEBIMENTO*",c.fulfillment==="delivery"?"Entrega":"Retirada na loja");if(c.address)lines.push(addressText(c.address));if(c.pickup_address)lines.push(c.pickup_address);if(c.fulfillment==="delivery")lines.push(c.delivery_fee_cents===undefined?"Frete e prazo a combinar.":"Prazo de entrega a confirmar.");}
 lines.push("","Aguardo a confirmação da loja. Obrigado!");
 return lines.join("\n");
}
