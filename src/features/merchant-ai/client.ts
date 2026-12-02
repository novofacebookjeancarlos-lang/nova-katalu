import type {SupabaseClient} from "@supabase/supabase-js";
export async function aiToken(db:SupabaseClient){
 const {data,error}=await db.auth.getSession();
 if(error||!data.session)throw Error("Entre novamente para usar a IA.");
 return data.session.access_token;
}
export async function aiRequest<T>(db:SupabaseClient,body:object):Promise<T>{
 const response=await fetch("/api/ai",{method:"POST",headers:{Authorization:"Bearer "+await aiToken(db),"Content-Type":"application/json"},body:JSON.stringify(body)});
 const data=await response.json().catch(()=>null);
 if(!response.ok)throw Error(typeof data?.message==="string"?data.message:"Não foi possível consultar a IA.");
 return data as T;
}
