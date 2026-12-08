import type {SupabaseClient} from "@supabase/supabase-js";
import type {VerifiedControlSession} from "./admin-session.server";
import type {AccountOperation} from "./accounts-contracts";
import {adminDb,asaas,asaasEnvironment} from "../../lib/asaas.server.ts";
import {accountContext} from "../platform-subscription/billing-durable-queue.server.ts";
import {enqueueObservationIfDurable} from "../platform-subscription/billing-observation.server.ts";
import {auditAccountOutcome} from "./audit-outcome.server";
import {sandboxPaymentEnabled,verifySandboxPayment,sandboxConfirmPath,type SandboxIdentity} from "./sandbox-payment-policy.ts";
import {controlReply as reply} from "./response.server";

/** Existing Control MFA boundary has already verified the live session.
 * No production credential, project, arbitrary amount or status is accepted. */
export async function controlSandboxPayment(scoped:SupabaseClient,session:VerifiedControlSession,op:Extract<AccountOperation,{op:"sandbox_status"|"sandbox_confirm"}>){
 const enabled=sandboxPaymentEnabled(process.env,import.meta.env.VITE_SUPABASE_URL);
 if(!enabled)return op.op==="sandbox_status"?reply({enabled:false}):reply({message:"Simulação bloqueada. Use o Control do ambiente Sandbox isolado."},403);
 const db=adminDb();
 if(asaasEnvironment()!=="sandbox")return reply({message:"Ambiente incompatível."},403);
 try{await accountContext(db,"sandbox",op.op==="sandbox_confirm");}
 catch{return op.op==="sandbox_status"?reply({enabled:false}):reply({message:"Conta Sandbox não verificada."},503);}
 if(op.op==="sandbox_status")return reply({enabled:true});
 const identity=await scoped.rpc("billing_control_payment_identity",{p_payment:op.payment});
 const local=identity.data as SandboxIdentity|null;
 if(identity.error||!local||local.environment!=="sandbox"||local.amountCents!==op.expectedAmountCents)
  return reply({message:"Cobrança Pix Sandbox não localizada ou valor divergente."},409);
 const read=()=>asaas<unknown>("/payments/"+encodeURIComponent(op.payment));
 const reason="Sandbox confirmar "+op.payment+" — "+op.reason;
 try{verifySandboxPayment(await read(),op.payment,local,op.expectedAmountCents);}
 catch{return reply({message:"Não foi possível comprovar a cobrança de teste."},409);}
 // Existing audited and rate-limited Control admission BEFORE any remote mutation.
 const audit=await scoped.rpc("billing_control_request_observation",{p_payment:op.payment,p_reason:reason});
 if(audit.error||typeof audit.data!=="string")return reply({message:"Auditoria ou conciliação indisponível. Nenhuma simulação solicitada."},503);
 let outcome:"completed"|"failed"="failed";
 try{
  // Refresh after admission. Already confirmed payments are observation-only.
  let observed=verifySandboxPayment(await read(),op.payment,local,op.expectedAmountCents);
  if(observed.status==="PENDING"||observed.status==="OVERDUE"){
   const live=await scoped.rpc("control_verified_admin_session");
   if(live.error||live.data!==true)throw Error("SANDBOX_ADMIN_SESSION");
   await asaas<unknown>(sandboxConfirmPath(op.payment),{method:"POST"});
   observed=verifySandboxPayment(await read(),op.payment,local,op.expectedAmountCents);
  }
  if(!["RECEIVED","CONFIRMED"].includes(observed.status))throw Error("SANDBOX_UNCONFIRMED");
  // Only a new provider GET through the existing fenced queue can grant rights.
  await enqueueObservationIfDurable(db,"sandbox",op.payment);
  outcome="completed";
  const final=await auditAccountOutcome(db,session,{target:local.storeId,operation:"reconcile_payment",reason,outcome});
  if(final.error)return reply({message:"Resultado da simulação não registrado na auditoria final. Consulte o Asaas e a fila; não repita automaticamente."},503);
  return reply({status:observed.status,reconciliation:"queued",environment:"sandbox"},202);
 }catch{
  // Supabase RPC returns a thenable PostgrestFilterBuilder, not a Promise.
  // Await it and check both the returned error and a rejected transport.
  try{
   const final=await auditAccountOutcome(db,session,{target:local.storeId,operation:"reconcile_payment",reason,outcome});
   if(final.error)return reply({message:"Auditoria final indisponível. Consulte o Asaas Sandbox e a fila antes de repetir."},503);
  }catch{
   return reply({message:"Auditoria final indisponível. Consulte o Asaas Sandbox e a fila antes de repetir."},503);
  }
  return reply({message:"Resultado da simulação não confirmado. Consulte o Asaas Sandbox e a conciliação antes de repetir."},409);
 }
}
