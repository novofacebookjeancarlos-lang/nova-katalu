import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { commerceProviders } from "../features/commerce/oauth-crypto.server";

export const Route = createFileRoute("/api/integrations/disconnect")({
  server: { handlers: { POST: async ({ request }) => {
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return Response.json({ message: "Entre novamente." }, { status: 401 });
    const db = adminDb();
    const { data: auth } = await db.auth.getUser(token);
    if (!auth.user) return Response.json({ message: "Sessão inválida." }, { status: 401 });
    const payload = await request.json().catch(() => null);
    if (!commerceProviders.includes(payload?.provider) || typeof payload?.storeId !== "string")
      return Response.json({ message: "Integração inválida." }, { status: 400 });
    const { data: shop } = await db.from("stores").select("id")
      .eq("id", payload.storeId).eq("owner_id", auth.user.id).maybeSingle();
    if (!shop) return Response.json({ message: "Loja indisponível." }, { status: 403 });
    const { error } = await db.from("commerce_connections").delete()
      .eq("store_id", shop.id).eq("provider", payload.provider);
    if (error) return Response.json({ message: "Não foi possível desconectar." }, { status: 503 });
    return Response.json({ disconnected: true }, { headers: { "Cache-Control": "no-store" } });
  } } },
});
