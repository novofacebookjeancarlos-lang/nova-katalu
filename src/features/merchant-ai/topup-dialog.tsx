import { useActionNotification,ActionFeedback } from "../../ui/vitrina/action-feedback";
import * as Dialog from "@radix-ui/react-dialog";
import {useState,useRef,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {X,Wallet,Copy,CheckCircle2,RefreshCw,ShieldCheck} from "lucide-react";
import {aiRequest} from "./client";
import {centsBRL,formatCredits,type WorkspaceState} from "./contracts";
import {pixExpiresAt,type PixPayment} from "../platform-subscription/pix-payment";
import "./wallet.css";
type Payment={id:string;amount_cents:number;state:string;pix:PixPayment|null};
export function TopupDialog({db,shop,data,onRefresh,disabled}:{db:SupabaseClient;shop:string;data:WorkspaceState|undefined;onRefresh:()=>Promise<void>;disabled:boolean}){
 const toast=useActionNotification();
 const [open,setOpen]=useState(false),[value,setValue]=useState("20.00"),[payment,setPayment]=useState<Payment>(),[error,setError]=useState(""),[busy,setBusy]=useState(false),[copied,setCopied]=useState(false);
 const inFlight=useRef(false),code=useRef<HTMLInputElement>(null);
 const minimum=data?.minimum_topup_cents??990;
 const cents=Math.round(Number(value.replace(",","."))*100);
 const pending=data?.pending_topup;
 const valid=Number.isSafeInteger(cents)&&cents>=minimum&&cents<=100000&&/^\d{1,4}(?:[.,]\d{1,2})?$/.test(value);
 const available=!!data?.topups_enabled&&!data.wallet_blocked;
 async function run(body:object){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setError("");setCopied(false);
  try{const result=await aiRequest<Payment>(db,body);setPayment(result);if(result.state==="received")toast("success","Pagamento confirmado. Confira os créditos na carteira.");else if(result.state==="review")toast("info","Recarga em revisão. Não realize outro pagamento.");else if(result.state==="canceled")toast("info","Cobrança cancelada.");if(result.state==="received"||result.state==="review"||result.state==="canceled")await onRefresh();}
  catch(e){setError(e instanceof Error?e.message:"Recarga indisponível.");await onRefresh();}
  finally{setBusy(false);inFlight.current=false;}
 }
 const start=(e:FormEvent)=>{e.preventDefault();if(available&&(pending||valid))void run({op:"topup_start",shop,cents:pending?.amount_cents??cents});};
 const check=()=>{const id=payment?.id??pending?.id;if(id)void run({op:"topup_status",shop,id});};
 const canPay=payment?.pix&&pixExpiresAt(payment.pix.expirationDate)>Date.now()&&payment.state==="pending";
 return <Dialog.Root open={open} onOpenChange={next=>{if(!busy){setOpen(next);if(next){setPayment(undefined);setError("");setValue(pending?(pending.amount_cents/100).toFixed(2):"20.00");}}}}>
  <Dialog.Trigger asChild><button type="button" className="ai-wallet-trigger" disabled={disabled}><Wallet size={19} aria-hidden="true"/><span><small>Saldo de IA</small><strong>{data?formatCredits(data.balance_credits??data.balance_cents*10):"—"}</strong></span><span className="ai-wallet-plus">＋</span></button></Dialog.Trigger>
  <Dialog.Portal><Dialog.Overlay className="ai-wallet-overlay"/><Dialog.Content className="ai-wallet-dialog" onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onPointerDownOutside={e=>{if(busy)e.preventDefault();}}>
   <header><div><Dialog.Title>Recarregar créditos</Dialog.Title><Dialog.Description>Pagamento Pix avulso. Não altera sua mensalidade.</Dialog.Description></div><Dialog.Close asChild><button type="button" disabled={busy} aria-label="Fechar recarga"><X size={22}/></button></Dialog.Close></header>
   <div className="ai-wallet-summary"><span>Créditos comprados disponíveis</span><strong>{formatCredits(data?.balance_credits??(data?.balance_cents??0)*10)}</strong>{data?.wallet_blocked&&<p role="alert">Saldo bloqueado para conciliação. Entre em contato com o suporte.</p>}</div>
   <ActionFeedback kind="error" className="ai-wallet-error" message={error}/>
   {payment?.state==="received"?<div className="ai-wallet-success" role="status"><CheckCircle2 size={27}/><strong>Pagamento confirmado</strong><p>{formatCredits(payment.amount_cents*10)} adicionados à sua carteira.</p><Dialog.Close asChild><button type="button">Concluir</button></Dialog.Close></div>:
   payment?.state==="review"?<p role="alert">Recarga em revisão. Não realize um novo pagamento.</p>:
   payment?.state==="canceled"?<p role="status">Cobrança cancelada. Feche esta janela antes de iniciar outra.</p>:
   payment&&canPay?<div className="ai-wallet-payment"><strong>{centsBRL(payment.amount_cents)}</strong><img width={184} height={184} alt="QR Code Pix da recarga" src={"data:image/png;base64,"+payment.pix!.encodedImage}/><label htmlFor="ai-pix-code">Pix Copia e Cola</label><input id="ai-pix-code" ref={code} readOnly value={payment.pix!.payload}/><button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(payment.pix!.payload);setCopied(true);}catch{code.current?.focus();code.current?.select();}}}><Copy size={16}/>{copied?"Copiado":"Copiar código Pix"}</button><button type="button" disabled={busy} onClick={check}><RefreshCw size={16}/>{busy?"Consultando…":"Verificar pagamento"}</button><p>O saldo é creditado somente após confirmação do Asaas.</p></div>:
   payment?<div className="ai-wallet-payment"><p>A cobrança está pendente ou em conciliação. Não pague novamente se já enviou o Pix.</p><button type="button" disabled={busy} onClick={check}>Consultar pagamento</button>{payment.state==="creating"&&available&&<button type="button" disabled={busy} onClick={()=>void run({op:"topup_start",shop,cents:payment.amount_cents})}>Recuperar cobrança existente</button>}</div>:
   pending?<form onSubmit={start}><p>Você tem uma recarga pendente de {centsBRL(pending.amount_cents)}. Recupere esta cobrança em vez de criar outra.</p><button type="submit" disabled={!available||busy}>{busy?"Recuperando…":"Recuperar Pix existente"}</button><button type="button" disabled={busy} onClick={check}>Verificar pagamento</button></form>:
   !available?<p>As recargas ainda não estão liberadas para esta loja.</p>:<form onSubmit={start}><label htmlFor="ai-topup-value">Valor da recarga (R$)</label><input id="ai-topup-value" inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} required/><small>Valor mínimo: {centsBRL(minimum)}. R$ 10 em recarga equivalem a 1.200 créditos.</small>{valid&&<p role="status">Você recebe <strong>{formatCredits(cents*10)}</strong>.</p>}<div className="ai-wallet-presets">{[minimum,2000,5000,10000].filter((v,i,a)=>v>=minimum&&a.indexOf(v)===i).map(v=><button type="button" key={v} aria-pressed={cents===v} onClick={()=>setValue((v/100).toFixed(2))}>{centsBRL(v)}</button>)}</div><button type="submit" disabled={!valid||busy}>{busy?"Gerando Pix…":"Gerar Pix de "+(valid?centsBRL(cents):"recarga")}</button></form>}
   <footer><ShieldCheck size={16}/> Asaas · Créditos separados da mensalidade.</footer>
  </Dialog.Content></Dialog.Portal>
 </Dialog.Root>;
}
