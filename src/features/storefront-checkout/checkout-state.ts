import {quotedTotal,phoneInput,documentInput,stateInput} from "./checkout-facts";
import {useActionNotification,postalCodeError} from "../../lib/action-feedback-state";
import {useEffect,useState,useRef,type FormEvent} from "react";
import type {Catalog} from "../../lib/catalog";
import {onlineCheckoutError,paymentProviderMessage} from "../storefront/shared/order-errors";
import type {CardData} from "./card-contract";
import type {PixSession,PixState} from "./pix-session";
import {validMercadoPagoCheckoutUrl} from "./contracts";
import {usePublicStoreOffer} from "../storefront/shared/public-offer";
export type CheckoutProps={catalog:Catalog;cart:Record<string,number>;subtotal:number;manualDelivery?:boolean;pixEnabled?:boolean;cardPublicKey?:string|null;onPixSession?:(session:PixSession|null)=>void};
type Quote={id:string;service:string;priceCents:number;kind:"pickup"|"melhorenvio"|"manual_delivery";expiresAt:string;discountCents?:number};
type BasketLine={variant_id:string;quantity:number};
type ApiProblem={message?:string};
type QuotesResponse=ApiProblem & {quotes?:Quote[];productTotalCents?:number;maxInstallments?:number;shippingNotice?:string};
type CheckoutResponse=ApiProblem & PixState & {checkoutUrl?:string;code?:string;providerStatus?:number};

function basketItems(cart:Record<string,number>):BasketLine[]{
  return Object.entries(cart).filter(([,qty])=>qty>0)
    .sort(([a],[b])=>a.localeCompare(b))
    .map(([variant_id,quantity])=>({variant_id,quantity}));
}

export function useCheckoutState({catalog,cart,subtotal,pixEnabled=false,cardPublicKey,onPixSession}:{
  catalog:Catalog;cart:Record<string,number>;subtotal:number;manualDelivery?:boolean;pixEnabled?:boolean;cardPublicKey?:string|null;onPixSession?:(session:PixSession|null)=>void;
}){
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
  const totalCents=chosen?quotedTotal(officialTotal??subtotal,chosen):undefined;
  const cardAmountCents=officialTotal!==undefined?totalCents:undefined;
  const readyToPay=Boolean(chosen && name.trim().length>=2 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) &&
    phone.length>=10 && phone.length<=13 &&
    (chosen.kind==="pickup" || (cep.length===8 &&
      street.trim().length>=3 && number.trim().length>=1 &&
      district.trim().length>=2 && city.trim().length>=2 && state.length===2)));
  function changeEmail(value:string){
    setEmail(value);
    setQuotes([]);setShippingNotice("");setSelected("");setRequestKey("");setOfficialTotal(undefined);
  }
  function changeCoupon(value:string){
    setCoupon(value.toUpperCase());setQuotes([]);setShippingNotice("");setSelected("");setRequestKey("");setMessage("");
  }
  function changeCep(value:string){
    setCepError("");
    setCep(value.replace(/\D/g,"").slice(0,8));
    if(chosen?.kind!=="manual_delivery"){
      setQuotes([]);setShippingNotice("");setSelected("");setRequestKey("");setMessage("");
    }
  }
  async function quote(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy) return;
    const validation=cep ? postalCodeError(cep) : "";
    if(validation){setCepError(validation);notify("error",validation);return;}
    setBusy(true);setOperation("quote");setError(false);setMessage("");
    // Each explicit calculation must obtain current rates, not replay an older pickup-only quote.
    const key=crypto.randomUUID();
    setRequestKey("");setQuotes([]);setShippingNotice("");setSelected("");
    try{
      const response=await fetch("/api/storefront/quote",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({slug:catalog.slug,requestKey:key,...(cep?{destinationCep:cep}:{}),buyerEmail:email.trim(),...(coupon.trim()?{coupon:coupon.trim().toUpperCase()}:{}),basket:basketItems(cart)}),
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
      if(payload.quotes.some(rate=>rate.kind!=="pickup"))notify("success","Opções de entrega atualizadas. Escolha como deseja receber seu pedido.");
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
          ...(chosen.kind!=="pickup"?{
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
  const changePhone=(value:string)=>setPhone(phoneInput(value));
  const changeDocument=(value:string)=>setDocument(documentInput(value,documentType));
  const changeDocumentType=(value:string)=>{setDocumentType(value==="CNPJ"?"CNPJ":"CPF");setDocument("");};
  const changeState=(value:string)=>setState(stateInput(value));
  return {totalCents,cardAmountCents,changePhone,changeDocument,changeDocumentType,changeState,cepError,operation,name,setName,method,setMethod,document,setDocument,documentType,setDocumentType,usePix,useCard,officialTotal,maxInstallments,validDocument,email,changeEmail,coupon,changeCoupon,cep,changeCep,phone,setPhone,street,setStreet,number,setNumber,district,setDistrict,city,setCity,state,setState,complement,setComplement,quotes,shippingNotice,selected,setSelected,busy,message,error,chosen,readyToPay,quote,pay};
}
