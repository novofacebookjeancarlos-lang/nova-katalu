import {useEffect,useId,useRef,useState} from "react";
import {pixExpiresAt,type PixPayment} from "../commercial-core/pix-payment";
import {terminal,type PixState,type PixSession} from "./pix-session";
export type PixViewProps =
 | {provider:"Asaas";payment:PixPayment;context?:"subscription"|"topup";busy:boolean;onRefresh:()=>void;onClose?:()=>void}
 | {provider:"Mercado Pago";state:PixState;problem:string;onFinish:(paid:boolean)=>void};

/** Single visual renderer. Provider-specific payment state and authorization remain separate. */
export function usePixViewState(props:PixViewProps){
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
 return {isAsaas,context,copyStatus,title,code,titleId,codeId,state,payment,qr,ended,paid,expired,seconds,canCopy,card,amount,copy,heading,description};
}
export function useEmbeddedPixState(slug:string,session:PixSession){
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
  return {state,problem};
}
