import { BrandLink } from "../components/brand-link";
import { createFileRoute, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ShoppingBag } from "../features/storefront/shared/bag";
import { getStoreDemo } from "../features/storefront/demo/catalogs";
import { Storefront } from "../features/storefront/storefront";
import { type Catalog } from "../lib/catalog";
import { purchaseCapabilities } from "../features/storefront/config/capabilities";
import { publicDb } from "../lib/supabase";

export const Route = createFileRoute("/loja/$slug")({
  staleTime: 0,
  loader: async ({ params }): Promise<Catalog | null> => {
    const demo = getStoreDemo(params.slug);
    if (demo && demo.slug !== params.slug) throw redirect({ to: "/loja/$slug", params: { slug: demo.slug } });
    if (demo) return demo;
    const db = publicDb();
    if (!db) return null;
    const { data, error } = await db.rpc("public_catalog", { shop_slug: params.slug });
    if (error) throw new Error("Não foi possível carregar a loja.");
    return data;
  },
  pendingComponent: () => <main className="shell"><BrandLink /><p role="status">Carregando vitrine…</p></main>,
  errorComponent: ({ reset }) => <main className="shell">
    <BrandLink />
    <h1>Não foi possível carregar a vitrine</h1>
    <button type="button" onClick={reset}>Tentar novamente</button>
  </main>,
  headers: () => ({ "Cache-Control": "no-store" }),
  component: Shop,
});

function Shop() {
  const catalog = Route.useLoaderData();
  const product = useRouterState({ select: s => s.matches.find(m => m.routeId === "/loja/$slug/produto/$product")?.params.product });
  if (!catalog) return <main className="shell"><BrandLink /><h1>Loja indisponível</h1></main>;
  return <ShopContent key={catalog.slug} catalog={catalog} product={product} />;
}

function ShopContent({ catalog, product }: { catalog: Catalog; product?: string }) {
  const bag = useRef<HTMLDialogElement>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [message, setMessage] = useState("");
  const [requestKey, setRequestKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  const [onlineEnabled,setOnlineEnabled] = useState(false);
  useEffect(()=>{
    if(catalog.sales_mode!=="storefront" || catalog.id==="demo") return;
    const controller=new AbortController();
    void fetch("/api/storefront/status?slug="+encodeURIComponent(catalog.slug),{
      signal:controller.signal,
    }).then(response=>response.ok?response.json():null)
      .then((result:{enabled?:boolean}|null)=>{
        if(!controller.signal.aborted) setOnlineEnabled(result?.enabled===true);
      }).catch(()=>{if(!controller.signal.aborted)setOnlineEnabled(false);});
    return ()=>controller.abort();
  },[catalog.slug,catalog.sales_mode,catalog.id]);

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
    if (phone && /^\d{10,15}$/.test(phone)) {
      const { data: text } = await db.rpc("catalog_order_message", { shop: catalog.id, order_id: data, request_key: id });
      if (typeof text === "string") setWhatsapp(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`);
    }
    setCart({}); setRequestKey(undefined);
  }

  const canOrder = purchaseCapabilities(catalog.sales_mode, catalog.theme.settings).showBag
    && (catalog.id === "demo" || catalog.sales_mode !== "storefront" || onlineEnabled);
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
  return <main className="vs-page"><Storefront key={catalog.slug} catalog={catalog} productId={product}
    onOpenBag={canOrder ? openBag : undefined} cartCount={Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)} onAdd={canOrder ? (id, quantity = 1) => {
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
    {canOrder && <ShoppingBag dialog={bag} catalog={catalog} cart={cart} change={changeQuantity} order={order} busy={busy} message={message} whatsapp={whatsapp} />}
  </main>;
}
