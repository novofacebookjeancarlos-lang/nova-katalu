import { useEffect,useState } from "react";
import { CheckCircle2,Copy,LoaderCircle,ShieldCheck,AlertCircle } from "lucide-react";
import { money } from "../../lib/brand";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {CardChallengeBrick,type CardChallenge} from "./card-brick";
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

export function EmbeddedPixCheckout({slug,session,onFinish}:{slug:string;session:PixSession;onFinish:(paid:boolean)=>void}){
  const notify=useActionNotification();
  const [state,setState]=useState<PixState>(session.initial??{status:"preparing"});
  const [problem,setProblem]=useState("");
  const [copying,setCopying]=useState(false);
  const [now,setNow]=useState(Date.now());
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
  useEffect(()=>{if(terminal(state.status))return;const id=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(id);},[state.status]);
  const expiry=state.pix?Date.parse(state.pix.expiresAt):NaN;
  const seconds=Math.max(0,Math.ceil((expiry-now)/1000));
  const expired=Number.isFinite(expiry)&&seconds===0;
  const paid=state.status==="paid";
  const ended=terminal(state.status);
  const qr=state.pix;
  const isCard=state.method==="card";
  const canCopy=!!qr&&!expired&&!ended;
  async function copy(){
    if(!qr||!canCopy||copying)return;
    setCopying(true);
    try{await navigator.clipboard.writeText(qr.qrCode);notify("success","Código Pix copiado.");}
    catch{notify("error","Não foi possível copiar. Selecione o código manualmente.");}
    finally{setCopying(false);}
  }
  return <section className="vs-bag-order vs-pix-checkout" aria-label="Pagamento seguro">
    <div className="vs-pix-heading">
      {paid?<CheckCircle2 className="vs-pix-success" size={48}/>:ended?<AlertCircle size={40}/>:<ShieldCheck size={34}/>}
      <h3>{paid?"Pagamento confirmado!":ended?"Pagamento encerrado":expired?"Prazo do Pix encerrado":isCard?"Pagamento com cartão":"Pague com Pix"}</h3>
      <p role="status">{paid?(state.needsReview?"Pagamento recebido. A loja vai conferir a disponibilidade do pedido.":"Seu pedido foi recebido com sucesso."):ended?"Este pagamento não está mais pendente. Consulte a loja em caso de dúvida.":expired?"Estamos verificando o estado final. Não gere outro pagamento até a confirmação.":isCard?"Aguarde a confirmação do banco.":"Use o aplicativo do seu banco para escanear ou copiar o código."}</p>
    </div>
    {state.totalCents!==undefined&&<strong className="vs-pix-amount">{money(state.totalCents)}</strong>}
    {state.orderId&&<p className="vs-pix-reference">Pedido {state.orderId.slice(0,8).toUpperCase()}</p>}
    {!ended&&state.challenge&&state.publicKey&&<CardChallengeBrick challenge={state.challenge} publicKey={state.publicKey}/>}
    {!ended&&qr&&!expired&&<>
      <img className="vs-pix-qr" src={"data:image/png;base64,"+qr.qrCodeBase64} alt="QR Code Pix do seu pedido" width={220} height={220}/>
      <label>Código Pix copia e cola<input value={qr.qrCode} readOnly onFocus={e=>e.currentTarget.select()}/></label>
      <RippleButton type="button" className="vs-bag-checkout" disabled={!canCopy||copying} onClick={()=>void copy()}><Copy size={17}/> Copiar código Pix</RippleButton>
      <p className="vs-pix-expiry">Válido por {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</p>
    </>}
    {!ended&&<p className="vs-pix-wait" role="status"><LoaderCircle size={18} className="vs-checkout-spin"/> {qr?"Verificando pagamento automaticamente…":"Preparando ou recuperando seu pagamento…"}</p>}
    {problem&&!ended&&<p role="alert" className="vs-pix-problem">{problem}</p>}
    {ended&&<RippleButton className="vs-bag-checkout" type="button" onClick={()=>onFinish(paid)}> {paid?"Continuar comprando":"Voltar à sacola"} </RippleButton>}
    <p className="vs-checkout-security"><ShieldCheck size={16}/> Pagamento processado pelo Mercado Pago.</p>
  </section>;
}
