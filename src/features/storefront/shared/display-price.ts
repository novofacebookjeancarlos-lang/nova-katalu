import type { Product } from "../../../lib/catalog";
import type { StorefrontSettings } from "../config/defaults";
export const originalProductPrice=(product:Product)=>product.sale_price_cents??product.price_cents;
export function getDisplayPrice(product:Product){
 const amounts=product.variants.filter(v=>v.stock>0).map(v=>v.price_cents??originalProductPrice(product)).filter((p):p is number=>p!=null);
 return amounts.length?Math.min(...amounts):originalProductPrice(product);
}
export function displayPriceFacts(product:Product,settings?:StorefrontSettings,exact?:number|null){
 const amount=exact??getDisplayPrice(product);
 if(!settings||amount==null)return null;
 const pix=settings.pixPercent??0,installments=settings.installments??1;
 return {amount,pix,installments,shown:pix>0?Math.round(amount*(100-pix)/100):amount,installmentAmount:Math.ceil(amount/installments),promotion:settings.showPromotion!==false&&product.price_cents!=null&&product.price_cents>amount};
}
