import { createFileRoute } from "@tanstack/react-router";
import { adminDb } from "../lib/asaas.server";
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
      // A conta permitida deve ser explicitamente identificada no segredo de ambiente.
      // Depois de inicializada, a administração requer MFA aal2 no próprio banco.
      const { count, error: countError } = await db.from("platform_admins")
        .select("user_id", { count: "exact", head: true });
      if (countError) throw countError;
      if (count !== 0) return reply(409, "O Control já possui uma conta responsável.");
      const { error: createError } = await db.from("platform_admins")
        .insert({ user_id: data.user.id });
      if (createError) return reply(409, "Não foi possível inicializar o Control.");
      return reply(200, "Conta vinculada. Configure o autenticador de dois fatores para entrar.");
    } catch {
      return reply(503, "Não foi possível concluir a inicialização.");
    }
  } } },
});
