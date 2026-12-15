// Test-only mount of the real Appearance and the real owner save/publish hook.
// No theme or catalog injection: read the persisted owner row through Supabase JS.
import {createRoot} from "react-dom/client";
import {createRootRoute,createRoute,createRouter,createMemoryHistory,RouterProvider,Outlet} from "@tanstack/react-router";
import {createClient} from "@supabase/supabase-js";
import {useEffect,useState} from "react";
import {Appearance} from "../../src/components/merchant/appearance";
import {useShopEditorModel} from "../../src/components/merchant/use-shop-editor-model";
import {withLayoutSettingsPatch} from "../../src/components/merchant/layout-settings-patch";
import {ActionFeedbackProvider} from "../../src/ui/vitrina/action-feedback";
import {PrivatePreviewProvider} from "../../src/features/security-foundation/private-preview";
import type {Shop} from "../../src/components/merchant/shop-editor";
import "../../src/styles.css";
const params=new URLSearchParams(location.search);
const token=params.get("token")!;
const db=createClient("http://127.0.0.1:4301","fixture-anon",{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{headers:{Authorization:"Bearer "+token}}});
// Only Auth/R2 transport is synthetic; application uses the actual SDK query
// builder and canonical SQL RPCs. Token is recognized by the loopback adapter.
db.auth.getSession=async()=>({data:{session:{access_token:token} as any},error:null});
function Editor({store}:{store:Shop}){
 const model=useShopEditorModel({db,store,section:"configuracao",newProduct:false,subscriptionActive:true,onSaved:()=>{}});
 if(!model.dataReady||!model.hasCategoryData)return <p>Carregando editor real…</p>;
 if(model.loadFailed)return <p role="alert">Erro ao ler catálogo do editor</p>;
 return <PrivatePreviewProvider db={db} shop={store.id}><div className="katalu-admin">
  <Appearance db={db} catalog={model.catalog} categories={model.categories} refresh={model.refresh} update={model.updateTheme}
   updateLayout={(layout,patch)=>model.setTheme(current=>withLayoutSettingsPatch(current,layout,patch))}
   publish={model.publish} saving={model.savingStep}/>
  <output id="f03-save-status">{model.status}</output>
 </div></PrivatePreviewProvider>;
}
function Page(){
 const [store,setStore]=useState<Shop>();
 const [error,setError]=useState("");
 useEffect(()=>{void db.from("stores").select("id,slug,draft,onboarding_step,suspended_at,sales_mode").eq("id",params.get("shop")!).single().then(({data,error})=>error?setError(error.message):setStore(data as Shop))},[]);
 return error?<p role="alert">{error}</p>:store?<Editor store={store}/>:<p>Carregando loja…</p>;
}
const root=createRootRoute({component:()=> <ActionFeedbackProvider><Outlet/></ActionFeedbackProvider>});
const panel=createRoute({getParentRoute:()=>root,path:"/painel",component:Page});
const shop=createRoute({getParentRoute:()=>root,path:"/loja/$slug",component:Outlet});
const product=createRoute({getParentRoute:()=>shop,path:"produto/$product",component:()=>null});
const router=createRouter({routeTree:root.addChildren([panel,shop.addChildren([product])]),history:createMemoryHistory({initialEntries:["/painel"]})});
createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);
