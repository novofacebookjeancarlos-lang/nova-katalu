import { useId } from "react";
// Eager renderers keep their scoped CSS in the SSR route dependency graph.
// Rendering no longer suspends after the catalogue loader has resolved.
import { OriginalPerfumeDemo } from "./layouts/premium-beauty/original-perfume-demo";
import { BeautyStorefront } from "./layouts/premium-beauty/storefront";
import { PremiumShowroom } from "./layouts/premium-showroom/storefront";
import { PremiumMenswear } from "./layouts/premium-masculino/storefront";
import { ClassicStorefront } from "./layouts/classico/storefront";
import { SegmentedStorefront } from "./layouts/segments/storefront";
import { VitrineHome } from "./layouts/vitrine2/home";
import { StoreFooter } from "./shared/store-footer";
import { getThemeId } from "./config/defaults";
import { activeBuilder,builderTheme } from "./config/builder";
import { catalogBuilderCSS } from "./config/builder-visuals";
import "./shared/type.css";
import type { StorefrontProps } from "./shared/contracts";
export function Storefront(props: StorefrontProps) {
  const instance="catalog-builder-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const layout=getThemeId(props.catalog.theme.layoutId);
  if(layout==="premium-perfumaria" && props.catalog.id==="demo" && !props.productId && !props.preview) return <OriginalPerfumeDemo {...props}/>;
  const builder=activeBuilder(props.catalog.theme,props.catalog.sales_mode);
  const catalog={...props.catalog,theme:builderTheme(props.catalog.theme,props.catalog.sales_mode)};
  const resolved={...props,catalog};
  const content=layout==="vitrine2"?<VitrineHome key={catalog.slug} {...resolved}/>:<div data-layout-boundary={layout}>
    {layout==="premium-perfumaria"||layout==="premium-cosmeticos"?<BeautyStorefront key={catalog.slug} {...resolved}/>:layout==="premium-showroom"?<PremiumShowroom key={catalog.slug} {...resolved}/>:layout==="premium-masculino"?<PremiumMenswear key={catalog.slug} {...resolved}/>:layout==="colecoes"?<SegmentedStorefront key={catalog.slug} {...resolved}/>:<ClassicStorefront key={catalog.slug} {...resolved}/>}
    {layout!=="premium-masculino"&&layout!=="premium-showroom"&&<StoreFooter catalog={catalog} preview={props.preview}/>}
  </div>;
  const css=catalogBuilderCSS(builder,layout,instance);
  return builder?<div data-builder-instance={instance} style={{containerType:"inline-size",containerName:instance,minWidth:0,width:"100%"}}><style>{css}</style>{content}</div>:content;
}
