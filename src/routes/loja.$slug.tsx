import { googleVerificationMeta } from "../features/google-feed/site-verification";
import { BrandLink } from "../components/brand-link";
import { createFileRoute, Outlet, redirect, useMatch, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { orderErrorMessage } from "../features/storefront/shared/order-errors";
import { orderMessage, whatsappContact, type CatalogReceipt } from "../features/storefront/shared/contact";
import { readPixSession,persistPixSession,type PixSession } from "../features/storefront-checkout/pix-session";
import { ShoppingBag } from "../features/storefront/shared/bag";
import { useBagDialog } from "../features/storefront/shared/use-bag-dialog";
import { getStoreDemo } from "../features/storefront/demo/catalogs";
import { Storefront } from "../features/storefront/storefront";
import { PagePending } from "../components/page-pending";
import { storefrontCriticalLinks } from "../features/storefront/shared/critical-styles";
import { type Catalog, type Product } from "../lib/catalog";
import { appendVariants,boundedQuantity,type VariantSelection } from "../features/storefront/shared/multi-variant";
import { useStoredBasket } from "../features/storefront/shared/use-stored-basket";
import { purchaseCapabilities } from "../features/storefront/config/capabilities";
import { publicDb } from "../lib/supabase";
import { categoryFromSearch } from "../lib/host-routing";
import { isCatalogUuid, readPublicCatalogWindow, type PublicCatalogWindow } from "../features/storefront/shared/public-catalog-window";
import { usePublicCatalogListing } from "../features/storefront/shared/use-public-catalog-listing";
import { usePremiumCollectionWindow } from "../features/storefront/shared/use-premium-collection-window";
import { clearPremiumVisitCache, peekPremiumBrowseWindow, readPremiumBrowseWindow, seedPremiumBrowseWindow } from "../features/storefront/shared/premium-visit-cache";
import {normalizePublicCheckoutStatus, unavailableCheckoutStatus} from "../features/storefront-checkout/status-contract";

export const Route = createFileRoute("/loja/$slug")({
  staleTime: 0,
  validateSearch: (search: Record<string, unknown>): { categoria?: string } =>
    typeof search.categoria === "string" ? { categoria: search.categoria } : {},
  loaderDeps: ({ search }) => ({ category: categoryFromSearch(search.categoria) }),
  loader: async ({ params, deps, location, abortController }): Promise<PublicCatalogWindow | null> => {
    const demo = getStoreDemo(params.slug);
    if (demo && demo.slug !== params.slug) throw redirect({ to: "/loja/$slug", params: { slug: demo.slug } });
    if (demo) return demo;
    try {
      const product = location.pathname.match(/\/produto\/([^/]+)\/?$/)?.[1];
      const requestedProduct = product && isCatalogUuid(product) ? product : undefined;
      // The parent can reuse the public collection while the child fetches the
      // canonical detail. Direct product URLs still get a product-only window.
      const cached = peekPremiumBrowseWindow(params.slug, { category_name: deps.category });
      if (cached) return cached;
      if (!requestedProduct) return await readPremiumBrowseWindow(params.slug, { category_name: deps.category }, abortController.signal);
      const result = await readPublicCatalogWindow(params.slug, { product_ref: requestedProduct }, abortController.signal);
      return result ? { ...result, requestedProduct } : result;
    } catch {
      throw new Error("Não foi possível carregar a loja.");
    }
  },
  head: ({ loaderData }) => {
    const meta = googleVerificationMeta(loaderData?.google_site_verification);
    return { ...(meta ? { meta: [meta] } : {}), links: storefrontCriticalLinks(loaderData?.theme.layoutId) };
  },
  pendingComponent: () => <PagePending storefront/>,
  pendingMs: 150,
  pendingMinMs: 0,
  errorComponent: ({ reset }) => <main className="shell">
    <BrandLink />
    <h1>Não foi possível carregar a vitrine</h1>
    <button type="button" onClick={reset}>Tentar novamente</button>
  </main>,
  headers: () => ({ "Cache-Control": "no-store" }),
  component: Shop,
});

function Shop() {
  const router = useRouter();
  const catalog = Route.useLoaderData();
  const category = categoryFromSearch(Route.useSearch().categoria);
  const premiumSlug = catalog?.theme.layoutId === "premium-masculino" ? catalog.slug : undefined;
  useEffect(() => {
    if (catalog) seedPremiumBrowseWindow(catalog, category);
  }, [catalog, category]);
  useEffect(() => () => { if (premiumSlug) clearPremiumVisitCache(premiumSlug); }, [premiumSlug]);
  useEffect(() => {
    // A storefront already open in a tab should pick up newly published
    // logo, banners and theme on return, without constant database polling.
    let lastRefresh = 0;
    const revalidateOnReturn = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastRefresh < 5_000) return;
      lastRefresh = Date.now();
      if (premiumSlug) clearPremiumVisitCache(premiumSlug);
      void router.invalidate().catch(() => { /* Loader error boundary handles failed refreshes. */ });
    };
    window.addEventListener("focus", revalidateOnReturn);
    document.addEventListener("visibilitychange", revalidateOnReturn);
    return () => {
      window.removeEventListener("focus", revalidateOnReturn);
      document.removeEventListener("visibilitychange", revalidateOnReturn);
    };
  }, [router, premiumSlug]);
  const child = useMatch({ from: "/loja/$slug/produto/$product", shouldThrow: false });
  if (!catalog) return <main className="shell"><BrandLink /><h1>Loja indisponível</h1></main>;
  return <ShopContent key={catalog.id+":"+catalog.slug} initial={catalog} category={category}
    product={child?.params.product} detail={child?.loaderData} />;
}

