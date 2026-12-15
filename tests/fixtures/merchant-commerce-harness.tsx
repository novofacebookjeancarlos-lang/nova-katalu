import {createRoot} from "react-dom/client";
import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {Catalog} from "../../src/lib/catalog";
import type {MerchantProduct} from "../../src/components/merchant/types";
import {ActionFeedbackProvider} from "../../src/ui/vitrina/action-feedback";
import {MerchantShipping} from "../../src/features/storefront-checkout/merchant-shipping";
import {Inventory} from "../../src/components/merchant/inventory";
import {MerchantIntegrations} from "../../src/features/commerce/merchant-integrations";
import "../../src/styles.css";
import "../../src/styles/remote-workspace.css";
import "../../src/styles/remote-merchant-components.css";
import "./merchant-commerce-harness.css";

const shop="20000000-0000-4000-8000-000000000001";
const product="30000000-0000-4000-8000-000000000001";
const variant="40000000-0000-4000-8000-000000000001";
const products=[{
  id:product,store_id:shop,name:"Tênis Ritmo Azul",description:"Conforto para o dia a dia",
  photos:["/store-demos/moda-4-1.webp"],visible:true,
  price_cents:12990,category_id:null,sku:"TR-BL-39",barcode:null,
  variants:[{id:variant,product_id:product,store_id:shop,label:"Azul / 39",stock:5,sku:"TR-BL-39",price_cents:12990,photo:null,attributes:{cor:"Azul",tamanho:"39"}}],
}] as unknown as MerchantProduct[];
const initialCatalog={id:shop,slug:"teste-comercio",sales_mode:"storefront",
  theme:{name:"Ateliê Exemplo",whatsapp:"5562999999999",layoutId:"classico",settings:{originPostalCode:"",allowPickup:true}},
  products} as unknown as Catalog;
let available=5;
let shipping={originPostalCode:"",allowPickup:true};
const history:Array<{id:string;variant_id:string;delta:number;balance:number;reason:string;created_at:string}>=[];
const operations=new Map<string,number>();
let savedCount=0;
let deliveryMode:"payment_only"|"payment_and_shipping"|"whatsapp"|null=null;
let failNext=false;
const exposed={get savedCount(){return savedCount},get stock(){return available},get deliveryMode(){return deliveryMode},
  failNext(){failNext=true;},get history(){return history.slice();}};
(window as Window&{__commerceHarness?:typeof exposed}).__commerceHarness=exposed;
const db={
  auth:{async getSession(){return {data:{session:{access_token:"synthetic-test-only"}}};}},
  from(table:string){
    const chain={
      select(_fields:string){return chain;},eq(_field:string,_value:string){return chain;},
      order(_key:string,_options?:unknown){return chain;},
      limit(_n:number){return chain;},
      upsert(_value:unknown){return chain;},
      is(_field:string,_value:unknown){return chain;},
      range(_from:number,_to:number){return chain;},
      abortSignal(_signal:AbortSignal){return chain;},
      single(){return Promise.resolve({data:table==="stores"?{checkout_delivery_mode:deliveryMode}:null,error:null});},
      then(resolve:(v:unknown)=>unknown,reject?:(e:unknown)=>unknown){
        const data=table==="storefront_shipping_products"?[]:
          table==="stock_adjustments"?history.slice():table==="products"?products:[];
        return Promise.resolve({data,error:null}).then(resolve,reject);
      },
    };
    return chain;
  },
  async rpc(name:string,args:Record<string,unknown>){
    if(failNext){failNext=false;return {data:null,error:{message:"Simulação de erro de rede"}};}
    if(name==="commerce_connection_status"){
      await new Promise(resolve=>setTimeout(resolve,150));
      return {data:window.location.search.includes("integrations=connected")
        ?[{provider:"mercadopago",connected_at:new Date().toISOString(),expires_at:new Date(Date.now()+3600000).toISOString()}]
        :[],error:null};
    }
    if(name==="save_checkout_delivery_mode"){
      if(args.shop!==shop||args.expected_mode!==deliveryMode)return {data:null,error:{message:"STORE_CONCURRENT_EDIT",code:"P0001"}};
      if(args.mode!=="payment_only"&&args.mode!=="payment_and_shipping"&&args.mode!=="whatsapp")return {data:null,error:{message:"Modo de checkout inválido"}};
      deliveryMode=args.mode;
      return {data:deliveryMode,error:null};
    }
    if(name==="save_store_shipping_settings_cas"){
      if(args.p_expected_origin!==shipping.originPostalCode||
        args.p_expected_pickup!==shipping.allowPickup)
        return {data:null,error:{message:"STORE_CONCURRENT_EDIT"}};
      shipping={originPostalCode:String(args.origin_postal_code??""),
        allowPickup:args.allow_pickup===true};
      savedCount++;
      return {data:{...shipping,active:true},error:null};
    }
    if(name==="adjust_catalog_stock_with_operation"){
      const id=String(args.operation_id);
      if(!operations.has(id)){
        const quantity=Number(args.quantity);
        if(available+quantity<0)return {data:null,error:{message:"Saldo insuficiente"}};
        available+=quantity;operations.set(id,available);
        history.unshift({id,variant_id:variant,delta:quantity,balance:available,
          reason:String(args.reason),created_at:new Date().toISOString()});
      }
      savedCount++;
      return {data:operations.get(id),error:null};
    }
    return {data:null,error:{message:"RPC não simulada"}};
  },
} as unknown as SupabaseClient;
function Harness(){
  const [tab,setTab]=useState<"frete"|"estoque"|"integracoes">("frete");
  const [catalog,setCatalog]=useState<Catalog>(initialCatalog);
  const [merchantProducts,setMerchantProducts]=useState(products);
  const refreshInventory=async()=>{
    setMerchantProducts(previous=>previous.map(product=>({
      ...product,variants:product.variants.map(variant=>({...variant,stock:available})),
    })));
  };
  return <ActionFeedbackProvider>
    <div className="merchant-content" style={{margin:"auto",maxWidth:1080,padding:"clamp(14px,3vw,32px)",minHeight:"100dvh",background:"#f3f5f9"}}>
      <header className="commerce-harness-header">
        <div>
          <h1>Operação comercial</h1>
          <p>Configure pagamentos, entregas e o estoque da sua loja.</p>
        </div>
      </header>
      <nav className="commerce-harness-nav" aria-label="Seções da operação comercial">
        {([
          ["frete","Frete e retirada"],
          ["estoque","Estoque"],
          ["integracoes","Integrações"],
        ] as const).map(([id,label])=>
          <button key={id} type="button" aria-current={tab===id?"page":undefined}
            aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}</button>
        )}
      </nav>
      {tab==="frete"?
        <MerchantShipping db={db} catalog={catalog} update={values=>setCatalog(c=>({...c,theme:{...c.theme,...values}}))}/>:
        tab==="integracoes"?<MerchantIntegrations db={db} storeId={shop}/>:
        <Inventory db={db} shop={shop} products={merchantProducts} refresh={refreshInventory}
          notify={()=>{}}/>}
    </div>
  </ActionFeedbackProvider>;
}
export function mountMerchantCommerceHarness(){
  document.body.innerHTML='<div id="commerce-merchant-root"></div>';
  createRoot(document.getElementById("commerce-merchant-root")!).render(<Harness/>);
}
