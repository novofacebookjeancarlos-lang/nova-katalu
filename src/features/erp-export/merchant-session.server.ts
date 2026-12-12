import { adminDb } from "../../lib/admin-db.server";
import {publicDb} from "../../lib/supabase";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server";

type Db = ReturnType<typeof adminDb>;
type MerchantSession =
  | {ok:true;db:Db;shop:string;actor:string}
  | {ok:false;status:401|403;message:string};

/** Single tenant and confirmed-email check for ERP exports and Bling operations. */
export async function merchantErpSession(request:Request):Promise<MerchantSession> {
  const bearer=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
  if(!bearer)return {ok:false,status:401,message:"Entre na conta."};
  const db=adminDb();
  const identity=await verifyMerchantIdentity(db,bearer);
  if(!identity)
    return {ok:false,status:401,message:"Entre na conta."};
  const {data:store,error:shopError}=await db.from("stores")
    .select("id").eq("owner_id",identity.actor).maybeSingle();
  if(shopError||!store||!await verifyMerchantOwner(db,publicDb(bearer),store.id,identity))return {ok:false,status:403,message:"Loja indisponível."};
  return {ok:true,db,shop:store.id,actor:identity.actor};
}
