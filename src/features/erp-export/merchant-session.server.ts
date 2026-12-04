import { adminDb } from "../../lib/asaas.server";

type Db = ReturnType<typeof adminDb>;
type MerchantSession =
  | {ok:true;db:Db;shop:string;actor:string}
  | {ok:false;status:401|403;message:string};

/** Single tenant and confirmed-email check for ERP exports and Bling operations. */
export async function merchantErpSession(request:Request):Promise<MerchantSession> {
  const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if(!bearer)return {ok:false,status:401,message:"Entre na conta."};
  const db=adminDb();
  const {data:auth,error}=await db.auth.getUser(bearer);
  if(error||!auth.user?.email_confirmed_at)
    return {ok:false,status:401,message:"Entre na conta."};
  const {data:store,error:shopError}=await db.from("stores")
    .select("id").eq("owner_id",auth.user.id).maybeSingle();
  if(shopError||!store)return {ok:false,status:403,message:"Loja indisponível."};
  return {ok:true,db,shop:store.id,actor:auth.user.id};
}
