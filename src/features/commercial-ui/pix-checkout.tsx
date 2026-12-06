import {useEffect,useId,useRef,useState,type ReactNode} from "react";
import {AlertCircle,BadgeCheck,Check,CheckCircle2,Clipboard,Clock3,LoaderCircle,LockKeyhole,QrCode,ShieldCheck,X} from "lucide-react";
import {ActionButton} from "../../ui/vitrina/primitives";
import {money,shortDate} from "./contracts";
import {pixExpiresAt,type PixPayment} from "../commercial-core/pix-payment";
import {CardChallengeBrick,type CardChallenge} from "../storefront-checkout/card-brick";
import "./pix-checkout.css";

export type PixDisplay = {paymentId:string;qrCode:string;qrCodeBase64:string;expiresAt:string};
export type PixState = {orderId?:string;totalCents?:number;status?:string;needsReview?:boolean;pix?:PixDisplay;method?:"pix"|"card";publicKey?:string;challenge?:CardChallenge};
export type PixSession = {key:string;initial?:PixState};
const storageKey=(slug:string)=>"katalu-pix:"+slug;
export function readPixSession(slug:string):PixSession|null{
  try{const key=sessionStorage.getItem(storageKey(slug));return key&&/^[0-9a-f-]{36}$/i.test(key)?{key}:null;}catch{return null;}
}
export function persistPixSession(slug:string,session:PixSession|null){
  try{if(session)sessionStorage.setItem(storageKey(slug),session.key);else sessionStorage.removeItem(storageKey(slug));}catch{}
}
const terminal=(status?:string)=>["paid","failed","refunded","disputed"].includes(status??"");


type Props =
 | {provider:"Asaas";payment:PixPayment;context?:"subscription"|"topup";busy:boolean;onRefresh:()=>void;onClose?:()=>void}
 | {provider:"Mercado Pago";state:PixState;problem:string;onFinish:(paid:boolean)=>void};

