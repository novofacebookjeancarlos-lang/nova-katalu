import {createRoot} from "react-dom/client";
import {createRootRoute,createRoute,createRouter,createMemoryHistory,RouterProvider,Outlet} from "@tanstack/react-router";
import {StorefrontPreview} from "../../src/components/merchant/storefront-preview";
import {getStoreDemo} from "../../src/features/storefront/demo/catalogs";
import type {Catalog} from "../../src/lib/catalog";
import "../../src/styles.css";
const params=new URLSearchParams(location.search);
const mode=params.get("mode")??"casa";
const demo=getStoreDemo(mode==="esporte"?"~vitrine2":"~classico")!;
const hidden=mode==="restrito";
const palette=mode==="escuro"?{background:"#131722",surface:"#212938",text:"#f6f7fc",primary:"#83bdf8",promotion:"#ffabb2"}:{background:"#fff7ee",surface:"#ffffff",text:"#291e18",primary:"#b23b16",promotion:"#962630"};
const url=(path:string)=>new URL(path,location.origin).href;
const cover=url(demo.products[0].photos[0]);
const source:Catalog={...demo,theme:{...demo.theme,layoutId:"classico",font:mode==="esporte"?"urbano":"classico",name:mode==="esporte"?"Esporte • prova de editor":"Casa • prova de editor",palette,logo:cover,banners:[url(demo.theme.banner!),url(demo.products[1].photos[0])],
 settings:{...demo.theme.settings,announcement:"Mensagem configurada pelo lojista",showSearch:!hidden,showCategories:!hidden,showPrice:!hidden,purchaseMode:hidden?"browse":"bag",footer:{delivery:true,pickup:true,payments:["pix"],returns:"Consulte as condições de troca."}},
 settingsByLayout:{classico:{columns:5,departmentTitle:"Departamentos personalizados",productsTitle:"Produtos personalizados",middleBanner:url(demo.theme.banner!),bottomBanner:url(demo.theme.banner!),sections:hidden?["products"]:["banner","categories","products"],showRelated:!hidden}}},
 categoryPhotos:{[demo.products[0].category!]:cover}};
const root=createRootRoute({component:Outlet});
const device=params.get("device")==="mobile"?"mobile":undefined;
const index=createRoute({getParentRoute:()=>root,path:"/",component:()=> <div className="katalu-admin"><StorefrontPreview catalog={source} device={device}/></div>});
const shop=createRoute({getParentRoute:()=>root,path:"/loja/$slug",component:Outlet});
const product=createRoute({getParentRoute:()=>shop,path:"produto/$product",component:()=>null});
const router=createRouter({routeTree:root.addChildren([index,shop.addChildren([product])]),history:createMemoryHistory({initialEntries:["/"]})});
createRoot(document.getElementById("root")!).render(<RouterProvider router={router}/>);
