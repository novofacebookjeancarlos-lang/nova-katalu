import {useEffect,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {ActionButton,InlineStatus,Panel} from "../../ui/vitrina/primitives";
import {runAccountOperation} from "./accounts-client";
import {money} from "../../lib/brand";
type Payment={status:string;value:number;billingType?:string};
export function SandboxPaymentPanel({db}:{db:SupabaseClient}){
 const [enabled,setEnabled]=useState<boolean|null>(null),[id,setId]=useState(""),[reason,setReason]=useState("");
 const [payment,setPayment]=useState<Payment|null>(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState(false),[confirmed,setConfirmed]=useState(false);
 useEffect(()=>{let active=true;void runAccountOperation(db,{op:"sandbox_status"}).then(r=>{if(active)setEnabled(r.enabled===true);}).catch(()=>{if(active)setEnabled(false);});return()=>{active=false;};},[db]);
 async function lookup(){setBusy(true);setMessage("");setError(false);setPayment(null);setConfirmed(false);try{const r=await runAccountOperation(db,{op:"payment",payment:id});if(r.payment?.billingType!=="PIX")throw Error("Somente cobranças Pix canônicas podem ser simuladas.");setPayment(r.payment);}catch(e){setError(true);setMessage(e instanceof Error?e.message:"Consulta indisponível.");}finally{setBusy(false);}}
 async function confirm(){if(!payment||!confirmed||busy)return;setBusy(true);setMessage("");setError(false);try{await runAccountOperation(db,{op:"sandbox_confirm",payment:id,reason,confirmed:true,expectedAmountCents:Math.round(payment.value*100)});setMessage("Confirmação observada no Asaas Sandbox. Conciliação enfileirada; aguarde o processamento dos direitos.");setPayment(null);}catch(e){setError(true);setMessage(e instanceof Error?e.message:"Resultado não confirmado.");setPayment(null);}finally{setBusy(false);setConfirmed(false);}}
 return <Panel title="Teste de pagamento — Asaas Sandbox" description="Confirme uma cobrança Pix de teste sem movimentar dinheiro real.">
  {enabled===null?<p role="status">Verificando ambiente de teste…</p>:!enabled?<InlineStatus tone="warning">Simulador desativado neste ambiente. Acesse o Control de homologação com banco e conta Asaas Sandbox exclusivos. A produção nunca recebe confirmações simuladas.</InlineStatus>:<>
   <InlineStatus tone="info">Ambiente Sandbox isolado. Gere uma cobrança Pix no checkout da loja de teste e copie o ID da cobrança Asaas.</InlineStatus>
   <label className="vt-field">ID da cobrança<input value={id} maxLength={149} placeholder="pay_..." disabled={busy} onChange={e=>{setId(e.target.value.trim());setPayment(null);setConfirmed(false);setMessage("");}}/></label>
   <ActionButton variant="secondary" disabled={busy||!/^pay_[a-zA-Z0-9_]{1,145}$/.test(id)} onClick={()=>void lookup()}>Consultar cobrança de teste</ActionButton>
   {payment&&<><p>Valor simulado: <strong>{money(Math.round(payment.value*100))}</strong> · Custo real: R$ 0,00.</p><p>Situação no Asaas: {payment.status==="PENDING"?"Pendente":payment.status==="OVERDUE"?"Vencida":["RECEIVED","CONFIRMED"].includes(payment.status)?"Confirmada":"Em revisão"}</p>
    <label className="vt-field">Motivo do teste<textarea value={reason} minLength={8} maxLength={100} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
    <label><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> Confirmo que esta é uma cobrança de teste.</label>
    <ActionButton busy={busy} disabled={!confirmed||reason.trim().length<8||!["PENDING","OVERDUE","RECEIVED","CONFIRMED"].includes(payment.status)} onClick={()=>void confirm()}>Simular pagamento Pix</ActionButton></>}
   {message&&<InlineStatus tone={error?"danger":"info"}>{message}</InlineStatus>}
  </>}
 </Panel>;
}
