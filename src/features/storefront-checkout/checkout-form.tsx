import { ActionFeedback, useActionNotification, postalCodeError } from "../../ui/vitrina/action-feedback";
import { motion,useReducedMotion } from "motion/react";
import { Truck,Store,LoaderCircle,ShieldCheck,QrCode,CreditCard,ExternalLink } from "lucide-react";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { useEffect, useState, useRef, type FormEvent } from "react";
import { money } from "../../lib/brand";
import type { Catalog } from "../../lib/catalog";
import { onlineCheckoutError, paymentProviderMessage } from "../storefront/shared/order-errors";
import {CardPaymentBrick} from "./card-brick";
import type {CardData} from "./card-contract";
import type { PixSession, PixState } from "../commercial-ui/pix-checkout";
import { validMercadoPagoCheckoutUrl } from "./contracts";
import { usePublicStoreOffer } from "../storefront/layouts/vitrine2/offer";

type Quote={id:string;service:string;priceCents:number;kind:"pickup"|"melhorenvio";expiresAt:string;discountCents?:number};
type BasketLine={variant_id:string;quantity:number};
type ApiProblem={message?:string};
type QuotesResponse=ApiProblem & {quotes?:Quote[];productTotalCents?:number;maxInstallments?:number;shippingNotice?:string};
type CheckoutResponse=ApiProblem & PixState & {checkoutUrl?:string;code?:string;providerStatus?:number};

function basketItems(cart:Record<string,number>):BasketLine[]{
  return Object.entries(cart).filter(([,qty])=>qty>0)
    .sort(([a],[b])=>a.localeCompare(b))
    .map(([variant_id,quantity])=>({variant_id,quantity}));
}

