import {createRoot} from "react-dom/client";
import {useState} from "react";
import {StorefrontCheckoutForm} from "../../src/features/storefront-checkout/checkout-form";
import {lazy,Suspense} from "react";
import {getThemeId} from "../../src/features/storefront/config/defaults";
const pixViews={"premium-masculino":lazy(()=>import("../../src/features/storefront/layouts/premium-masculino/pix-checkout").then(m=>({default:m.EmbeddedPixCheckout}))),classico:lazy(()=>import("../../src/features/storefront/layouts/classico/pix-checkout").then(m=>({default:m.EmbeddedPixCheckout}))),colecoes:lazy(()=>import("../../src/features/storefront/layouts/segments/pix-checkout").then(m=>({default:m.EmbeddedPixCheckout}))),vitrine2:lazy(()=>import("../../src/features/storefront/layouts/vitrine2/pix-checkout").then(m=>({default:m.EmbeddedPixCheckout})))};
import type {PixSession} from "../../src/features/storefront-checkout/pix-session";
import type {Catalog} from "../../src/lib/catalog";

const layout=getThemeId(new URLSearchParams(location.search).get("layout"));
const EmbeddedPixCheckout=pixViews[layout];
const catalog:Catalog={id:"shop",slug:"loja-teste",sales_mode:"storefront",theme:{name:"Loja Teste",layoutId:layout},products:[]};
function Harness(){
 const [session,setSession]=useState<PixSession|null>(null);
 const [done,setDone]=useState(false);
 const bag=layout==="premium-masculino"?"pm-bag":"vs-bag";
 return <Suspense fallback={null}><div data-layout-bag={layout}><main className={bag} data-bag-parts={bag} style={{position:"static",width:"100%",maxWidth:560,margin:"auto",display:"block",height:"auto",... (layout==="premium-masculino"?{"--pm-accent":"#284336","--pm-ink":"#ffffff"}:{})}}>
 {done?<h2>Compra concluída</h2>:session?<EmbeddedPixCheckout slug={catalog.slug} session={session} onFinish={paid=>{setSession(null);setDone(paid);}}/>:
 <StorefrontCheckoutForm catalog={catalog} cart={{"40000000-0000-4000-8000-000000000001":1}} subtotal={100} manualDelivery={new URLSearchParams(location.search).has("manualDelivery")} pixEnabled cardPublicKey="TEST-0123456789abcdef" onPixSession={setSession}/>}
 </main></div></Suspense>;
}
export async function mountCheckoutHarness(){
 await (layout==="premium-masculino"?import("../../src/features/storefront/layouts/premium-masculino/bag"):layout==="classico"?import("../../src/features/storefront/layouts/classico/bag"):layout==="colecoes"?import("../../src/features/storefront/layouts/segments/bag"):import("../../src/features/storefront/layouts/vitrine2/bag"));
 document.body.innerHTML='<div id="checkout-test-root"></div>';
 createRoot(document.getElementById("checkout-test-root")!).render(<Harness/>);
}

