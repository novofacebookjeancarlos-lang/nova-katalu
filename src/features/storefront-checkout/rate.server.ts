import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

export type PublicOperation = "quote" | "checkout" | "catalog";

export class PublicRateLimitExceeded extends Error {}

export function requestRateDigest(request: Request, storeId: string, action: PublicOperation,
  secret: string | undefined = process.env.STOREFRONT_RATE_SECRET): string {
  const ip = request.headers.get("cf-connecting-ip");
  if (!secret || secret.length<24 || !ip || ip.length>80 ||
      !/^[0-9a-fA-F:.]{3,80}$/.test(ip))
    throw new Error("Proteção de requisições indisponível.");
  return createHmac("sha256",secret).update(storeId+":"+action+":"+ip).digest("hex");
}

/** O limite precisa rodar antes de falar com provedores e falha fechado. */
export async function requirePublicRateLimit(
  db: SupabaseClient,request: Request,storeId:string,action:PublicOperation,
) {
  const digest=requestRateDigest(request,storeId,action);
  const { data,error }=await db.rpc("consume_storefront_rate_limit",{
    ip_digest:digest,operation:action,
  });
  if(error) throw new Error("Proteção temporariamente indisponível.");
  if(data!==true) throw new PublicRateLimitExceeded("Limite de tentativas atingido. Tente mais tarde.");
}
