import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,InlineStatus,Panel} from "../../ui/vitrina/primitives";
import {payment,commercialError} from "./client";
import {money,shortDate} from "./contracts";
import {PixCheckout} from "../platform-subscription/pix-checkout";
import type {PixPayment} from "../platform-subscription/pix-payment";
export function OperationPayment({db,operationId,initial,onRefresh}:{db:SupabaseClient;operationId:string;initial:boolean;onRefresh:()=>void}){
 const [name,setName]=useState(""),[doc,setDoc]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[pix,setPix]=useState<PixPayment|null>(null);
 async function run(create:boolean){
  if(busy)return;setBusy(true);setNotice("");
  try{const result=await payment(db,operationId,create,create&&initial?{billingName:name,cpfCnpj:doc}:undefined);setPix(result.pix);
   setNotice(result.state==="scheduled"?"Alteração registrada para a renovação.":result.state==="confirmed"?"Cobrança verificada. Consulte os direitos vigentes.":result.pix?"Aguardando confirmação financeira.":"Operação em conciliação. Consulte novamente sem criar outro contrato.");
   if(result.state==="confirmed")onRefresh();
  }catch(e){setNotice(commercialError(e));}finally{setBusy(false);}
 }
 return <Panel title="Pagamento da operação" description="O financeiro confirma o valor e o vínculo; o Pix não concede acesso por si só.">
  {initial&&<div className="form-grid"><label>Nome para faturamento<input value={name} maxLength={120} autoComplete="name" onChange={e=>setName(e.target.value)}/></label><label>CPF ou CNPJ<input inputMode="numeric" value={doc} maxLength={18} onChange={e=>setDoc(e.target.value)}/></label></div>}
  <div className="commercial-action-bar"><ActionButton busy={busy} disabled={initial&&(name.trim().length<3||![11,14].includes(doc.replace(/\D/g,"").length))} onClick={()=>void run(true)}>Gerar Pix da operação</ActionButton><ActionButton variant="secondary" disabled={busy} onClick={()=>void run(false)}>Consultar cobrança existente</ActionButton></div>
  {notice&&<InlineStatus tone="info">{notice}</InlineStatus>}
  {pix&&<><p>Valor verificado: {money(pix.amountCents)} · Vencimento: {shortDate(pix.dueOn)}</p><PixCheckout payment={pix} busy={busy} onRefresh={()=>void run(false)} onClose={()=>setPix(null)}/></>}
 </Panel>;
}
