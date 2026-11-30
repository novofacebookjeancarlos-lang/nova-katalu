import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { Storefront } from "../components/storefront";
import { sample, type Catalog } from "../lib/catalog";
import { publicDb } from "../lib/supabase";

export const Route = createFileRoute("/loja/$slug")({
  staleTime: 0,
  loader: async ({ params }): Promise<Catalog | null> => {
    if (params.slug === sample.slug) return sample;
    const db = publicDb();
    if (!db) return null;
    const { data, error } = await db.rpc("public_catalog", { shop_slug: params.slug });
    if (error) throw new Error("Não foi possível carregar a loja.");
    return data;
  },
  headers: () => ({ "Cache-Control": "no-store" }),
  component: Shop,
});

function Shop() {
  const catalog = Route.useLoaderData();
  const product = useRouterState({ select: s => s.matches.find(m => m.routeId === "/loja/$slug/produto/$product")?.params.product });
  const [cart, setCart] = useState<Record<string, number>>({});
  const [message, setMessage] = useState("");
  const [requestKey, setRequestKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  if (!catalog) return <main className="shell"><h1>Loja indisponível</h1></main>;

  async function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!catalog) return;
    const form = new FormData(e.currentTarget);
    const db = publicDb();
    if (catalog.id === "demo" || !db) { setMessage("Demonstração. Nenhum pedido foi enviado."); return; }
    const id = requestKey ?? crypto.randomUUID();
    setRequestKey(id);
    setBusy(true);
    const mode = String(form.get("mode"));
    const { data, error } = await db.rpc("submit_order", { shop: catalog.id, request_key: id, mode, customer_name: form.get("buyer"), basket: Object.entries(cart).map(([variant_id, quantity]) => ({ variant_id, quantity })) });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setMessage(mode === "online" ? `Pedido ${data} criado. Aguardando pagamento.` : `Pedido ${data} registrado.`);
    const phone = catalog.theme.whatsapp?.replace(/\D/g, "");
    if (mode === "whatsapp" && phone && /^\d{10,15}$/.test(phone)) setWhatsapp(`https://wa.me/${phone}?text=${encodeURIComponent(`Olá! Meu pedido é ${data}.`)}`);
    setCart({}); setRequestKey(undefined);
  }

  return <main className="shell"><Storefront catalog={catalog} productId={product} onAdd={id => {
    setCart(current => ({ ...current, [id]: (current[id] ?? 0) + 1 })); setRequestKey(undefined);
  }} /><Outlet />
    <section className="card"><h2>Carrinho</h2>
      {Object.entries(cart).map(([id, quantity]) => {
        const p = catalog.products.find(p => p.variants.some(v => v.id === id));
        const v = p?.variants.find(v => v.id === id);
        return <p key={id}>{p?.name} · {v?.label} · {quantity} <button type="button" onClick={() => {
          setCart(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id))); setRequestKey(undefined);
        }}>Remover</button></p>;
      })}
      {Object.keys(cart).length > 0 ? <form onSubmit={order}><label>Seu nome <input name="buyer" required minLength={2} maxLength={120} /></label><label>Canal <select name="mode"><option value="whatsapp">Pedido pelo WhatsApp</option><option value="online">Compra pela loja</option></select></label><button disabled={busy}>Criar pedido</button></form> : <p>Seu carrinho está vazio.</p>}
      <p role="status">{message}</p>{whatsapp && <a href={whatsapp}>Continuar pelo WhatsApp</a>}
    </section>
  </main>;
}
