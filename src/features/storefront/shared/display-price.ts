import type { Product, Variant } from "../../../lib/catalog";
import type { StorefrontSettings } from "../config/defaults";
export const originalProductPrice=(product:Product)=>product.sale_price_cents??product.price_cents;
export const variantUnitPrice=(product:Product,variant?:Variant)=>variant?.price_cents??originalProductPrice(product);
export const pixAmount=(amount:number,percent:number)=>Math.round(amount*(100-percent)/100);
export function discountFacts(regularPrice:number|null|undefined,amount:number|null|undefined,enabled:boolean,rounding:"floor"|"round"="floor"){
 const promotion=enabled&&regularPrice!=null&&amount!=null&&regularPrice>amount;
 const savings=promotion?regularPrice-amount:0;
 return {promotion,savings,percent:promotion&&regularPrice?Math[rounding](100*savings/regularPrice):0};
}
export function getDisplayPrice(product:Product){
 const amounts=product.variants.filter(v=>v.stock>0).map(v=>variantUnitPrice(product,v)).filter((p):p is number=>p!=null);
 return amounts.length?Math.min(...amounts):originalProductPrice(product);
}
export function displayPriceFacts(product:Product,settings?:StorefrontSettings,exact?:number|null){
 const amount=exact??getDisplayPrice(product);
 if(!settings||amount==null)return null;
 const pix=settings.pixPercent??0,installments=settings.installments??1;
 return {amount,pix,installments,shown:pix>0?pixAmount(amount,pix):amount,installmentAmount:Math.ceil(amount/installments),promotion:discountFacts(product.price_cents,amount,settings.showPromotion!==false).promotion};
}
/** V2's editorial labels display the same amounts without promising an online Pix discount. */
export function detailPriceFacts(product:Product,variant:Variant|undefined,settings:StorefrontSettings|undefined,online:boolean){
 const raw=variantUnitPrice(product,variant);
 const price=typeof raw==="number"&&raw>=0?raw:undefined;
 const regularPrice=product.price_cents;
 const {promotion:onSale,percent:discount,savings}=discountFacts(regularPrice,price,settings?.showPromotion!==false);
 const pixPercent=online?0:settings?.pixPercent??0;
 return {price,regularPrice,onSale,discount,savings,pixPercent,pixPrice:price===undefined?undefined:pixAmount(price,pixPercent)};
}
