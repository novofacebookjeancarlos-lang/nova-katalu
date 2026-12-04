import type { SupabaseClient, User } from "@supabase/supabase-js";
export type VerifiedControlSession = { user: User; sessionId: string; expiresAt: number };
type Verification = { ok: true; session: VerifiedControlSession } | { ok: false; status: 401 | 403 | 503 };
/** Parse claims ONLY after GoTrue authenticated the token; database rechecks the live session. */
export function verifiedSessionClaims(token: string, actor: string, now = Math.floor(Date.now() / 1000), requireMfa = true) {
  try {
    const parts = token.split(".");
    if (parts.length !== 3 || parts[1].length > 16384) return null;
    const value: unknown = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    if (!value || typeof value !== "object") return null;
    const c = value as Record<string, unknown>;
    if (c.sub !== actor || (requireMfa ? c.aal !== "aal2" : c.aal !== "aal1" && c.aal !== "aal2") || typeof c.exp !== "number" ||
      !Number.isSafeInteger(c.exp) || c.exp <= now || typeof c.session_id !== "string" ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c.session_id)) return null;
    return { sessionId: c.session_id, expiresAt: c.exp };
  } catch { return null; }
}
export async function verifyControlSession(db: SupabaseClient, token: string): Promise<Verification> {
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user?.email_confirmed_at) return { ok: false, status: 401 };
  const claims = verifiedSessionClaims(token, data.user.id);
  if (!claims) return { ok: false, status: 403 };
  const role = await db.rpc("control_verified_admin_session");
  if (role.error) return { ok: false, status: 503 };
  if (role.data !== true) return { ok: false, status: 403 };
  return { ok: true, session: { user: data.user, ...claims } };
}
