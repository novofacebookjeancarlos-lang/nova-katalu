/** Display the quoted amount; the payment endpoint retains financial authority. */
export function quotedTotal(productTotal:number,quote:{priceCents:number;discountCents?:number}){
 return productTotal+quote.priceCents-(quote.discountCents??0);
}
export function cashChangeFacts(tender:string,total:number,showPrice:boolean){
 const cents=Math.round(Number(tender.replace(",","."))*100);
 return {tenderMinimum:showPrice?Math.max(.01,total/100):.01,
  changeCents:showPrice&&Number.isFinite(cents)&&cents>=total&&tender?cents-total:undefined};
}
export const phoneInput=(value:string)=>value.replace(/\D/g,"").slice(0,13);
export const documentInput=(value:string,type:"CPF"|"CNPJ")=>value.replace(/\D/g,"").slice(0,type==="CPF"?11:14);
export const stateInput=(value:string)=>value.toUpperCase().replace(/[^A-Z]/g,"").slice(0,2);
