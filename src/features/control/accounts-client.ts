import type {SupabaseClient} from "@supabase/supabase-js";
import type {AccountOperation} from "./accounts-contracts";
import type {AdvancedOperation} from "./operations-contracts";
export async function runAccountOperation(db:SupabaseClient,op:AccountOperation|AdvancedOperation){
 const {data}=await db.auth.getSession();
 if(!data.session)throw Error("Entre novamente no Control.");
 const response=await fetch("/api/control/accounts",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+data.session.access_token},body:JSON.stringify(op),cache:"no-store"});
 const result=await response.json().catch(()=>({message:"Serviço indisponível."}));
 if(!response.ok)throw Error(result.message||"Não foi possível concluir a operação.");
 return result;
}
