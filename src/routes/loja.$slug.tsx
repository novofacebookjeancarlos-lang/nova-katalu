import { BrandLink } from "../components/brand-link";
import { createFileRoute, Outlet, redirect, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { orderErrorMessage } from "../features/storefront/shared/order-errors";
import { orderMessage, whatsappContact, type CatalogReceipt } from "../features/storefront/shared/contact";
import { ShoppingBag } from "../features/storefront/shared/bag";
import { getStoreDemo } from "../features/storefront/demo/catalogs";
import { Storefront } from "../features/storefront/storefront";
import { type Catalog } from "../lib/catalog";
import { appendVariants,type VariantSelection } from "../features/storefront/shared/multi-variant";
import { purchaseCapabilities } from "../features/storefront/config/capabilities";
import { publicDb } from "../lib/supabase";

export const Route = createFileRoute("/loja/$slug")({
  staleTime: 0,
  validateSearch: (search: Record<string, unknown>): { categoria?: string } =>
    typeof search.categoria === "string" ? { categoria: search.categoria } : {},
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
  const [messageKind,setMessageKind]=useState<"success"|"error"|"info">("info");
  function feedback(kind:"success"|"error"|"info",message:string){setMessageKind(kind);setMessage(message);}
  const [requestKey, setRequestKey] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  const [onlineEnabled,setOnlineEnabled] = useState(false);
  const [deliveryReady,setDeliveryReady] = useState(false);
  const [onlineChecked,setOnlineChecked] = useState(false);
  useEffect(()=>{
    if(catalog.sales_mode!=="storefront" || catalog.id==="demo") return;
    const controller=new AbortController();
    void fetch("/api/storefront/status?slug="+encodeURIComponent(catalog.slug),{
      signal:controller.signal,
    }).then(response=>response.ok?response.json():null)
      .then((result:{enabled?:boolean;deliveryReady?:boolean}|null)=>{
        if(!controller.signal.aborted){setOnlineEnabled(result?.enabled===true);setDeliveryReady(result?.deliveryReady===true);setOnlineChecked(true);}
      }).catch(()=>{if(!controller.signal.aborted){setOnlineEnabled(false);setDeliveryReady(false);setOnlineChecked(true);}});
    return ()=>controller.abort();
  },[catalog.slug,catalog.sales_mode,catalog.id]);

  async function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const db = publicDb();
    if (catalog.id === "demo") { feedback("info","Esta é uma loja de demonstração. Nenhum pedido foi enviado."); return; }
    if (!db) { feedback("error",orderErrorMessage()); return; }
    const id = requestKey ?? crypto.randomUUID();
    setRequestKey(id);
    setBusy(true);
    const phone=String(form.get("buyer_phone")??"").replace(/\D/g,"");
    if(!/^\d{10,15}$/.test(phone)){setBusy(false);feedback("error","Informe seu WhatsApp com DDD.");return;}
    const contact = whatsappContact(catalog.theme.whatsapp);
    // Open synchronously during the submit gesture to avoid popup blocking.
    let popup: Window | null = null;
    if (contact) {
      try { popup = window.open("about:blank", "_blank"); } catch { /* The confirmation link remains available. */ }
    }
    if(popup)popup.opener=null;
    try {
      const response=await fetch("/api/storefront/catalog-order",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({
          slug:catalog.slug,requestKey:id,name:form.get("buyer"),phone,
          basket:Object.entries(cart).map(([variant_id,quantity])=>({variant_id,quantity})),
          checkout:{payment:form.get("payment"),fulfillment:form.get("fulfillment"),needs_change:form.has("needs_change"),tender_cents:form.has("needs_change")?Math.round(Number(form.get("tender"))*100):null,address:Object.fromEntries(["street","number","district","city","state","zip","complement"].map(key=>[key,String(form.get(key)??"")]))},
        }),
      });
      const result=await response.json().catch(()=>null);
      const data=result?.orderId;
      if(!response.ok||typeof data!=="string"){popup?.close();feedback("error",result?.message??orderErrorMessage());return;}
      if (contact) {
        const result=await db.rpc("catalog_order_receipt",{shop:catalog.id,order_id:data,request_key:id});
        if(result.error||!result.data?.code){popup?.close();feedback("info","Pedido registrado. Não foi possível preparar a mensagem. Tente registrar novamente para recuperar o mesmo pedido.");return;}
        const receipt=result.data as CatalogReceipt;
        const url=contact+"?text="+encodeURIComponent(orderMessage(receipt,catalog.theme.name,purchaseCapabilities(catalog.sales_mode,catalog.theme.settings).showPrice));
        setWhatsapp(url);
        feedback("success","Pedido registrado. Toque em Continuar no WhatsApp para enviar a mensagem à loja.");
        if (popup && !popup.closed) {
          try {
            popup.location.replace(url);
            feedback("success","Pedido registrado. Envie a mensagem que abriu no WhatsApp para avisar a loja.");
          } catch { popup.close(); }
        }
      }else{popup?.close();feedback("info","Pedido registrado. A loja ainda não configurou o WhatsApp.");}
      setCart({});setRequestKey(undefined);
    }catch{popup?.close();feedback("error","Não foi possível finalizar. Tente novamente.");}finally{setBusy(false);}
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
  function addVariants(selection:VariantSelection){
    if(busy)return false;
    const result=appendVariants(catalog.products,cart,selection);
    if(!result.ok){openBag();feedback("error",result.message);return false;}
    setCart(result.cart);setRequestKey(undefined);setWhatsapp("");
    openBag();feedback("success","Produtos selecionados adicionados à sacola.");return true;
  }
  return <main className="vs-page"><Storefront key={catalog.slug} catalog={catalog} productId={product}
    onOpenBag={canOrder ? openBag : undefined} cartCount={Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)}
    onAdd={canOrder?(id,quantity=1)=>{addVariants({[id]:quantity});}:undefined}
    onAddMany={canOrder?addVariants:undefined} /><Outlet />
    {catalog.sales_mode==="storefront"&&catalog.id!=="demo"&&onlineChecked&&!onlineEnabled&&<p className="shell" role="status">Esta loja ainda não está recebendo pagamentos online. Consulte o atendimento da loja.</p>}
    {canOrder && <ShoppingBag dialog={bag} catalog={catalog} cart={cart} change={changeQuantity} order={order} busy={busy} message={message} messageKind={messageKind} whatsapp={whatsapp} deliveryReady={deliveryReady} />}
  </main>;
}