/** Single visual renderer. Provider-specific payment state and authorization remain separate. */
export function PixCheckout(props:Props){
 const isAsaas=props.provider==="Asaas";
 const context=props.provider==="Asaas"?(props.context??"subscription"):"storefront";
 const [now,setNow]=useState(Date.now);
 const [copyStatus,setCopyStatus]=useState<"idle"|"copied"|"manual">("idle");
 const title=useRef<HTMLHeadingElement>(null),code=useRef<HTMLInputElement>(null);
 const titleId=useId(),codeId=useId();
 const state=props.provider==="Mercado Pago"?props.state:null;
 const payment=props.provider==="Asaas"?props.payment:null;
 const qr=payment?{encodedImage:payment.encodedImage,payload:payment.payload,expiry:pixExpiresAt(payment.expirationDate)}:state?.pix?{encodedImage:state.pix.qrCodeBase64,payload:state.pix.qrCode,expiry:Date.parse(state.pix.expiresAt)}:null;
 const ended=!!state&&terminal(state.status);
 const paid=state?.status==="paid";
 const expired=!!qr&&(!Number.isFinite(qr.expiry)||now>=qr.expiry);
 const seconds=qr&&Number.isFinite(qr.expiry)?Math.max(0,Math.ceil((qr.expiry-now)/1000)):0;
 const canCopy=!!qr&&!ended&&!expired;
 const card=state?.method==="card";
 const amount=payment?.amountCents??state?.totalCents;
 useEffect(()=>{title.current?.focus();},[]);
 useEffect(()=>{setCopyStatus("idle");setNow(Date.now());},[qr?.payload,qr?.expiry]);
 useEffect(()=>{if(!qr||ended)return;const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[qr?.payload,qr?.expiry,ended]);
 async function copy(){
  if(!qr||!canCopy)return;
  try{await navigator.clipboard.writeText(qr.payload);setCopyStatus("copied");}
  catch{code.current?.focus();code.current?.select();setCopyStatus("manual");}
 }
 const heading=paid?"Pagamento confirmado!":ended?"Pagamento encerrado":expired&&!isAsaas?"Prazo do Pix encerrado":card?"Pagamento com cartão":"Pague com Pix";
 const description=paid?(state?.needsReview?"Pagamento recebido. A loja vai conferir a disponibilidade do pedido.":"Seu pedido foi recebido com sucesso."):ended?"Este pagamento não está mais pendente. Consulte a loja em caso de dúvida.":expired?(isAsaas?"Seu código Pix expirou. Consulte a cobrança para atualizar o código.":"Estamos verificando o estado final. Não gere outro pagamento até a confirmação."):card?"Aguarde a confirmação do banco.":context==="subscription"?"Mensalidade da sua assinatura":context==="topup"?"Recarga avulsa de créditos de IA":"Use o aplicativo do seu banco para escanear ou copiar o código.";
 const challenge:ReactNode=state?.challenge&&state.publicKey&&!ended?<CardChallengeBrick challenge={state.challenge} publicKey={state.publicKey}/>:null;
 return <section className={context==="storefront"?"vs-bag-order pix-checkout":"pix-checkout"} data-context={context} aria-labelledby={isAsaas?titleId:undefined} aria-label={isAsaas?undefined:"Pagamento seguro"}>
   <header className="pix-checkout-header">
    <span className="pix-checkout-icon">{paid?<CheckCircle2 size={24} aria-hidden="true"/>:ended?<AlertCircle size={24} aria-hidden="true"/>:<QrCode size={21} aria-hidden="true"/>}</span>
    <div><h2 id={titleId} ref={title} tabIndex={-1}>{heading}</h2><p role="status">{description}</p></div>
    {props.provider==="Asaas"&&props.onClose&&<button type="button" className="pix-close" aria-label="Fechar pagamento Pix" onClick={props.onClose}><X size={20} aria-hidden="true"/></button>}
   </header>
   <div className="pix-checkout-body" data-qr={!!qr&&!ended}>
    {qr&&!ended&&<div className="pix-qr">{!expired?<img width={184} height={184} src={"data:image/png;base64,"+qr.encodedImage} alt={context==="subscription"?"QR Code Pix desta mensalidade":context==="topup"?"QR Code Pix da recarga":"QR Code Pix do seu pedido"}/>:<Clock3 size={36} aria-hidden="true"/>}</div>}
    <div className="pix-checkout-details">
     {amount!==undefined&&<div className="pix-total"><div><span>Total a pagar</span><strong>{money(amount)}</strong></div>{payment&&context==="subscription"&&<div><span>Vencimento da mensalidade</span><strong>{shortDate(payment.dueOn)}</strong></div>}</div>}
     {state?.orderId&&<p>Pedido {state.orderId.slice(0,8).toUpperCase()}</p>}
     {challenge}
     {canCopy&&qr&&<>
      {isAsaas&&<p>Abra o app do seu banco e escaneie o QR Code ou use o Pix Copia e Cola.</p>}
      <label htmlFor={codeId}>Pix Copia e Cola</label>
      <div className="pix-copy">
       <input ref={code} id={codeId} readOnly value={qr.payload} onFocus={e=>e.currentTarget.select()}/>
       <ActionButton type="button" onClick={()=>void copy()}>{copyStatus==="copied"?<Check size={17} aria-hidden="true"/>:<Clipboard size={17} aria-hidden="true"/>}{copyStatus==="copied"?"Código copiado":"Copiar código Pix"}</ActionButton>
      </div>
      {copyStatus==="manual"&&<p role="status">Código selecionado. Copie pelo menu do seu dispositivo.</p>}
      {copyStatus==="copied"&&<p role="status">Código Pix copiado.</p>}
      {context==="storefront"&&<p>Válido por {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</p>}
     </>}
     {props.provider==="Asaas"&&(expired||context==="topup")&&<ActionButton type="button" disabled={props.busy} onClick={props.onRefresh}>{expired?"Atualizar código Pix":props.busy?"Consultando…":"Verificar pagamento"}</ActionButton>}
     {props.provider==="Mercado Pago"&&!ended&&<p className="pix-wait" role="status"><LoaderCircle size={18} className="vs-checkout-spin" aria-hidden="true"/>{qr?"Verificando pagamento automaticamente…":"Preparando ou recuperando seu pagamento…"}</p>}
     {props.provider==="Mercado Pago"&&props.problem&&!ended&&<p className="pix-problem" role="alert">{props.problem}</p>}
     {props.provider==="Mercado Pago"&&ended&&<ActionButton type="button" onClick={()=>props.onFinish(paid)}>{paid?"Continuar comprando":"Voltar à sacola"}</ActionButton>}
    </div>
   </div>
   <footer className="pix-checkout-footer">
    <span><LockKeyhole size={16} aria-hidden="true"/> Pagamento processado pelo {props.provider}{isAsaas?"": "."}</span>
    {isAsaas&&<span><BadgeCheck size={17} aria-hidden="true"/>{expired?"Código expirado":context==="topup"?"Saldo creditado somente após confirmação do Asaas.":"Aguardando confirmação automática"}</span>}
   </footer>
 </section>;
}

export function EmbeddedPixCheckout({slug,session,onFinish}:{slug:string;session:PixSession;onFinish:(paid:boolean)=>void}){
  const [state,setState]=useState<PixState>(session.initial??{status:"preparing"});
  const [problem,setProblem]=useState("");
  useEffect(()=>{if(session.initial)setState(current=>terminal(current.status)?current:{...current,...session.initial});},[session.initial]);
  useEffect(()=>{
    if(terminal(state.status))return;
    const controller=new AbortController();
    let timer:ReturnType<typeof setTimeout>;
    async function poll(){
      try{
        const response=await fetch("/api/storefront/checkout?slug="+encodeURIComponent(slug),{
          headers:{"x-checkout-key":session.key},cache:"no-store",signal:controller.signal,
        });
        if(controller.signal.aborted)return;
        if(!response.ok){
          setProblem(response.status===404?"Aguardando o registro do pedido. Se persistir, consulte a loja antes de tentar pagar novamente.":"Consulta temporariamente indisponível. Não gere outro pagamento.");
        }else{
          const next=await response.json() as PixState;
          if(controller.signal.aborted)return;
          setProblem("");setState(next);
          if(terminal(next.status))return;
        }
      }catch{if(!controller.signal.aborted)setProblem("Não foi possível consultar o pagamento. Vamos tentar novamente.");}
      if(!controller.signal.aborted)timer=setTimeout(()=>void poll(),25_000);
    }
    timer=setTimeout(()=>void poll(),session.initial?.pix?5_000:1_500);
    return()=>{controller.abort();clearTimeout(timer);};
  },[slug,session.key,state.status]);
  return <PixCheckout provider="Mercado Pago" state={state} problem={problem} onFinish={onFinish}/>;
}
