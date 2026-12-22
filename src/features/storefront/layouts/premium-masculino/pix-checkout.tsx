import type {ReactNode} from "react";
import {AlertCircle,BadgeCheck,Check,CheckCircle2,Clipboard,Clock3,LoaderCircle,LockKeyhole,QrCode,ShieldCheck,X} from "lucide-react";
import {RippleButton} from "./button";
import {money,shortDate} from "../../../commercial-ui/contracts";
import {CardChallengeBrick} from "./card-brick";
import {usePixViewState,useEmbeddedPixState,type PixViewProps} from "../../../storefront-checkout/pix-state";
import type {PixSession} from "../../../storefront-checkout/pix-session";
function PixCheckout(props:PixViewProps){
 const {isAsaas,context,copyStatus,title,code,titleId,codeId,state,payment,qr,ended,paid,expired,seconds,canCopy,amount,copy,heading,description}=usePixViewState(props);
 const challenge:ReactNode=state?.challenge&&state.publicKey&&!ended?<CardChallengeBrick challenge={state.challenge} publicKey={state.publicKey}/>:null;
 return <section className={context==="storefront"?"pm-bag-order pm-pix-checkout":"pm-pix-checkout"} data-bag-parts={context==="storefront"?"pm-bag-order pm-pix-checkout":"pm-pix-checkout"} data-context={context} aria-labelledby={isAsaas?titleId:undefined} aria-label={isAsaas?undefined:"Pagamento seguro"}>
   <header className="pm-pix-checkout-header" data-bag-parts="pm-pix-checkout-header">
    <span className="pm-pix-checkout-icon" data-bag-parts="pm-pix-checkout-icon">{paid?<CheckCircle2 size={24} aria-hidden="true"/>:ended?<AlertCircle size={24} aria-hidden="true"/>:<QrCode size={21} aria-hidden="true"/>}</span>
    <div><h2 id={titleId} ref={title} tabIndex={-1}>{heading}</h2><p role="status">{description}</p></div>
    {props.provider==="Asaas"&&props.onClose&&<button type="button" className="pm-pix-close" data-bag-parts="pm-pix-close" aria-label="Fechar pagamento Pix" onClick={props.onClose}><X size={20} aria-hidden="true"/></button>}
   </header>
   <div className="pm-pix-checkout-body" data-bag-parts="pm-pix-checkout-body" data-qr={!!qr&&!ended}>
    {qr&&!ended&&<div className="pm-pix-qr" data-bag-parts="pm-pix-qr">{!expired?<img width={184} height={184} src={"data:image/png;base64,"+qr.encodedImage} alt={context==="subscription"?"QR Code Pix desta mensalidade":context==="topup"?"QR Code Pix da recarga":"QR Code Pix do seu pedido"}/>:<Clock3 size={36} aria-hidden="true"/>}</div>}
    <div className="pm-pix-checkout-details" data-bag-parts="pm-pix-checkout-details">
     {amount!==undefined&&<div className="pm-pix-total" data-bag-parts="pm-pix-total"><div><span>Total a pagar</span><strong>{money(amount)}</strong></div>{payment&&context==="subscription"&&<div><span>Vencimento da mensalidade</span><strong>{shortDate(payment.dueOn)}</strong></div>}</div>}
     {state?.orderId&&<p>Pedido {state.orderId.slice(0,8).toUpperCase()}</p>}
     {challenge}
     {canCopy&&qr&&<>
      {isAsaas&&<p>Abra o app do seu banco e escaneie o QR Code ou use o Pix Copia e Cola.</p>}
      <label htmlFor={codeId}>Pix Copia e Cola</label>
      <div className="pm-pix-copy" data-bag-parts="pm-pix-copy">
       <input ref={code} id={codeId} readOnly value={qr.payload} onFocus={e=>e.currentTarget.select()}/>
       <RippleButton type="button" data-layout-control="premium-masculino" data-control-kind="button" data-variant="primary" className="pm-vt-button" data-bag-parts="pm-vt-button" onClick={()=>void copy()}>{copyStatus==="copied"?<Check size={17} aria-hidden="true"/>:<Clipboard size={17} aria-hidden="true"/>}{copyStatus==="copied"?"Código copiado":"Copiar código Pix"}</RippleButton>
      </div>
      {copyStatus==="manual"&&<p role="status">Código selecionado. Copie pelo menu do seu dispositivo.</p>}
      {copyStatus==="copied"&&<p role="status">Código Pix copiado.</p>}
      {context==="storefront"&&<p>Válido por {Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</p>}
     </>}
     {props.provider==="Asaas"&&(expired||context==="topup")&&<RippleButton type="button" data-layout-control="premium-masculino" data-control-kind="button" data-variant="primary" className="pm-vt-button" data-bag-parts="pm-vt-button" disabled={props.busy} onClick={props.onRefresh}>{expired?"Atualizar código Pix":props.busy?"Consultando…":"Verificar pagamento"}</RippleButton>}
     {props.provider==="Mercado Pago"&&!ended&&<p className="pm-pix-wait" data-bag-parts="pm-pix-wait" role="status"><LoaderCircle size={18} className="pm-checkout-spin" data-bag-parts="pm-checkout-spin" aria-hidden="true"/>{qr?"Verificando pagamento automaticamente…":"Preparando ou recuperando seu pagamento…"}</p>}
     {props.provider==="Mercado Pago"&&props.problem&&!ended&&<p className="pm-pix-problem" data-bag-parts="pm-pix-problem" role="alert">{props.problem}</p>}
     {props.provider==="Mercado Pago"&&ended&&<RippleButton type="button" data-layout-control="premium-masculino" data-control-kind="button" data-variant="primary" className="pm-vt-button" data-bag-parts="pm-vt-button" onClick={()=>props.onFinish(paid)}>{paid?"Continuar comprando":"Voltar à sacola"}</RippleButton>}
    </div>
   </div>
   <footer className="pm-pix-checkout-footer" data-bag-parts="pm-pix-checkout-footer">
    <span><LockKeyhole size={16} aria-hidden="true"/> Pagamento processado pelo {props.provider}{isAsaas?"": "."}</span>
    {isAsaas&&<span><BadgeCheck size={17} aria-hidden="true"/>{expired?"Código expirado":context==="topup"?"Saldo creditado somente após confirmação do Asaas.":"Aguardando confirmação automática"}</span>}
   </footer>
 </section>;
}


export function EmbeddedPixCheckout({slug,session,onFinish}:{slug:string;session:PixSession;onFinish:(paid:boolean)=>void}){
 const {state,problem}=useEmbeddedPixState(slug,session);
 return <PixCheckout provider="Mercado Pago" state={state} problem={problem} onFinish={onFinish}/>;
}
