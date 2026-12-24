import {lazy,Suspense} from "react";
import {getThemeId} from "../config/defaults";
import type {BagProps} from "./bag-model";
const classicBag=lazy(()=>import("../layouts/classico/storefront").then(m=>({default:m.ShoppingBag})));
const bags={"premium-cosmeticos":classicBag,"premium-perfumaria":classicBag,"premium-showroom":lazy(()=>import("../layouts/classico/storefront").then(m=>({default:m.ShoppingBag}))),"premium-masculino":lazy(()=>import("../layouts/premium-masculino/bag").then(m=>({default:m.ShoppingBag}))),classico:lazy(()=>import("../layouts/classico/storefront").then(m=>({default:m.ShoppingBag}))),colecoes:lazy(()=>import("../layouts/segments/storefront").then(m=>({default:m.ShoppingBag}))),vitrine2:lazy(()=>import("../layouts/vitrine2/home").then(m=>({default:m.ShoppingBag})))};
export function ShoppingBag(props:BagProps){const Bag=bags[getThemeId(props.catalog.theme.layoutId)];return <Suspense fallback={null}><Bag {...props}/></Suspense>}
