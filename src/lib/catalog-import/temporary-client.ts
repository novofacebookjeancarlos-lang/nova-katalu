import type { SupabaseClient } from "@supabase/supabase-js";
import { UserError } from "../user-errors";
const expired = "O prazo de uma hora terminou. Envie o arquivo novamente para importar.";
export type TemporaryUpload = { id: string; expiresAt: number; digest: string };
export async function importAction(db: SupabaseClient, shop: string, action: "stage" | "commit" | "cancel" | "fail", upload?: TemporaryUpload, body?: File | string) {
  const { data: { session } } = await db.auth.getSession();
  if (!session) throw new UserError("Entre novamente para importar seu catálogo.");
  const response = await fetch("/api/catalog-import", {
    method: "POST", headers: { Authorization: "Bearer " + session.access_token, "X-Shop": shop,
      "X-Import-Action": action, ...(upload ? {"X-Import-Id": upload.id} : {}) }, body,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new UserError(response.status === 410 ? expired :
    response.status === 401 ? "Entre novamente para importar seu catálogo." :
    response.status === 413 ? "Use um arquivo de até 25 MB." :
    action === "stage" ? "Não foi possível enviar o arquivo de backup. Tente novamente." :
    "Não foi possível concluir a importação. Confira os produtos antes de reenviar o arquivo.");
  return data;
}
export function assertImportTime(upload: TemporaryUpload) {
  if (Date.now() >= upload.expiresAt) throw new UserError(expired);
}
