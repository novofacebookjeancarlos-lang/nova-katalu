import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useRef, useState, type FormEvent } from "react";
import { AtelierBag } from "../components/atelier/bag";
import { AtelierStorefront } from "../components/atelier/storefront";
import { atelierDemo } from "../lib/atelier-demo";
import { Storefront } from "../components/storefront";
import { sample, type Catalog } from "../lib/catalog";
import { publicDb } from "../lib/supabase";

export const Route = createFileRoute("/loja/$slug")({
  staleTime: 0,
  loader: async ({ params }): Promise<Catalog | null> => {
    if (params.slug === atelierDemo.slug) return atelierDemo;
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
  if (!catalog) return <main className="shell"><h1>Loja indisponível</h1></main>;
  return <ShopContent key={catalog.slug} catalog={catalog} product={product} />;
}

function ShopContent({ catalog, product }: { catalog: Catalog; product?: string }) {
  const bag = useRef<HTMLDialogElement>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [message, setMessage] = useState("");
  const [requestKey, setRequestKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");

  async function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const db = publicDb();
    if (catalog.id === "demo" || !db) { setMessage("Demonstração. Nenhum pedido foi enviado."); return; }
    const id = requestKey ?? crypto.randomUUID();
    setRequestKey(id);
    setBusy(true);
    const mode = "whatsapp";
    const { data, error } = await db.rpc("submit_order", { shop: catalog.id, request_key: id, mode, customer_name: form.get("buyer"), basket: Object.entries(cart).map(([variant_id, quantity]) => ({ variant_id, quantity })) });
    setBusy(false);
    if (error) { setMessage(error.message); return; }
    setMessage(`Pedido ${data} registrado.`);
    const phone = catalog.theme.whatsapp?.replace(/\D/g, "");
    if (phone && /^\d{10,15}$/.test(phone)) setWhatsapp(`https://wa.me/${phone}?text=${encodeURIComponent(`Olá! Meu pedido é ${data}.`)}`);
    setCart({}); setRequestKey(undefined);
  }

  const canOrder = catalog.sales_mode !== "storefront";
  const isAtelier = catalog.theme.layout === "atelier";
  const Layout = isAtelier ? AtelierStorefront : Storefront;
  function openBag() {
    if (bag.current && !bag.current.open) bag.current.showModal();
  }
  function changeQuantity(id: string, quantity: number) {
    setCart(current => {
      if (quantity > 0) return { ...current, [id]: quantity };
      const { [id]: removed, ...remaining } = current;
      return remaining;
    });
    setRequestKey(undefined);
    setWhatsapp("");
    setMessage("");
  }
  return <main className={isAtelier ? "atelier-page" : "shell"}><Layout key={catalog.slug} catalog={catalog} productId={product}
    onOpenBag={isAtelier && canOrder ? openBag : undefined} cartCount={Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)} onAdd={canOrder ? (id, quantity = 1) => {
      if (busy) return;
      const stock = catalog.products.flatMap(item => item.variants).find(variant => variant.id === id)?.stock ?? 0;
      if ((cart[id] ?? 0) + quantity > stock) {
        openBag();
        setMessage(`Limite de estoque: ${stock} unidades.`);
        return;
      }
      changeQuantity(id, (cart[id] ?? 0) + quantity);
      openBag();
      setMessage("Produto adicionado à sacola.");
      setRequestKey(undefined);
    } : undefined} /><Outlet />
    {!canOrder && <p role="status">Compras online em preparação. Consulte os produtos disponíveis na vitrine.</p>}
    {isAtelier ? <AtelierBag dialog={bag} catalog={catalog} cart={cart} change={changeQuantity} order={order} busy={busy} message={message} whatsapp={whatsapp} /> :
    <section className="card" id="carrinho"><h2>Carrinho</h2>
      {Object.entries(cart).map(([id, quantity]) => {
        const p = catalog.products.find(p => p.variants.some(v => v.id === id));
        const v = p?.variants.find(v => v.id === id);
        return <p key={id}>{p?.name} · {v?.label} · {quantity} <button type="button" onClick={() => {
          setCart(current => Object.fromEntries(Object.entries(current).filter(([key]) => key !== id))); setRequestKey(undefined);
        }}>Remover</button></p>;
      })}
      {Object.keys(cart).length > 0 ? <form onSubmit={order}><label>Seu nome <input name="buyer" required minLength={2} maxLength={120} /></label><button disabled={busy}>Registrar pedido para WhatsApp</button></form> : <p>Seu carrinho está vazio.</p>}
      <p role="status">{message}</p>{whatsapp && <a href={whatsapp}>Continuar pelo WhatsApp</a>}
    </section>}
  </main>;
}
