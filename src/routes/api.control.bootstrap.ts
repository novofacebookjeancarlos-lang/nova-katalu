import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
import { verifiedSessionClaims } from "../features/control/admin-session.server";
import { bootstrapOwnerMatches } from "../features/control/bootstrap-auth.server";

const reply = (status: number, message: string) =>
  Response.json({ message }, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/control/bootstrap")({
  server: { handlers: { POST: async ({ request }) => {
    const allowed = process.env.PLATFORM_BOOTSTRAP_EMAIL;
    if (!allowed) return reply(404, "Inicialização não disponível.");
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
    if (!token) return reply(401, "Autenticação necessária.");
    try {
      const db = adminDb();
      const { data, error } = await db.auth.getUser(token);
      if (error || !data.user || !bootstrapOwnerMatches(
        allowed, data.user.email, !!data.user.email_confirmed_at
      )) return reply(403, "Esta conta não pode inicializar o Control.");
      // Only a live, exclusive account can initialize the first membership.
      // No global data is accessible until individual TOTP is verified.
      const proof=verifiedSessionClaims(token,data.user.id,Math.floor(Date.now()/1000),false);
      if(!proof)return reply(403,"Sessão de inicialização inválida.");
      const {data:created,error:createError}=await db.rpc("control_bootstrap_verified",{
        actor:data.user.id,session_id:proof.sessionId,token_exp:proof.expiresAt,
        configured_email:allowed.trim().toLowerCase()
      });
      if(createError)return reply(409,"Não foi possível inicializar o Control.");
      if(created!==true)return reply(409,"O Control já possui uma conta responsável.");
      return reply(200, "Conta vinculada. Configure o autenticador de dois fatores para entrar.");
    } catch {
      return reply(503, "Não foi possível concluir a inicialização.");
    }
  } } },
});
