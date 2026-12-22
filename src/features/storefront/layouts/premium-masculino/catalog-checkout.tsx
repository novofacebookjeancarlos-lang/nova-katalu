import {motion,useReducedMotion} from "motion/react";
import {Banknote,CreditCard,MapPin,Store,Truck} from "lucide-react";
import {money} from "../../../../lib/brand";
import {brandAsset,type FooterSettings} from "../../config/footer";
import {paymentLabelsCatalog} from "../../shared/catalog-checkout-contract";
import {useCatalogCheckoutState} from "../../shared/catalog-checkout-state";
export function CatalogCheckoutFields({settings,subtotal,showPrice,busy}:{settings?:FooterSettings;subtotal:number;showPrice:boolean;busy:boolean}){
 const reduce=useReducedMotion();
 const {methods,options,payment,choosePayment,fulfillment,setFulfillment,needs,setNeeds,tender,setTender,deliveryFee,total,tenderMinimum,changeCents}=useCatalogCheckoutState(settings,subtotal,showPrice);
 return <fieldset className="pm-catalog-bag-fields" data-bag-parts="pm-catalog-bag-fields" disabled={busy}>
 <legend>2. Pagamento e recebimento</legend>
 <h3>Como deseja pagar?</h3>
 <div className="pm-catalog-bag-options" data-bag-parts="pm-catalog-bag-options">{methods.map(m=><label className="pm-catalog-bag-choice" data-bag-parts="pm-catalog-bag-choice" key={m}><input type="radio" name="payment" value={m} required checked={payment===m} onChange={()=>choosePayment(m)}/>{m==="pix"?<img src={brandAsset("pix")} alt="" />:m==="card"?<CreditCard size={21}/>:<Banknote size={21}/>}<span>{paymentLabelsCatalog[m]}</span></label>)}</div>
 {!methods.length&&<p role="alert">A loja ainda não configurou os pagamentos.</p>}
 {payment==="cash"&&<motion.div initial={reduce?false:{y:8}} animate={{y:0}} className="pm-catalog-bag-extra" data-bag-parts="pm-catalog-bag-extra"><label className="pm-catalog-bag-choice" data-bag-parts="pm-catalog-bag-choice"><input type="checkbox" name="needs_change" checked={needs} onChange={e=>setNeeds(e.target.checked)}/> Precisa de troco?</label>{needs&&<><label>Troco para quanto? (R$)<input name="tender" type="number" inputMode="decimal" step="0.01" min={tenderMinimum} max="99999999" required value={tender} onChange={e=>setTender(e.target.value)} placeholder="100,00"/></label>{changeCents!==undefined&&<p className="pm-catalog-change" data-bag-parts="pm-catalog-change">Troco estimado: <strong>{money(changeCents)}</strong></p>}<small>Troco calculado sobre o total do pedido, incluindo a taxa de entrega quando aplicável.</small></>}</motion.div>}
 <h3>Como deseja receber?</h3>
 <div className="pm-catalog-bag-options" data-bag-parts="pm-catalog-bag-options">{options.map(m=><label className="pm-catalog-bag-choice" data-bag-parts="pm-catalog-bag-choice" key={m}><input type="radio" name="fulfillment" value={m} required checked={fulfillment===m} onChange={()=>setFulfillment(m)}/>{m==="delivery"?<Truck size={21}/>:<Store size={21}/>}<span>{m==="delivery"?"Entrega":"Retirada na loja"}</span></label>)}</div>
 {!options.length&&<p role="alert">A loja ainda não configurou entrega ou retirada.</p>}
 {fulfillment==="pickup"&&(settings?.pickupAddress||settings?.address)&&<p className="pm-catalog-pickup" data-bag-parts="pm-catalog-pickup"><MapPin size={17}/>{settings.pickupAddress||settings.address}</p>}
 {fulfillment==="delivery"&&<motion.div initial={reduce?false:{y:8}} animate={{y:0}} className="pm-catalog-bag-address" data-bag-parts="pm-catalog-bag-address"><h3>Endereço de entrega</h3><label>Rua / Avenida<input name="street" required maxLength={160} autoComplete="address-line1"/></label><div><label>Número<input name="number" required maxLength={25}/></label><label>CEP (opcional)<input name="zip" inputMode="numeric" autoComplete="postal-code" maxLength={9} pattern="[0-9]{5}-?[0-9]{3}"/></label></div><label>Bairro<input name="district" required maxLength={100}/></label><div><label>Cidade<input name="city" required maxLength={100} autoComplete="address-level2"/></label><label>UF<select name="state" required defaultValue="" autoComplete="address-level1"><option value="">Selecione</option>{["AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO"].map(s=><option key={s}>{s}</option>)}</select></label></div><label>Complemento (opcional)<input name="complement" maxLength={160} autoComplete="address-line2"/></label><small>O prazo será confirmado pela loja.</small></motion.div>}
 {fulfillment&&<div className="pm-catalog-order-summary" data-bag-parts="pm-catalog-order-summary" aria-live="polite">
  {showPrice&&<div><span>Subtotal dos produtos</span><strong>{money(subtotal)}</strong></div>}
  {fulfillment==="delivery"&&<div><span>Taxa de entrega</span><strong>{deliveryFee>0?money(deliveryFee):"Grátis"}</strong></div>}
  {showPrice&&<div className="pm-catalog-order-grand-total" data-bag-parts="pm-catalog-order-grand-total"><span>Total do pedido</span><strong>{money(total)}</strong></div>}
 </div>}
 </fieldset>;
}
