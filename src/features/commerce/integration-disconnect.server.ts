import { adminDb } from "../../lib/admin-db.server";
import {integrationInput} from "./integration-input.server";
import {publicDb} from "../../lib/supabase";
import {verifyMerchantIdentity,verifyMerchantOwner} from "../security-foundation/merchant-owner-session.server";

export async function integrationDisconnect(request:Request){
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return Response.json({ message: "Entre novamente." }, { status: 401 });
    const db = adminDb();
    const payload=await integrationInput(request);
    if(!payload||payload.action!==undefined)return Response.json({message:"Integração inválida."},{status:400});
    const identity=await verifyMerchantIdentity(db,token);
    if(!identity)return Response.json({message:"Sessão inválida."},{status:401});
    if(!await verifyMerchantOwner(db,publicDb(token),payload.storeId,identity))return Response.json({message:"Loja ou sessão indisponível."},{status:403});
    const { data: shop } = await db.from("stores").select("id")
      .eq("id", payload.storeId).eq("owner_id", identity.actor).maybeSingle();
    if (!shop) return Response.json({ message: "Loja indisponível." }, { status: 403 });
    const { error } = await db.from("commerce_connections").delete()
      .eq("store_id", shop.id).eq("provider", payload.provider);
    if (error) return Response.json({ message: "Não foi possível desconectar." }, { status: 503 });
    return Response.json({ disconnected: true }, { headers: { "Cache-Control": "no-store" } });
}
