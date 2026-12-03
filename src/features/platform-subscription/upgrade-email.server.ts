import type {SupabaseClient} from "@supabase/supabase-js";
import {upgradeNotice,type UpgradeNotice} from "./upgrade-email-policy.ts";
export async function sendUpgradeEmails(db:SupabaseClient,environment:"sandbox"|"production"){
 if(process.env.KATALU_UPGRADE_EMAIL_ENABLED!=="true")return 0;
 const key=process.env.KATALU_RESEND_API_KEY,from=process.env.KATALU_TRANSACTIONAL_FROM;
 const testRecipient=process.env.UPGRADE_EMAIL_TEST_RECIPIENT;
 if(!key||!from||(environment==="sandbox"&&!testRecipient))throw Error("E-mail de upgrades não configurado.");
 let failures=0;
 for(let i=0;i<5;i++){
  const {data,error}=await db.rpc("claim_upgrade_email",{requested_environment:environment});
  if(error)throw error;if(!data)break;if(data.discarded)continue;
  const notice=data as UpgradeNotice&{id:string;email:string};
  try{
   const {subject,text}=upgradeNotice(notice);
   const response=await fetch("https://api.resend.com/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),
    headers:{Authorization:"Bearer "+key,"Content-Type":"application/json","Idempotency-Key":"katalu-upgrade/"+notice.id},
    body:JSON.stringify({from,to:[environment==="sandbox"?testRecipient:notice.email],subject:environment==="sandbox"?"[TESTE] "+subject:subject,text})});
   if(!response.ok){failures++;continue;}
   const sent=await response.json() as {id?:string};if(!sent.id){failures++;continue;}
   const saved=await db.from("upgrade_email_outbox").update({sent_at:new Date().toISOString(),provider_id:sent.id}).eq("id",notice.id).eq("environment",environment).is("sent_at",null);
   if(saved.error)throw saved.error;
  }catch{failures++;}
 }
 return failures;
}
