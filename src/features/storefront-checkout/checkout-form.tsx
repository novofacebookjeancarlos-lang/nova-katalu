import {lazy,Suspense} from "react";
import {getThemeId} from "../storefront/config/defaults";
import type {CheckoutProps} from "./checkout-state";
const classicCheckout=lazy(()=>import("../storefront/layouts/classico/checkout-form").then(m=>({default:m.StorefrontCheckoutForm})));
const views={
 "premium-cosmeticos":classicCheckout,
 "premium-perfumaria":classicCheckout,
 "premium-showroom":lazy(()=>import("../storefront/layouts/classico/checkout-form").then(m=>({default:m.StorefrontCheckoutForm}))),
 "premium-masculino":lazy(()=>import("../storefront/layouts/premium-masculino/checkout-form").then(m=>({default:m.StorefrontCheckoutForm}))),
 classico:lazy(()=>import("../storefront/layouts/classico/checkout-form").then(m=>({default:m.StorefrontCheckoutForm}))),
 colecoes:lazy(()=>import("../storefront/layouts/segments/checkout-form").then(m=>({default:m.StorefrontCheckoutForm}))),
 vitrine2:lazy(()=>import("../storefront/layouts/vitrine2/checkout-form").then(m=>({default:m.StorefrontCheckoutForm}))),
};
export function StorefrontCheckoutForm(props:CheckoutProps){
 const View=views[getThemeId(props.catalog.theme.layoutId)];
 return <Suspense fallback={null}><View {...props}/></Suspense>;
}
