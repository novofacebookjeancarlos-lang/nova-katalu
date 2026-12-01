import { useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

type AccessState = "checking" | "pending" | "active" | "failed";

export function BillingActivation({ db, slug, enabled }: {
  db: SupabaseClient; slug: string; enabled: boolean;
}) {
  const [state, setState] = useState<AccessState>("checking");

  useEffect(() => {
    if (!enabled || !slug) return;
    let valid = true;
    let running = false;
    async function inspect() {
      if (running || document.hidden) return;
      running = true;
      try {
        const { data: shop, error: shopError } = await db.from("stores")
          .select("id").eq("slug", slug).maybeSingle();
        if (shopError || !shop) throw new Error("Catálogo indisponível.");
        const { data, error } = await db.from("subscriptions")
          .select("status,paid_until").eq("store_id", shop.id).maybeSingle();
        if (error) throw error;
        if (!valid) return;
        const today = new Intl.DateTimeFormat("fr-CA", {
          timeZone: "America/Sao_Paulo", dateStyle: "short",
        }).format(new Date());
        const active = data?.status === "active" && (data.paid_until ?? "") >= today;
        setState(active ? "active" : "pending");
        if (active) window.location.replace("/painel");
      } catch {
        if (valid) setState("failed");
      } finally {
        running = false;
      }
    }
    void inspect();
    const interval = window.setInterval(() => void inspect(), 10_000);
    const onVisibility = () => { if (!document.hidden) void inspect(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      valid = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [db, slug, enabled]);

  if (!enabled || !slug) return null;
  return <div className="settings-billing-step" role="status" aria-live="polite">
    {state === "active" ? "Pagamento confirmado. Abrindo seu painel…" :
      state === "failed" ? "Não foi possível consultar a assinatura. Você pode conferir no painel." :
      state === "checking" ? "Consultando a situação do pagamento…" :
      "Aguardando confirmação do pagamento. Esta tela verifica a ativação automaticamente."}
    <a href="/painel">Ir ao painel</a>
  </div>;
}