function ShopContent({ initial, category, product, detail }: { initial: PublicCatalogWindow; category: string; product?: string; detail?: PublicCatalogWindow | null }) {
  const bag = useBagDialog();
  const localCategories = initial.theme.layoutId === "premium-masculino";
  const [localCategory, setLocalCategory] = useState({ route: category, value: category });
  const activeCategory = localCategories && localCategory.route === category ? localCategory.value : category;
  const collection = usePremiumCollectionWindow(initial, category, localCategories, product);
  const listingSource = collection.source;
  const missingCollection = localCategories && Boolean(listingSource.initial.requestedProduct);
  const { listing, paged, query, setQuery, setFavorites, loading, failed, unavailable, retry, loadMore } =
    usePublicCatalogListing(listingSource.initial, activeCategory, listingSource.category,
      localCategories ? missingCollection : Boolean(product), localCategories);
  const collectionCatalog = missingCollection ? { ...listing, products: [], hasMore: false } : listing;
  const pageCatalog = product ? detail ?? (paged ? { ...initial, products: [] } : listing) : collectionCatalog;
  const {cart,requestKey,ready,setCart,setRequestKey,restoredProducts,restorationFailed,retryRestoration}=useStoredBasket(initial,
    paged ? async (ids, signal) => {
      const variants = ids.filter(isCatalogUuid);
      if (!variants.length) return [];
      return (await readPublicCatalogWindow(initial.slug, {variant_refs: variants}, signal))?.products ?? [];
    } : undefined, paged ? initial : undefined);
  const known = useRef({ initial, products: new Map<string,Product>() });
  const knownProducts = known.current.initial === initial ? known.current.products : new Map<string,Product>();
  useEffect(() => { known.current = { initial, products: knownProducts }; }, [initial, knownProducts]);
  useEffect(() => {
    for (const item of [...restoredProducts,...pageCatalog.products,...(pageCatalog.launchProducts??[]),...(pageCatalog.premiumHomeProducts??[])]) knownProducts.set(item.id,item);
  }, [pageCatalog.products,pageCatalog.launchProducts,pageCatalog.premiumHomeProducts,restoredProducts,knownProducts]);
  const catalog: Catalog = {
    ...pageCatalog,
    products: [...new Map([...knownProducts.values(),...restoredProducts,...pageCatalog.products,...(pageCatalog.launchProducts??[]),...(pageCatalog.premiumHomeProducts??[])].map(p=>[p.id,p])).values()],
  };
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [whatsapp, setWhatsapp] = useState("");
  // Single public checkout status used by bag, V2 header and payment options.
  const [checkoutStatus,setCheckoutStatus]=useState({...unavailableCheckoutStatus});
  const [onlineChecked,setOnlineChecked] = useState(false);
  const [pixSession,setPixSession]=useState<PixSession|null>(null);
  useEffect(()=>{if(catalog.id!=="demo")setPixSession(readPixSession(catalog.slug));},[catalog.slug,catalog.sales_mode,catalog.id]);
  useEffect(()=>{if(pixSession)bag.open();},[pixSession?.key,bag]);
  function updatePixSession(session:PixSession|null){persistPixSession(catalog.slug,session);setPixSession(session);}
  function finishPix(paid:boolean){updatePixSession(null);if(paid){setCart({});setRequestKey(undefined);bag.close();}setMessage("");}
  useEffect(()=>{
    setCheckoutStatus({...unavailableCheckoutStatus});setOnlineChecked(false);
    if(catalog.sales_mode!=="storefront" || catalog.id==="demo") return;
    const controller=new AbortController();
    void fetch("/api/storefront/status?slug="+encodeURIComponent(catalog.slug),{
      signal:controller.signal,
    }).then(response=>response.ok?response.json():null)
      .then((result:unknown)=>{
        if(!controller.signal.aborted){
          setCheckoutStatus(normalizePublicCheckoutStatus(result));
          setOnlineChecked(true);
        }
      }).catch(()=>{
        if(!controller.signal.aborted){
          setCheckoutStatus({...unavailableCheckoutStatus});
          setOnlineChecked(true);
        }
      });
    return ()=>controller.abort();
  },[catalog.slug,catalog.sales_mode,catalog.id]);

  async function order(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!ready||busy)return;
    const form = new FormData(e.currentTarget);
    const db = publicDb();
    if (catalog.id === "demo") { setMessage("Esta é uma loja de demonstração. Nenhum pedido foi enviado."); return; }
    if (!db) { setMessage(orderErrorMessage()); return; }
    const id = requestKey ?? crypto.randomUUID();
    setRequestKey(id);
    setBusy(true);
    const phone=String(form.get("buyer_phone")??"").replace(/\D/g,"");
    if(!/^\d{10,15}$/.test(phone)){setBusy(false);setMessage("Informe seu WhatsApp com DDD.");return;}
    const contact = whatsappContact(catalog.theme.whatsapp);
    if(!contact && catalog.sales_mode==="catalog" && initial.checkout_delivery_mode==="whatsapp"){setBusy(false);setMessage("A loja ainda não configurou o WhatsApp para pedidos.");return;}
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
      if(!response.ok||typeof data!=="string"){popup?.close();setMessage(result?.message??orderErrorMessage());return;}
      if (contact) {
        const result=await db.rpc("catalog_order_receipt",{shop:catalog.id,order_id:data,request_key:id});
        if(result.error||!result.data?.code){popup?.close();setMessage("Pedido registrado. Não foi possível preparar a mensagem. Tente registrar novamente para recuperar o mesmo pedido.");return;}
        const receipt=result.data as CatalogReceipt;
        const url=contact+"?text="+encodeURIComponent(orderMessage(receipt,catalog.theme.name,purchaseCapabilities(catalog.sales_mode,catalog.theme.settings).showPrice));
        setWhatsapp(url);
        setMessage("Pedido registrado. Toque em Continuar no WhatsApp para enviar a mensagem à loja.");
        if (popup && !popup.closed) {
          try {
            popup.location.replace(url);
            setMessage("Pedido registrado. Envie a mensagem que abriu no WhatsApp para avisar a loja.");
          } catch { popup.close(); }
        }
      }else{popup?.close();setMessage("Pedido registrado. A loja ainda não configurou o WhatsApp.");}
      setCart({});setRequestKey(undefined);
    }catch{popup?.close();setMessage("Não foi possível finalizar. Tente novamente.");}finally{setBusy(false);}
  }

  const canOrder = ready && purchaseCapabilities(catalog.sales_mode, catalog.theme.settings).showBag
    && (catalog.id === "demo" || catalog.sales_mode !== "storefront" ||
      (checkoutStatus.enabled && checkoutStatus.deliveryReady));
  function openBag() {
    bag.open();
  }
  function changeQuantity(id: string, quantity: number) {
    if(!ready||busy||pixSession)return;
    const variant=catalog.products.flatMap(p=>p.variants).find(v=>v.id===id);
    if(!variant)return;
    const safe=boundedQuantity(quantity,variant.stock);
    setCart(current => {
      if (safe > 0) return { ...current, [id]: safe };
      const { [id]: removed, ...remaining } = current;
      return remaining;
    });
    setRequestKey(undefined);
    setWhatsapp("");
    setMessage("");
  }
  function addVariants(selection:VariantSelection){
    if(pixSession){openBag();return false;}
    if(busy||!ready)return false;
    const result=appendVariants(catalog.products,cart,selection);
    if(!result.ok){openBag();setMessage(result.message);return false;}
    setCart(result.cart);setRequestKey(undefined);setWhatsapp("");
    openBag();setMessage("Produtos selecionados adicionados à sacola.");return true;
  }
  if (unavailable) return <main className="shell"><BrandLink /><h1>Loja indisponível</h1></main>;
  return <main className="vs-page"><Storefront key={catalog.slug} catalog={pageCatalog} productId={product}
    listing={paged ? { query, setQuery, setFavorites, loading:missingCollection ? collection.waiting : loading,
      failed:missingCollection ? collection.failed : failed, hasMore:!missingCollection&&listing.hasMore,
      retry:missingCollection ? collection.retry : retry, loadMore,
      ...(localCategories ? { category: activeCategory, setCategory: (value: string) => setLocalCategory({route: category, value}),
        railSource: listingSource, collection: collectionCatalog } : {}) } : undefined}
    checkoutStatus={onlineChecked?checkoutStatus:undefined}
    onOpenBag={canOrder||pixSession ? openBag : undefined} cartCount={Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)}
    onAdd={canOrder?(id,quantity=1)=>{addVariants({[id]:quantity});}:undefined}
    onAddMany={canOrder?addVariants:undefined} /><Outlet />
    {catalog.sales_mode==="storefront"&&catalog.id!=="demo"&&onlineChecked&&(!checkoutStatus.enabled||!checkoutStatus.deliveryReady)&&
      <p className="shell" role="status">{!checkoutStatus.enabled
        ?"Esta loja ainda não está recebendo pagamentos online. Consulte o atendimento da loja."
        :"Esta loja precisa configurar entrega ou retirada para receber pedidos. Consulte o atendimento."}</p>}
    {restorationFailed && <p className="shell" role="alert">Não foi possível recuperar sua sacola. <button type="button" onClick={retryRestoration}>Tentar novamente</button></p>}
    {(canOrder||pixSession) && <ShoppingBag dialog={bag} catalog={catalog} cart={cart} change={changeQuantity} order={order} busy={busy} message={message} whatsapp={whatsapp}
      deliveryReady={checkoutStatus.deliveryReady} manualDelivery={checkoutStatus.manualDelivery} pixEnabled={checkoutStatus.pixEnabled} cardPublicKey={checkoutStatus.cardPublicKey}
      pixSession={pixSession} onPixSession={updatePixSession} onPixFinish={finishPix} />}
  </main>;
}

