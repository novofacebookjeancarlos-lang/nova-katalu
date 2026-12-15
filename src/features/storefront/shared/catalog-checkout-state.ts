import {cashChangeFacts} from "../../storefront-checkout/checkout-facts";
import {useState} from "react";
import type {FooterSettings} from "../config/footer";
import type {CatalogCheckout} from "./catalog-checkout-contract";
export function useCatalogCheckoutState(settings:FooterSettings|undefined,subtotal:number,showPrice:boolean){
 const methods=(["pix","card","cash"] as const).filter(m=>m==="pix"?settings?.payments===undefined||settings.payments.includes("pix"):m==="card"?settings?.payments===undefined||settings.payments.some(x=>x!=="pix"):settings?.cashPayment===true);
 const options=(["delivery","pickup"] as const).filter(m=>settings?.[m]!==false);
 const [payment,setPayment]=useState<CatalogCheckout["payment"]>();
 const [fulfillment,setFulfillment]=useState<CatalogCheckout["fulfillment"]>();
 const [needs,setNeeds]=useState(false);
 const [tender,setTender]=useState("");
 const deliveryFee=fulfillment==="delivery"&&settings?.chargeDelivery===true?settings.deliveryFeeCents??0:0;
 const total=subtotal+deliveryFee;
 const {tenderMinimum,changeCents}=cashChangeFacts(tender,total,showPrice);
 const choosePayment=(value:CatalogCheckout["payment"])=>{setPayment(value);setNeeds(false);setTender("");};
 return {methods,options,payment,setPayment,fulfillment,setFulfillment,needs,setNeeds,tender,setTender,deliveryFee,total,tenderMinimum,changeCents,choosePayment};
}
