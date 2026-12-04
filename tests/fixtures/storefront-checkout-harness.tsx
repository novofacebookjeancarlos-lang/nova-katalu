import {createRoot} from "react-dom/client";
import {useState} from "react";
import {StorefrontCheckoutForm} from "../../src/features/storefront-checkout/checkout-form";
import {EmbeddedPixCheckout,type PixSession} from "../../src/features/storefront-checkout/pix-checkout";
import type {Catalog} from "../../src/lib/catalog";
import "../../src/features/storefront/shared/bag.css";
const catalog:Catalog={id:"shop",slug:"loja-teste",sales_mode:"storefront",theme:{name:"Loja Teste",layoutId:"classico"},products:[]};
function Harness(){
 const [session,setSession]=useState<PixSession|null>(null);
 const [done,setDone]=useState(false);
 return <main className="vs-bag" style={{position:"static",width:"100%",maxWidth:560,margin:"auto",display:"block",height:"auto"}}>
 {done?<h2>Compra concluída</h2>:session?<EmbeddedPixCheckout slug={catalog.slug} session={session} onFinish={paid=>{setSession(null);setDone(paid);}}/>:
 <StorefrontCheckoutForm catalog={catalog} cart={{"40000000-0000-4000-8000-000000000001":1}} subtotal={100} pixEnabled cardPublicKey="TEST-0123456789abcdef" onPixSession={setSession}/>}
 </main>;
}
export function mountCheckoutHarness(){
 document.body.innerHTML='<div id="checkout-test-root"></div>';
 createRoot(document.getElementById("checkout-test-root")!).render(<Harness/>);
}
