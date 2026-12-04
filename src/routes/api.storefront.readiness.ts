import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { checkoutDiagnostic } from "../features/storefront-checkout/availability.server";

const reply=(status:number,message:string)=>Response.json({message},{
  status,headers:{"Cache-Control":"private, no-store"},
});

/** Only a confirmed store owner may inspect the reasons checkout cannot be used. */
export const Route=createFileRoute("/api/storefront/readiness")({
  server:{handlers:{GET:async({request})=>{
    const authorization=request.headers.get("authorization");
    const token=authorization?.match(/^Bearer (\S+)$/)?.[1];
    if(!token)return reply(401,"Entre na sua conta para conferir o checkout.");
    const storeId=new URL(request.url).searchParams.get("storeId")??"";
    if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(storeId))
      return reply(400,"Loja inválida.");
    try{
      const db=adminDb();
      const {data:auth,error:authError}=await db.auth.getUser(token);
      if(authError||!auth.user)return reply(401,"Sessão inválida.");
      const {data:store,error}=await db.from("stores")
        .select("id,published,sales_mode,suspended_at")
        .eq("id",storeId).eq("owner_id",auth.user.id).maybeSingle();
      if(error||!store)return reply(403,"Esta loja não pertence à sua conta.");
      const state=await checkoutDiagnostic(db,store);
      return Response.json(state,{headers:{"Cache-Control":"private, no-store"}});
    }catch{
      return reply(503,"Não foi possível conferir a disponibilidade. Tente novamente.");
    }
  }}},
});
