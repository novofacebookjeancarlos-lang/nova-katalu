import {createRoot} from "react-dom/client";
import {createRootRoute,createRoute,createRouter,createMemoryHistory,RouterProvider} from "@tanstack/react-router";
import {Overview} from "../../src/components/merchant/overview";
import type {MerchantOverview} from "../../src/components/merchant/use-merchant-overview";
import "../../src/styles.css";
import "../../src/components/merchant/workspace.css";
const empty:MerchantOverview={pending:0,sold:0,revenue:0,orders:0,products:0,visible:0,categories:0,daily:[],recent:[],featured:[]};
const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const full:MerchantOverview={pending:3,sold:27,revenue:153450,orders:30,products:689,visible:675,categories:18,daily:[{day,value:153450,count:27}],recent:[{id:"1",buyer:"Cliente de exemplo com nome longo",order_code:"1234",status:"paid",total_cents:12990,created_at:new Date().toISOString(),confirmed_at:new Date().toISOString()},{id:"2",buyer:"Maria de teste",order_code:"1235",status:"requested",total_cents:8900,created_at:new Date().toISOString(),confirmed_at:null}],featured:[{id:"1",name:"Camisa esportiva azul",photo:null},{id:"2",name:"Conjunto de treino",photo:null}]};
const root=createRootRoute();
const route=createRoute({getParentRoute:()=>root,path:"/painel",component:()=> <div data-admin-appearance="tailadmin" style={{padding:16,marginLeft:window.innerWidth>=1280?240:0}}><Overview summary={location.search.includes("empty")?empty:full} slug="demo" published={!location.search.includes("empty")}/></div>});
const router=createRouter({routeTree:root.addChildren([route]),history:createMemoryHistory({initialEntries:["/painel"]})});
export function mount(){createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);}
