import {motion,useReducedMotion} from "motion/react";
import {Truck,Store,LoaderCircle,ShieldCheck,QrCode,CreditCard,ExternalLink} from "lucide-react";
import {RippleButton} from "./button";
import {money} from "../../../../lib/brand";
import {CardPaymentBrick} from "./card-brick";
import {useCheckoutState,type CheckoutProps} from "../../../storefront-checkout/checkout-state";
import {ActionFeedback} from "./feedback";
export function StorefrontCheckoutForm(props:CheckoutProps){
 const {subtotal,pixEnabled,cardPublicKey,manualDelivery}=props;
 const reduce=useReducedMotion();
 const {totalCents,cardAmountCents,changePhone,changeDocument,changeDocumentType,changeState,cepError,operation,name,setName,method,setMethod,document,documentType,usePix,useCard,maxInstallments,validDocument,email,changeEmail,coupon,changeCoupon,cep,changeCep,phone,street,setStreet,number,setNumber,district,setDistrict,city,setCity,state,complement,setComplement,quotes,shippingNotice,selected,setSelected,busy,message,error,chosen,readyToPay,quote,pay}=useCheckoutState(props);
  return <><form className="pm-bag-order pm-online-checkout" data-bag-parts="pm-bag-order pm-online-checkout" onSubmit={event=>void quote(event)} aria-busy={busy}>
    <h3 className="pm-catalog-bag-heading" data-bag-parts="pm-catalog-bag-heading">1. Seus dados</h3>
    <p>Informe seus dados e escolha como receber o pedido. O pagamento é processado com segurança pelo Mercado Pago.</p>
    <label>Seu nome
      <input name="buyerName" required minLength={2} maxLength={120}
        value={name} onChange={event=>setName(event.target.value)}
        autoComplete="name" disabled={busy} placeholder="Nome e sobrenome"/>
    </label>
    <label>E-mail para acompanhar seu pedido
      <input type="email" name="buyerEmail" required maxLength={254}
        value={email} onChange={event=>changeEmail(event.target.value)}
        autoComplete="email" disabled={busy} placeholder="voce@exemplo.com"/>
    </label>
    <label>Telefone do comprador (com DDD)
      <input name="buyerPhone" type="tel" required minLength={10} maxLength={13}
        value={phone} onChange={event=>changePhone(event.target.value)}
        autoComplete="tel-national" inputMode="tel" disabled={busy} placeholder="11999999999"/>
    </label>
    <h3 className="pm-catalog-bag-heading" data-bag-parts="pm-catalog-bag-heading">2. Recebimento</h3>
    {!manualDelivery && chosen?.kind!=="manual_delivery" && <label>CEP de entrega
      <input name="destinationCep" type="text" inputMode="numeric" maxLength={9} aria-invalid={Boolean(cepError)} aria-describedby={cepError?"checkout-cep-error":undefined}
        value={cep} onChange={event=>changeCep(event.target.value)}
        autoComplete="postal-code" disabled={busy} placeholder="Somente números"/>
      {cepError&&<small id="checkout-cep-error" className="pm-kt-field-error" data-bag-parts="pm-kt-field-error">{cepError}</small>}
    </label>}
    <label>Cupom de desconto (opcional)<input maxLength={32} value={coupon} disabled={busy} onChange={e=>changeCoupon(e.target.value)} placeholder="Código do cupom"/></label>
    <div className="pm-bag-total-row" data-bag-parts="pm-bag-total-row"><span>Produtos</span><strong>{money(subtotal)}</strong></div>
    <RippleButton className="pm-bag-checkout" data-bag-parts="pm-bag-checkout" type="submit" disabled={busy}>
      {operation==="quote"?<><LoaderCircle className="pm-checkout-spin" data-bag-parts="pm-checkout-spin" size={17}/> Conferindo…</>:!manualDelivery&&cep?"Calcular frete":"Ver opções de recebimento"}
    </RippleButton>
    {quotes.length>0 && <motion.fieldset className="pm-checkout-services" data-bag-parts="pm-checkout-services" initial={reduce?false:{y:8}} animate={{y:0}}>
      <legend>Escolha a entrega</legend>
      {quotes.every(rate=>rate.kind==="pickup")&&shippingNotice&&<p className="pm-checkout-shipping-notice" data-bag-parts="pm-checkout-shipping-notice" role="status">{shippingNotice} A retirada na loja continua disponível.</p>}
      {quotes.map(item=><label key={item.id} className="pm-checkout-service" data-bag-parts="pm-checkout-service" data-kind="shipping">
        <input type="radio" name="shipping" value={item.id} checked={selected===item.id}
          onChange={()=>setSelected(item.id)} disabled={busy}/>
        <span className="pm-checkout-service-icon" data-bag-parts="pm-checkout-service-icon">{item.kind==="pickup"?<Store size={20}/>:<Truck size={20}/>}</span><span className="pm-checkout-service-name" data-bag-parts="pm-checkout-service-name">{item.service}</span><strong>{item.kind==="manual_delivery"?"A combinar":item.priceCents===0?"Grátis":money(item.priceCents)}</strong>
      </label>)}
    </motion.fieldset>}
    {chosen && chosen.kind!=="pickup" && <motion.fieldset className="pm-checkout-services pm-checkout-address" data-bag-parts="pm-checkout-services pm-checkout-address" initial={reduce?false:{y:8}} animate={{y:0}}>
      <legend>Endereço completo para entrega</legend>
      {chosen.kind==="manual_delivery" && <>
        <p>O pagamento de agora cobre apenas os produtos. Combine o valor e o prazo da entrega com a loja.</p>
        <label>CEP de entrega<input required inputMode="numeric" autoComplete="postal-code" minLength={8} maxLength={8} value={cep} onChange={event=>changeCep(event.target.value)} disabled={busy}/></label>
      </>}
      <label>Rua ou avenida
        <input required minLength={3} maxLength={160} autoComplete="address-line1"
          value={street} onChange={event=>setStreet(event.target.value)} disabled={busy}/>
      </label>
      <label>Número
        <input required minLength={1} maxLength={20}
          value={number} onChange={event=>setNumber(event.target.value)} disabled={busy}/>
      </label>
      <label>Complemento (opcional)
        <input maxLength={120} autoComplete="address-line2"
          value={complement} onChange={event=>setComplement(event.target.value)} disabled={busy}/>
      </label>
      <label>Bairro
        <input required minLength={2} maxLength={100}
          value={district} onChange={event=>setDistrict(event.target.value)} disabled={busy}/>
      </label>
      <label>Cidade
        <input required minLength={2} maxLength={100} autoComplete="address-level2"
          value={city} onChange={event=>setCity(event.target.value)} disabled={busy}/>
      </label>
      <label>UF
        <input required minLength={2} maxLength={2} autoComplete="address-level1"
          value={state} onChange={event=>changeState(event.target.value)}
          disabled={busy} placeholder="SP"/>
      </label>
    </motion.fieldset>}
    {chosen && Boolean(chosen.discountCents) && <div className="pm-bag-total-row" data-bag-parts="pm-bag-total-row"><span>Desconto</span><strong>−{money(chosen.discountCents??0)}</strong></div>}
    {chosen && <div className="pm-bag-total-row" data-bag-parts="pm-bag-total-row">
      <span>{chosen.kind==="manual_delivery"?"Total a pagar agora":"Total com "+(chosen.kind==="pickup"?"retirada":"frete")}</span>
      <strong>{money(totalCents!)}</strong>
    </div>}
    {chosen && (pixEnabled||cardPublicKey) && <fieldset className="pm-checkout-services" data-bag-parts="pm-checkout-services"><legend>3. Forma de pagamento</legend>
      {pixEnabled&&<label className="pm-checkout-service" data-bag-parts="pm-checkout-service" data-kind="payment"><input type="radio" name="paymentMethod" checked={method==="pix"} onChange={()=>setMethod("pix")} disabled={busy}/><span className="pm-checkout-service-icon" data-bag-parts="pm-checkout-service-icon"><QrCode size={20} aria-hidden="true"/></span><span className="pm-checkout-payment-copy" data-bag-parts="pm-checkout-payment-copy"><strong>Pix</strong><small>Na própria loja</small></span></label>}
      {cardPublicKey&&<label className="pm-checkout-service" data-bag-parts="pm-checkout-service" data-kind="payment"><input type="radio" name="paymentMethod" checked={method==="card"} onChange={()=>setMethod("card")} disabled={busy}/><span className="pm-checkout-service-icon" data-bag-parts="pm-checkout-service-icon"><CreditCard size={20} aria-hidden="true"/></span><span className="pm-checkout-payment-copy" data-bag-parts="pm-checkout-payment-copy"><strong>Cartão de crédito ou débito</strong><small>Na própria loja</small></span></label>}
      <label className="pm-checkout-service" data-bag-parts="pm-checkout-service" data-kind="payment"><input type="radio" name="paymentMethod" checked={method==="pro"} onChange={()=>setMethod("pro")} disabled={busy}/><span className="pm-checkout-service-icon" data-bag-parts="pm-checkout-service-icon"><ExternalLink size={20} aria-hidden="true"/></span><span className="pm-checkout-payment-copy" data-bag-parts="pm-checkout-payment-copy"><strong>Outras formas de pagamento</strong><small>Mercado Pago</small></span></label>
      {usePix&&<><label>Documento<select value={documentType} disabled={busy} onChange={e=>changeDocumentType(e.target.value)}><option>CPF</option><option>CNPJ</option></select></label>
      <label>Número do {documentType}<input inputMode="numeric" autoComplete="off" value={document} disabled={busy} onChange={e=>changeDocument(e.target.value)} placeholder="Somente números"/></label></>}
    </fieldset>}
    {chosen && !useCard && <RippleButton type="button" className="pm-bag-checkout" data-bag-parts="pm-bag-checkout"
      disabled={busy || !readyToPay || (usePix&&!validDocument)} onClick={()=>void pay()}>
      {operation==="pay"?<><LoaderCircle className="pm-checkout-spin" data-bag-parts="pm-checkout-spin" size={17}/> Preparando pagamento…</> : <>{usePix?"Gerar Pix":"Continuar para pagamento seguro"} <ShieldCheck size={17}/></>}
    </RippleButton>}
    <ActionFeedback className="pm-checkout-feedback" data-bag-parts="pm-checkout-feedback" kind={error?"error":"info"} message={message}/>
    <p className="pm-checkout-security" data-bag-parts="pm-checkout-security"><ShieldCheck size={16}/> Pagamento processado no Mercado Pago.</p>
  </form>{useCard&&cardPublicKey&&chosen&&readyToPay&&cardAmountCents!==undefined&&<CardPaymentBrick publicKey={cardPublicKey} amountCents={cardAmountCents} maxInstallments={maxInstallments} email={email.trim()} onPay={pay}/>}</>;
}
