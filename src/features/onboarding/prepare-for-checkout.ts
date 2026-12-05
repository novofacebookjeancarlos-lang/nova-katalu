import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeStoreSlug, validStoreSlug } from "../../lib/host-routing.ts";
import { UserError, userErrorMessage } from "../../lib/user-errors.ts";
import type { PlanId } from "../platform-subscription/plan-account";

type InitialStore = { id: string; slug: string; draft: Record<string, unknown>; onboarding_step: number; sales_mode: string; suspended_at: string | null };
const columns = "id,slug,draft,onboarding_step,sales_mode,suspended_at";

/** Prepare a private tenant for the existing billing contract; never grant paid access. */
export async function prepareCheckoutStore(db: SupabaseClient, ownerId: string, brand: string, preferred?: PlanId) {
  const name = brand.trim();
  const slug = normalizeStoreSlug(name);
  const { data: found, error: lookupError } = await db.from("stores").select(columns).eq("owner_id", ownerId).limit(1).maybeSingle();
  if (lookupError) throw new UserError("Não foi possível conferir seu cadastro. Atualize a página e tente novamente.");
  let store = found as InitialStore | null;
  if (!store) {
    if (name.length < 3 || slug.length < 3 || !validStoreSlug(slug))
      throw new UserError("Informe um nome de marca com pelo menos três caracteres e um endereço válido.");
    const { data, error } = await db.from("stores").insert({ owner_id: ownerId, slug, draft: { name, layoutId: "classico" } }).select(columns).single();
    if (error || !data) {
      // Recover a concurrent insert/timeout by owner; never create a second tenant.
      const recovered = await db.from("stores").select(columns).eq("owner_id", ownerId).limit(1).maybeSingle();
      if (recovered.error || !recovered.data) {
        if (error?.code === "23505") throw new UserError("Este endereço já está em uso. Experimente outra variação do nome da marca.");
        throw new UserError(userErrorMessage(error, "Não foi possível reservar o endereço. Confira os dados e tente novamente."));
      }
      store = recovered.data as InitialStore;
    } else store = data as InitialStore;
  }
  if (!store || store.suspended_at) throw new UserError("Esta loja não está disponível. Confira sua conta ou procure o suporte.");
  // Signup mode is only a preference. The existing RPC enforces contract and publication restrictions.
  if (preferred && store.sales_mode !== preferred && store.onboarding_step <= 6) {
    const { error } = await db.rpc("choose_store_sales_mode", { shop: store.id, mode: preferred });
    if (error) throw new UserError(userErrorMessage(error, "Não foi possível selecionar a modalidade. Confira seu plano e tente novamente."));
  }
  if (store.onboarding_step < 6) {
    // Protected CAS RPC validates session and owner; this stage does not publish or authorize resources.
    const { data, error } = await db.rpc("save_store_theme_patch", {
      p_store: store.id, p_expected: store.draft ?? {},
      p_patch: store.draft?.layoutId ? {} : { layoutId: "classico" }, p_onboarding: 6,
    });
    if (error || !data || typeof data !== "object" || !Number.isSafeInteger(Number(data.revision)))
      throw new UserError(userErrorMessage(error, "Não foi possível preparar a contratação. Atualize a página antes de tentar novamente."));
  }
  return { id: store.id, slug: store.slug };
}
