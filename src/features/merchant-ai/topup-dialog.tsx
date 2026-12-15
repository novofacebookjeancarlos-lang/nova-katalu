import {ActionButton} from "../../ui/vitrina/primitives";
import * as Dialog from "@radix-ui/react-dialog";
import {useState,useRef,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {X,Wallet,CheckCircle2,ShieldCheck} from "lucide-react";
import {aiRequest} from "./client";
import {centsBRL,formatCredits,type WorkspaceState} from "./contracts";
import type {PixPayment} from "../commercial-core/pix-payment";
import {PixCheckout} from "../commercial-ui/pix-checkout";
import "./wallet.css";
type Payment={id:string;amount_cents:number;state:string;pix:PixPayment|null};
export function TopupDialog({db,shop,data,onRefresh,disabled}:{db:SupabaseClient;shop:string;data:WorkspaceState|undefined;onRefresh:()=>Promise<void>;disabled:boolean}){
 const [open,setOpen]=useState(false),[value,setValue]=useState("20.00"),[payment,setPayment]=useState<Payment>(),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const inFlight=useRef(false);
 const [operation,setOperation]=useState<"start"|"check">();
 const minimum=data?.minimum_topup_cents??990;
 const cents=Math.round(Number(value.replace(",","."))*100);
 const pending=data?.pending_topup;
 const valid=Number.isSafeInteger(cents)&&cents>=minimum&&cents<=100000&&/^\d{1,4}(?:[.,]\d{1,2})?$/.test(value);
 const available=!!data?.topups_enabled&&!data.wallet_blocked;
 async function run(body:object){
  if(inFlight.current)return;
  inFlight.current=true;setOperation("op" in body&&body.op==="topup_status"?"check":"start");setBusy(true);setError("");
  try{const result=await aiRequest<Payment>(db,body);setPayment(result);if(result.state==="received"||result.state==="review"||result.state==="canceled")await onRefresh();}
  catch(e){setError(e instanceof Error?e.message:"Recarga indisponível.");await onRefresh();}
  finally{setBusy(false);inFlight.current=false;}
 }
 const start=(e:FormEvent)=>{e.preventDefault();if(available&&(pending||valid))void run({op:"topup_start",shop,cents:pending?.amount_cents??cents});};
 const check=()=>{const id=payment?.id??pending?.id;if(id)void run({op:"topup_status",shop,id});};
 const canPay=payment?.pix&&payment.state==="pending";
 return <Dialog.Root open={open} onOpenChange={next=>{if(!busy){setOpen(next);if(next){setPayment(undefined);setError("");setValue(pending?(pending.amount_cents/100).toFixed(2):"20.00");}}}}>
  <Dialog.Trigger asChild><button type="button" className="ai-wallet-trigger" disabled={disabled}><Wallet size={19} aria-hidden="true"/><span><small>Saldo de IA</small><strong>{data?formatCredits(data.balance_credits??data.balance_cents*10):"—"}</strong></span><span className="ai-wallet-plus">＋</span></button></Dialog.Trigger>
  <Dialog.Portal><Dialog.Overlay className="ai-wallet-overlay"/><Dialog.Content className="ai-wallet-dialog" onEscapeKeyDown={e=>{if(busy)e.preventDefault();}} onPointerDownOutside={e=>{if(busy)e.preventDefault();}}>
   <header><div><Dialog.Title>Recarregar créditos</Dialog.Title><Dialog.Description>Pagamento Pix avulso. Não altera sua mensalidade.</Dialog.Description></div><Dialog.Close asChild><button type="button" disabled={busy} aria-label="Fechar recarga"><X size={22}/></button></Dialog.Close></header>
   <div className="ai-wallet-summary"><span>Créditos comprados disponíveis</span><strong>{formatCredits(data?.balance_credits??(data?.balance_cents??0)*10)}</strong>{data?.wallet_blocked&&<p role="alert">Saldo bloqueado para conciliação. Entre em contato com o suporte.</p>}</div>
   {error&&<p className="ai-wallet-error" role="alert">{error}</p>}
   {payment?.state==="received"?<div className="ai-wallet-success" role="status"><CheckCircle2 size={27}/><strong>Pagamento confirmado</strong><p>{formatCredits(payment.amount_cents*10)} adicionados à sua carteira.</p><Dialog.Close asChild><button type="button">Concluir</button></Dialog.Close></div>:
   payment?.state==="review"?<p role="alert">Recarga em revisão. Não realize um novo pagamento.</p>:
   payment?.state==="canceled"?<p role="status">Cobrança cancelada. Feche esta janela antes de iniciar outra.</p>:
   payment&&canPay?<PixCheckout provider="Asaas" context="topup" payment={payment.pix!} busy={busy} onRefresh={check}/>: 
   payment?<div className="ai-wallet-payment"><p>A cobrança está pendente ou em conciliação. Não pague novamente se já enviou o Pix.</p><ActionButton type="button" variant="secondary" busy={busy&&operation==="check"} disabled={busy} feedback={{busyLabel:"Consultando…"}} onClick={check}>Consultar pagamento</ActionButton>{payment.state==="creating"&&available&&<ActionButton type="button" busy={busy&&operation==="start"} disabled={busy} feedback={{busyLabel:"Recuperando…"}} onClick={()=>void run({op:"topup_start",shop,cents:payment.amount_cents})}>Recuperar cobrança existente</ActionButton>}</div>:
   pending?<form onSubmit={start}><p>Você tem uma recarga pendente de {centsBRL(pending.amount_cents)}. Recupere esta cobrança em vez de criar outra.</p><ActionButton type="submit" busy={busy&&operation==="start"} disabled={!available||busy} feedback={{busyLabel:"Recuperando…"}}>Recuperar Pix existente</ActionButton><ActionButton type="button" variant="secondary" busy={busy&&operation==="check"} disabled={busy} feedback={{busyLabel:"Verificando…"}} onClick={check}>Verificar pagamento</ActionButton></form>:
   !available?<p>As recargas ainda não estão liberadas para esta loja.</p>:<form onSubmit={start}><label htmlFor="ai-topup-value">Valor da recarga (R$)</label><input id="ai-topup-value" inputMode="decimal" value={value} onChange={e=>setValue(e.target.value)} required/><small>Valor mínimo: {centsBRL(minimum)}. R$ 10 em recarga equivalem a 1.200 créditos.</small>{valid&&<p role="status">Você recebe <strong>{formatCredits(cents*10)}</strong>.</p>}<div className="ai-wallet-presets">{[minimum,2000,5000,10000].filter((v,i,a)=>v>=minimum&&a.indexOf(v)===i).map(v=><button type="button" key={v} aria-pressed={cents===v} onClick={()=>setValue((v/100).toFixed(2))}>{centsBRL(v)}</button>)}</div><ActionButton type="submit" busy={busy&&operation==="start"} disabled={!valid||busy} feedback={{busyLabel:"Gerando Pix…"}}>{"Gerar Pix de "+(valid?centsBRL(cents):"recarga")}</ActionButton></form>}
   <footer><ShieldCheck size={16}/> Asaas · Créditos separados da mensalidade.</footer>
  </Dialog.Content></Dialog.Portal>
 </Dialog.Root>;
}
