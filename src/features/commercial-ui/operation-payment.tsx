import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {useActionLock} from "../../ui/vitrina/primitives";
import {UiIsland,Button as ActionButton,InlineNotice as InlineStatus,Card as Panel,Field,Input} from "../../ui";
import {payment,commercialError} from "./client";
import {money,shortDate} from "./contracts";
import {MerchantPix} from "./merchant-pix";
import type {PixPayment} from "../commercial-core/pix-payment";
export function OperationPayment({db,operationId,initial,onRefresh,prepared=false}:{db:SupabaseClient;operationId:string;initial:boolean;onRefresh:()=>void;prepared?:boolean}){
 const [name,setName]=useState(""),[doc,setDoc]=useState(""),[busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[pix,setPix]=useState<PixPayment|null>(null);
 const lock=useActionLock();const [operation,setOperation]=useState<"create"|"check">();
 async function run(create:boolean){
  if(busy||!lock.acquire())return;setOperation(create?"create":"check");setBusy(true);setNotice("");
  try{const result=await payment(db,operationId,create,create&&initial&&!prepared?{billingName:name,cpfCnpj:doc}:undefined);setPix(result.pix);
   setNotice(result.state==="scheduled"?"Alteração registrada para a renovação.":result.state==="confirmed"?"Cobrança verificada. Consulte os direitos vigentes.":result.pix?"Aguardando confirmação financeira.":"Operação em conciliação. Consulte novamente sem criar outro contrato.");
   if(result.state==="confirmed")onRefresh();
  }catch(e){setNotice(commercialError(e));}finally{lock.release();setBusy(false);}
 }
 return <UiIsland><Panel title={initial&&!prepared?"Dados de cobrança":"Pagamento"} description={prepared?"Seu teste terminou. Consulte ou gere o Pix da primeira mensalidade para manter o acesso.":initial?"Preencha os dados do titular para gerar seu Pix. Sua assinatura será ativada após a confirmação do pagamento.":"Consulte ou gere o Pix correspondente à sua solicitação."}>
  {initial&&!prepared&&<div className="pt-form-grid"><Field label="Nome completo ou razão social"><Input name="billingName" value={name} maxLength={120} autoComplete="name" onChange={e=>setName(e.target.value)}/></Field><Field label="CPF ou CNPJ"><Input name="cpfCnpj" inputMode="numeric" autoComplete="off" value={doc} maxLength={18} onChange={e=>setDoc(e.target.value)}/></Field></div>}
  <div className="pt-workspace-actions"><ActionButton variant="primary" busy={busy&&operation==="create"} feedback={{busyLabel:"Preparando Pix…"}} disabled={busy||initial&&!prepared&&(name.trim().length<3||![11,14].includes(doc.replace(/\D/g,"").length))} onClick={()=>void run(true)}>{prepared?"Gerar ou recuperar Pix":"Gerar código Pix"}</ActionButton><ActionButton variant="secondary" busy={busy&&operation==="check"} disabled={busy} feedback={{busyLabel:"Consultando…"}} onClick={()=>void run(false)}>Consultar pagamento</ActionButton></div>
  {notice&&<InlineStatus tone="info">{notice}</InlineStatus>}
  {pix&&<><p>Valor verificado: {money(pix.amountCents)} · Vencimento: {shortDate(pix.dueOn)}</p><MerchantPix provider="Asaas" payment={pix} busy={busy} onRefresh={()=>void run(false)} onClose={()=>setPix(null)}/></>}
 </Panel></UiIsland>;
}
