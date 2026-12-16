import {Clipboard,Check,ShieldCheck,Clock3} from "lucide-react";
import {Card,Button,Field,Input,InlineNotice} from "../../ui";
import {usePixViewState,type PixViewProps} from "../storefront-checkout/pix-state";
import {money,shortDate} from "./contracts";
/** Uses the same provider state and copy/expiry behavior as public Pix; only presentation differs. */
export function MerchantPix(props:Extract<PixViewProps,{provider:"Asaas"}>){
 const {context,copyStatus,title,code,titleId,codeId,qr,expired,canCopy,copy,heading,description}=usePixViewState(props);
 return <Card><div className="pt-feature-toolbar"><h2 id={titleId} ref={title} tabIndex={-1}>{heading}</h2>{props.onClose&&<Button onClick={props.onClose}>Fechar Pix</Button>}</div>
 <p role="status" className="ui-muted">{description}</p>
 <div className="pt-account-summary"><div><span>Total a pagar</span><strong>{money(props.payment.amountCents)}</strong></div>{context==="subscription"&&<div><span>Vencimento</span><strong>{shortDate(props.payment.dueOn)}</strong></div>}</div>
 {qr&&!expired&&<img className="pt-payment-qr" width={184} height={184} src={"data:image/png;base64,"+qr.encodedImage} alt={context==="topup"?"QR Code Pix da recarga":"QR Code Pix da mensalidade"}/>}
 {canCopy&&qr&&<><Field label="Pix Copia e Cola"><Input id={codeId} ref={code} readOnly value={qr.payload} onFocus={event=>event.currentTarget.select()}/></Field><Button variant="primary" onClick={()=>void copy()}>{copyStatus==="copied"?<Check aria-hidden="true"/>:<Clipboard aria-hidden="true"/>}{copyStatus==="copied"?"Código copiado":"Copiar código Pix"}</Button>{copyStatus==="manual"&&<InlineNotice>O código está selecionado. Copie pelo menu do dispositivo.</InlineNotice>}{copyStatus==="copied"&&<p role="status">Código Pix copiado.</p>}</>}
 {expired&&<InlineNotice tone="warning"><Clock3 aria-hidden="true"/>Código expirado. Consulte a cobrança para atualizar.</InlineNotice>}
 {(expired||context==="topup")&&<Button disabled={props.busy} busy={props.busy} onClick={props.onRefresh}>{expired?"Atualizar código Pix":"Verificar pagamento"}</Button>}
 <p className="ui-muted"><ShieldCheck aria-hidden="true"/> Processado pelo Asaas. Confirmação somente após o pagamento verificado.</p></Card>;
}