export function StorefrontCheckoutForm({catalog,cart,subtotal,pixEnabled=false,cardPublicKey,onPixSession}:{
  catalog:Catalog;cart:Record<string,number>;subtotal:number;pixEnabled?:boolean;cardPublicKey?:string|null;onPixSession?:(session:PixSession|null)=>void;
}){
  const reduce=useReducedMotion();
  const notify=useActionNotification();
  const [cepError,setCepError]=useState("");
  const [operation,setOperation]=useState<"quote"|"pay">();
  const [name,setName]=useState("");
  const [method,setMethod]=useState<"pix"|"pro"|"card">(pixEnabled?"pix":"pro");
  const [document,setDocument]=useState("");
  const [documentType,setDocumentType]=useState<"CPF"|"CNPJ">("CPF");
  const usePix=pixEnabled&&method==="pix"&&!!onPixSession;
  const useCard=!!cardPublicKey&&method==="card"&&!!onPixSession;
  const [officialTotal,setOfficialTotal]=useState<number>();
  const [maxInstallments,setMaxInstallments]=useState(1);
  const paying=useRef(false);
  const validDocument=document.length===(documentType==="CPF"?11:14);
  const [email,setEmail]=useState("");
  const [coupon,setCoupon]=useState("");
  const offeredCoupon = usePublicStoreOffer(catalog.slug,
    catalog.theme.layoutId === "vitrine2" && catalog.sales_mode === "storefront"
    && Boolean(catalog.theme.settingsByLayout?.vitrine2?.v2FeaturedCoupon));
  useEffect(() => {
    if (offeredCoupon) setCoupon(current => current.trim() || offeredCoupon.code);
  }, [offeredCoupon?.code]);
  const [cep,setCep]=useState("");
  const [phone,setPhone]=useState("");
  const [street,setStreet]=useState("");
  const [number,setNumber]=useState("");
  const [district,setDistrict]=useState("");
  const [city,setCity]=useState("");
  const [state,setState]=useState("");
  const [complement,setComplement]=useState("");
  const [requestKey,setRequestKey]=useState("");
  const [quotes,setQuotes]=useState<Quote[]>([]);
  const [shippingNotice,setShippingNotice]=useState("");
  const [selected,setSelected]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  const cartSignature=JSON.stringify(basketItems(cart));

  useEffect(()=>{
    setRequestKey("");setQuotes([]);setShippingNotice("");setSelected("");setOfficialTotal(undefined);setMessage("");
  },[cartSignature]);

  const chosen=quotes.find(q=>q.id===selected);
  const readyToPay=Boolean(chosen && name.trim().length>=2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    phone.length>=10 && phone.length<=13 &&
    (chosen.kind==="pickup" || (cep.length===8 &&
      street.trim().length>=3 && number.trim().length>=1 &&
      district.trim().length>=2 && city.trim().length>=2 && state.length===2)));
  function changeCep(value:string){
    setCepError("");
    setCep(value.replace(/\D/g,"").slice(0,8));
    setQuotes([]);setShippingNotice("");setSelected("");setRequestKey("");setMessage("");
  }
  async function quote(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy) return;
    const validation=postalCodeError(cep);
    if(validation){setCepError(validation);notify("error",validation);return;}
    setBusy(true);setOperation("quote");setError(false);setMessage("");
    // Each explicit calculation must obtain current rates, not replay an older pickup-only quote.
    const key=crypto.randomUUID();
    setRequestKey("");setQuotes([]);setShippingNotice("");setSelected("");
    try{
      const response=await fetch("/api/storefront/quote",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({slug:catalog.slug,requestKey:key,destinationCep:cep,buyerEmail:email.trim(),...(coupon.trim()?{coupon:coupon.trim().toUpperCase()}:{}),basket:basketItems(cart)}),
      });
      const payload=await response.json() as QuotesResponse;
      if(!response.ok || !payload.quotes?.length)
        { setError(true); setMessage(payload.message??onlineCheckoutError("quote", response.status)); return; }
      setOfficialTotal(Number.isSafeInteger(payload.productTotalCents)?payload.productTotalCents:undefined);
      setMaxInstallments(payload.maxInstallments??1);
      setRequestKey(key);
      setQuotes(payload.quotes);
      setShippingNotice(payload.shippingNotice??"");
      setSelected(payload.quotes[0].id);
      if(payload.quotes.some(rate=>rate.kind==="melhorenvio"))notify("success","Opções de entrega atualizadas. Escolha como deseja receber seu pedido.");
      else notify("info",payload.shippingNotice??"Entrega por transportadora indisponível neste momento. A retirada na loja continua disponível.");
    }catch{
      setError(true);
      setMessage(onlineCheckoutError("quote"));
    }finally{setBusy(false);setOperation(undefined)}
  }
  async function pay(card?:CardData){
    const embedded=usePix||!!card;
    if(!chosen || !requestKey || busy || paying.current || !readyToPay || (usePix&&!validDocument) || (useCard&&!card)) return;
    paying.current=true;
    setBusy(true);setOperation("pay");setError(false);setMessage("");
    if(embedded)onPixSession?.({key:requestKey,initial:{status:"preparing",method:card?"card":"pix"}});
    try{
      const response=await fetch("/api/storefront/checkout",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          slug:catalog.slug,requestKey,quoteId:chosen.id,
          buyerName:name.trim(),buyerEmail:email.trim(),buyerPhone:phone,...(coupon.trim()?{coupon:coupon.trim().toUpperCase()}:{}),
          ...(chosen.kind==="melhorenvio"?{
            deliveryAddress:{
              postalCode:cep,street:street.trim(),number:number.trim(),
              district:district.trim(),city:city.trim(),state,
              ...(complement.trim()?{complement:complement.trim()}:{}),
            },
          }:{}),
          ...(card?{card}:{}),
          ...(usePix?{pixDocument:{type:documentType,number:document}}:{}),
          basket:basketItems(cart),
        }),
      });
      const payload=await response.json() as CheckoutResponse;
      if(embedded){
        if(response.ok&&(payload.pix||payload.method==="card")){onPixSession?.({key:requestKey,initial:{...payload,status:"pending"}});return;}
        if(response.status===400||response.status===429||(response.status===409&&payload.message!=="Pagamento em preparação ou conciliação. Não repita a cobrança."&&payload.message!=="Pedido indisponível para pagamento.")){
          onPixSession?.(null);notify("error",payload.message??"Confira os dados do pedido.");
        }
        // A resposta ambígua mantém a sessão: a consulta recupera a mesma tentativa.
        return;
      }
      if(!response.ok || !payload.checkoutUrl)
        { setError(true); const feedback=paymentProviderMessage(payload.code,payload.providerStatus)??(payload.message==="Pagamento em preparação ou conciliação. Não repita a cobrança."?"Não foi possível recuperar o link deste pedido. Não faça outro pagamento; consulte a loja.":onlineCheckoutError("pay", response.status));setMessage(feedback);notify("error",feedback); setBusy(false);setOperation(undefined);return; }
      window.location.assign(validMercadoPagoCheckoutUrl(payload.checkoutUrl));
    }catch{
      if(embedded)return;
      setError(true);
      setMessage(onlineCheckoutError("pay"));
      setBusy(false);setOperation(undefined);
    }finally{paying.current=false;}
  }
  return <><form className="vs-bag-order vs-online-checkout" onSubmit={event=>void quote(event)} aria-busy={busy}>
    <h3 className="catalog-bag-heading">1. Seus dados</h3>
    <p>Confira seus dados para calcular o frete. O pagamento é processado com segurança pelo Mercado Pago.</p>
    <label>Seu nome
      <input name="buyerName" required minLength={2} maxLength={120}
        value={name} onChange={event=>setName(event.target.value)}
        autoComplete="name" disabled={busy} placeholder="Nome e sobrenome"/>
    </label>
    <label>E-mail para acompanhar seu pedido
      <input type="email" name="buyerEmail" required maxLength={254}
        value={email} onChange={event=>{
          setEmail(event.target.value);
          setQuotes([]);setShippingNotice("");setSelected("");setRequestKey("");setOfficialTotal(undefined);
        }}
        autoComplete="email" disabled={busy} placeholder="voce@exemplo.com"/>
    </label>
    <label>Telefone do comprador (com DDD)
      <input name="buyerPhone" type="tel" required minLength={10} maxLength={13}
        value={phone} onChange={event=>setPhone(event.target.value.replace(/\D/g,"").slice(0,13))}
        autoComplete="tel-national" inputMode="tel" disabled={busy} placeholder="11999999999"/>
    </label>
    <h3 className="catalog-bag-heading">2. Recebimento</h3>
    <label>CEP de entrega
      <input name="destinationCep" type="text" inputMode="numeric" maxLength={9} aria-invalid={Boolean(cepError)} aria-describedby={cepError?"checkout-cep-error":undefined}
        value={cep} onChange={event=>changeCep(event.target.value)}
        autoComplete="postal-code" disabled={busy} placeholder="Somente números"/>
      {cepError&&<small id="checkout-cep-error" className="kt-field-error">{cepError}</small>}
    </label>
    <label>Cupom de desconto (opcional)<input maxLength={32} value={coupon} disabled={busy} onChange={e=>{setCoupon(e.target.value.toUpperCase());setQuotes([]);setShippingNotice("");setSelected("");setRequestKey("");setMessage("");}} placeholder="Código do cupom"/></label>
    <div className="vs-bag-total-row"><span>Produtos</span><strong>{money(subtotal)}</strong></div>
    <RippleButton className="vs-bag-checkout" type="submit" disabled={busy}>
      {operation==="quote"?<><LoaderCircle className="vs-checkout-spin" size={17}/> Conferindo…</>:quotes.length?"Recalcular frete":"Calcular frete"}
    </RippleButton>
    {quotes.length>0 && <motion.fieldset className="vs-checkout-services" initial={reduce?false:{y:8}} animate={{y:0}}> 
      <legend>Escolha a entrega</legend>
      {quotes.every(rate=>rate.kind==="pickup")&&shippingNotice&&<p className="vs-checkout-shipping-notice" role="status">{shippingNotice} A retirada na loja continua disponível.</p>}
      {quotes.map(item=><label key={item.id} className="vs-checkout-service" data-kind="shipping">
        <input type="radio" name="shipping" value={item.id} checked={selected===item.id}
          onChange={()=>setSelected(item.id)} disabled={busy}/>
        <span className="vs-checkout-service-icon">{item.kind==="pickup"?<Store size={20}/>:<Truck size={20}/>}</span><span className="vs-checkout-service-name">{item.service}</span><strong>{item.priceCents===0?"Grátis":money(item.priceCents)}</strong>
      </label>)}
    </motion.fieldset>}
    {chosen?.kind==="melhorenvio" && <motion.fieldset className="vs-checkout-services vs-checkout-address" initial={reduce?false:{y:8}} animate={{y:0}}> 
      <legend>Endereço completo para entrega</legend>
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
          value={state} onChange={event=>setState(event.target.value.toUpperCase().replace(/[^A-Z]/g,"").slice(0,2))}
          disabled={busy} placeholder="SP"/>
      </label>
    </motion.fieldset>}
    {chosen && Boolean(chosen.discountCents) && <div className="vs-bag-total-row"><span>Desconto</span><strong>−{money(chosen.discountCents??0)}</strong></div>}
    {chosen && <div className="vs-bag-total-row">
      <span>Total com {chosen.kind==="pickup"?"retirada":"frete"}</span>
      <strong>{money((officialTotal??subtotal)+chosen.priceCents-(chosen.discountCents??0))}</strong>
    </div>}
    {chosen && (pixEnabled||cardPublicKey) && <fieldset className="vs-checkout-services"><legend>3. Forma de pagamento</legend>
      {pixEnabled&&<label className="vs-checkout-service" data-kind="payment"><input type="radio" name="paymentMethod" checked={method==="pix"} onChange={()=>setMethod("pix")} disabled={busy}/><span className="vs-checkout-service-icon"><QrCode size={20} aria-hidden="true"/></span><span className="vs-checkout-payment-copy"><strong>Pix</strong><small>Na própria loja</small></span></label>}
      {cardPublicKey&&<label className="vs-checkout-service" data-kind="payment"><input type="radio" name="paymentMethod" checked={method==="card"} onChange={()=>setMethod("card")} disabled={busy}/><span className="vs-checkout-service-icon"><CreditCard size={20} aria-hidden="true"/></span><span className="vs-checkout-payment-copy"><strong>Cartão de crédito ou débito</strong><small>Na própria loja</small></span></label>}
      <label className="vs-checkout-service" data-kind="payment"><input type="radio" name="paymentMethod" checked={method==="pro"} onChange={()=>setMethod("pro")} disabled={busy}/><span className="vs-checkout-service-icon"><ExternalLink size={20} aria-hidden="true"/></span><span className="vs-checkout-payment-copy"><strong>Outras formas de pagamento</strong><small>Mercado Pago</small></span></label>
      {usePix&&<><label>Documento<select value={documentType} disabled={busy} onChange={e=>{setDocumentType(e.target.value==="CNPJ"?"CNPJ":"CPF");setDocument("");}}><option>CPF</option><option>CNPJ</option></select></label>
      <label>Número do {documentType}<input inputMode="numeric" autoComplete="off" value={document} disabled={busy} onChange={e=>setDocument(e.target.value.replace(/\D/g,"").slice(0,documentType==="CPF"?11:14))} placeholder="Somente números"/></label></>}
    </fieldset>}
    {chosen && !useCard && <RippleButton type="button" className="vs-bag-checkout"
      disabled={busy || !readyToPay || (usePix&&!validDocument)} onClick={()=>void pay()}>
      {operation==="pay"?<><LoaderCircle className="vs-checkout-spin" size={17}/> Preparando pagamento…</> : <>{usePix?"Gerar Pix":"Continuar para pagamento seguro"} <ShieldCheck size={17}/></>}
    </RippleButton>}
    <ActionFeedback className="vs-checkout-feedback" kind={error?"error":"info"} message={message}/>
    <p className="vs-checkout-security"><ShieldCheck size={16}/> Pagamento processado no Mercado Pago.</p>
  </form>{useCard&&cardPublicKey&&chosen&&readyToPay&&officialTotal!==undefined&&<CardPaymentBrick publicKey={cardPublicKey} amountCents={officialTotal+chosen.priceCents-(chosen.discountCents??0)} maxInstallments={maxInstallments} email={email.trim()} onPay={pay}/>}</>;
}
