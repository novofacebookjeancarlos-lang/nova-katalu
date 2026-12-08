import {publicDb} from "../../lib/supabase";
import {accountOperation} from "./accounts-contracts";
import {advancedOperation} from "./operations-contracts";
import {advancedControl} from "./operations.server";
import {verifyControlSession} from "./admin-session.server";
import {controlSandboxPayment} from "./sandbox-payment.server.ts";
import {controlPayment} from "./payment-administration.server";
import {mutateAccount} from "./account-mutations.server";
import {controlReply as reply} from "./response.server";
export async function controlAccounts(request:Request){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return reply({message:"Entre no Control novamente."},401);
 const scoped=publicDb(token);
 if(!scoped)return reply({message:"Banco indisponível."},503);
 try{
  const verified=await verifyControlSession(scoped,token);
  if(!verified.ok)return reply({message:"Acesso administrativo não autorizado."},verified.status);
  const body=await request.json().catch(()=>null);
  const advanced=advancedOperation.safeParse(body);
  if(advanced.success)return await advancedControl(scoped,verified.session,advanced.data);
  const input=accountOperation.safeParse(body);
  if(!input.success)return reply({message:"Confira os dados, o motivo e a senha mínima de 12 caracteres."},400);
  const op=input.data;
  if(op.op==="sandbox_status"||op.op==="sandbox_confirm")return await controlSandboxPayment(scoped,verified.session,op);
  if(op.op==="payment"||op.op==="reconcile_payment")return await controlPayment(scoped,verified.session,op);
  return await mutateAccount(scoped,verified.session,op);
 }catch{return reply({message:"Serviço administrativo indisponível. Tente novamente."},503);}
}
