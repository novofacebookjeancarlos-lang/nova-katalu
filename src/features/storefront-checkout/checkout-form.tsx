import { useEffect, useState, type FormEvent } from "react";
import { money } from "../../lib/brand";
import type { Catalog } from "../../lib/catalog";
import { validMercadoPagoCheckoutUrl } from "./contracts";

type Quote={id:string;service:string;priceCents:number;kind:"pickup"|"melhorenvio";expiresAt:string};
type BasketLine={variant_id:string;quantity:number};
type ApiProblem={message?:string};
type QuotesResponse=ApiProblem & {quotes?:Quote[]};
type CheckoutResponse=ApiProblem & {checkoutUrl?:string};

function basketItems(cart:Record<string,number>):BasketLine[]{
  return Object.entries(cart).filter(([,qty])=>qty>0)
    .sort(([a],[b])=>a.localeCompare(b))
    .map(([variant_id,quantity])=>({variant_id,quantity}));
}

export function StorefrontCheckoutForm({catalog,cart,subtotal}:{
  catalog:Catalog;cart:Record<string,number>;subtotal:number;
}){
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [cep,setCep]=useState("");
  const [requestKey,setRequestKey]=useState("");
  const [quotes,setQuotes]=useState<Quote[]>([]);
  const [selected,setSelected]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState(false);
  const cartSignature=JSON.stringify(basketItems(cart));

  useEffect(()=>{
    setRequestKey("");setQuotes([]);setSelected("");setMessage("");
  },[cartSignature]);

  const chosen=quotes.find(q=>q.id===selected);
  function changeCep(value:string){
    setCep(value.replace(/\D/g,"").slice(0,8));
    setQuotes([]);setSelected("");setRequestKey("");setMessage("");
  }
  async function quote(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy || cep.length!==8) return;
    setBusy(true);setError(false);setMessage("");
    const key=requestKey || crypto.randomUUID();
    setRequestKey(key);
    try{
      const response=await fetch("/api/storefront/quote",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({slug:catalog.slug,requestKey:key,destinationCep:cep,basket:basketItems(cart)}),
      });
      const payload=await response.json() as QuotesResponse;
      if(!response.ok || !payload.quotes?.length)
        throw new Error(payload.message || "Não foi possível calcular o frete.");
      setQuotes(payload.quotes);
      setSelected(payload.quotes[0].id);
    }catch(cause){
      setError(true);
      setMessage(cause instanceof Error ? cause.message : "Cotação indisponível.");
    }finally{setBusy(false)}
  }
  async function pay(){
    if(!chosen || !requestKey || busy) return;
    setBusy(true);setError(false);setMessage("");
    try{
      const response=await fetch("/api/storefront/checkout",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          slug:catalog.slug,requestKey,quoteId:chosen.id,
          buyerName:name.trim(),buyerEmail:email.trim(),basket:basketItems(cart),
        }),
      });
      const payload=await response.json() as CheckoutResponse;
      if(!response.ok || !payload.checkoutUrl)
        throw new Error(payload.message || "Pagamento indisponível.");
      window.location.assign(validMercadoPagoCheckoutUrl(payload.checkoutUrl));
    }catch(cause){
      setError(true);
      setMessage(cause instanceof Error ? cause.message : "Falha ao abrir pagamento.");
      setBusy(false);
    }
  }
  return <form className="vs-bag-order" onSubmit={event=>void quote(event)} aria-busy={busy}>
    <p>Confira seus dados para calcular o frete. O pagamento será realizado no Mercado Pago.</p>
    <label>Seu nome
      <input name="buyerName" required minLength={2} maxLength={120}
        value={name} onChange={event=>setName(event.target.value)}
        autoComplete="name" disabled={busy} placeholder="Nome e sobrenome"/>
    </label>
    <label>E-mail para acompanhar seu pedido
      <input type="email" name="buyerEmail" required maxLength={254}
        value={email} onChange={event=>setEmail(event.target.value)}
        autoComplete="email" disabled={busy} placeholder="voce@exemplo.com"/>
    </label>
    <label>CEP de entrega
      <input name="destinationCep" type="text" inputMode="numeric" required minLength={8} maxLength={8}
        value={cep} onChange={event=>changeCep(event.target.value)}
        autoComplete="postal-code" disabled={busy} placeholder="Somente números"/>
    </label>
    <div className="vs-bag-total-row"><span>Produtos</span><strong>{money(subtotal)}</strong></div>
    <button className="vs-bag-checkout" type="submit" disabled={busy || cep.length!==8}>
      {busy ? "Conferindo…" : quotes.length ? "Recalcular frete" : "Calcular frete"}
    </button>
    {quotes.length>0 && <fieldset className="vs-checkout-services">
      <legend>Escolha a entrega</legend>
      {quotes.map(item=><label key={item.id} className="vs-checkout-service">
        <input type="radio" name="shipping" value={item.id} checked={selected===item.id}
          onChange={()=>setSelected(item.id)} disabled={busy}/>
        {item.service} — {item.priceCents===0 ? "Grátis" : money(item.priceCents)}
      </label>)}
    </fieldset>}
    {chosen && <div className="vs-bag-total-row">
      <span>Total com {chosen.kind==="pickup"?"retirada":"frete"}</span>
      <strong>{money(subtotal+chosen.priceCents)}</strong>
    </div>}
    {chosen && <button type="button" className="vs-bag-checkout"
      disabled={busy} onClick={()=>void pay()}>
      {busy?"Preparando pagamento…":"Continuar para pagamento seguro"}
    </button>}
    {message && <p role={error?"alert":"status"}>{message}</p>}
  </form>;
}
