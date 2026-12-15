import {lazy,Suspense} from "react";
import {getThemeId} from "../config/defaults";
import type {BagProps} from "./bag-model";
const bags={classico:lazy(()=>import("../layouts/classico/bag").then(m=>({default:m.ShoppingBag}))),colecoes:lazy(()=>import("../layouts/segments/bag").then(m=>({default:m.ShoppingBag}))),vitrine2:lazy(()=>import("../layouts/vitrine2/bag").then(m=>({default:m.ShoppingBag})))};
export function ShoppingBag(props:BagProps){const Bag=bags[getThemeId(props.catalog.theme.layoutId)];return <Suspense fallback={null}><Bag {...props}/></Suspense>}
