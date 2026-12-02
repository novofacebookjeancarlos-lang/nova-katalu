import { motion,useReducedMotion } from "motion/react";
import { useState } from "react";
import { Banknote, CreditCard, MapPin, Store, Truck } from "lucide-react";
import { money } from "../../../lib/brand";
import { brandAsset, type FooterSettings } from "../config/footer";
export type CatalogCheckout={payment:"pix"|"card"|"cash";fulfillment:"delivery"|"pickup";delivery_fee_cents?:number;needs_change?:boolean;tender_cents?:number;change_cents?:number;pickup_address?:string;address?:{street:string;number:string;district:string;city:string;state:string;zip?:string;complement?:string}};
export const paymentLabelsCatalog={pix:"Pix",card:"Cartão",cash:"Dinheiro"} as const;
export function addressText(a:CatalogCheckout["address"]){return a?[a.street+", "+a.number,a.complement,a.district,a.city+" - "+a.state,a.zip?"CEP "+a.zip:""].filter(Boolean).join(" · "):"";}
export function CatalogCheckoutFields({settings,subtotal,showPrice,busy}:{settings?:FooterSettings;subtotal:number;showPrice:boolean;busy:boolean}){
 const reduce=useReducedMotion();
 const methods=(["pix","card","cash"] as const).filter(m=>m==="pix"?settings?.payments===undefined||settings.payments.includes("pix"):m==="card"?settings?.payments===undefined||settings.payments.some(x=>x!=="pix"):settings?.cashPayment===true);
 const options=(["delivery","pickup"] as const).filter(m=>settings?.[m]!==false);
 const [payment,setPayment]=useState<CatalogCheckout["payment"]>();
 const [fulfillment,setFulfillment]=useState<CatalogCheckout["fulfillment"]>();
 const [needs,setNeeds]=useState(false);
 const [tender,setTender]=useState("");
 const deliveryFee=fulfillment==="delivery"&&settings?.chargeDelivery===true?settings.deliveryFeeCents??0:0;
 const total=subtotal+deliveryFee;
 const cents=Math.round(Number(tender.replace(",","."))*100);
 return <fieldset className="catalog-bag-fields" disabled={busy}>
 <legend>2. Pagamento e recebimento</legend>
 <h3>Como deseja pagar?</h3>
 <div className="catalog-bag-options">{methods.map(m=><label className="catalog-bag-choice" key={m}><input type="radio" name="payment" value={m} required checked={payment===m} onChange={()=>{setPayment(m);setNeeds(false);setTender("");}}/>{m==="pix"?<img src={brandAsset("pix")} alt="" />:m==="card"?<CreditCard size={21}/>:<Banknote size={21}/>}<span>{paymentLabelsCatalog[m]}</span></label>)}</div>
 {!methods.length&&<p role="alert">A loja ainda não configurou os pagamentos.</p>}
 {payment==="cash"&&<motion.div initial={reduce?false:{y:8}} animate={{y:0}} className="catalog-bag-extra"><label className="catalog-bag-choice"><input type="checkbox" name="needs_change" checked={needs} onChange={e=>setNeeds(e.target.checked)}/> Precisa de troco?</label>{needs&&<><label>Troco para quanto? (R$)<input name="tender" type="number" inputMode="decimal" step="0.01" min={showPrice?Math.max(.01,total/100):.01} max="99999999" required value={tender} onChange={e=>setTender(e.target.value)} placeholder="100,00"/></label>{showPrice&&Number.isFinite(cents)&&cents>=total&&tender&&<p className="catalog-change">Troco estimado: <strong>{money(cents-total)}</strong></p>}<small>Troco calculado sobre o total do pedido, incluindo a taxa de entrega quando aplicável.</small></>}</motion.div>}
 <h3>Como deseja receber?</h3>
 <div className="catalog-bag-options">{options.map(m=><label className="catalog-bag-choice" key={m}><input type="radio" name="fulfillment" value={m} required checked={fulfillment===m} onChange={()=>setFulfillment(m)}/>{m==="delivery"?<Truck size={21}/>:<Store size={21}/>}<span>{m==="delivery"?"Entrega":"Retirada na loja"}</span></label>)}</div>
 {!options.length&&<p role="alert">A loja ainda não configurou entrega ou retirada.</p>}
 {fulfillment==="pickup"&&(settings?.pickupAddress||settings?.address)&&<p className="catalog-pickup"><MapPin size={17}/>{settings.pickupAddress||settings.address}</p>}
 {fulfillment==="delivery"&&<motion.div initial={reduce?false:{y:8}} animate={{y:0}} className="catalog-bag-address"><h3>Endereço de entrega</h3><label>Rua / Avenida<input name="street" required maxLength={160} autoComplete="address-line1"/></label><div><label>Número<input name="number" required maxLength={25}/></label><label>CEP (opcional)<input name="zip" inputMode="numeric" autoComplete="postal-code" maxLength={9} pattern="[0-9]{5}-?[0-9]{3}"/></label></div><label>Bairro<input name="district" required maxLength={100}/></label><div><label>Cidade<input name="city" required maxLength={100} autoComplete="address-level2"/></label><label>UF<select name="state" required defaultValue="" autoComplete="address-level1"><option value="">Selecione</option>{["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(s=><option key={s}>{s}</option>)}</select></label></div><label>Complemento (opcional)<input name="complement" maxLength={160} autoComplete="address-line2"/></label><small>O prazo será confirmado pela loja.</small></motion.div>}
 {fulfillment&&<div className="catalog-order-summary" aria-live="polite">
  {showPrice&&<div><span>Subtotal dos produtos</span><strong>{money(subtotal)}</strong></div>}
  {fulfillment==="delivery"&&<div><span>Taxa de entrega</span><strong>{deliveryFee>0?money(deliveryFee):"Grátis"}</strong></div>}
  {showPrice&&<div className="catalog-order-grand-total"><span>Total do pedido</span><strong>{money(total)}</strong></div>}
 </div>}
 </fieldset>;
}
