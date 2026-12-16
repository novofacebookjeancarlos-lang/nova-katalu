import { lazy, Suspense, useId } from "react";
import { StoreFooter } from "./shared/store-footer";
import { getThemeId } from "./config/defaults";
import { activeBuilder,builderTheme } from "./config/builder";
import { catalogBuilderCSS } from "./config/builder-visuals";
import "./shared/type.css";
import type { StorefrontProps } from "./shared/contracts";
const ClassicStorefront = lazy(() => import("./layouts/classico/storefront").then(m => ({ default: m.ClassicStorefront })));
const SegmentedStorefront = lazy(() => import("./layouts/segments/storefront").then(m => ({ default: m.SegmentedStorefront })));
const VitrineHome = lazy(() => import("./layouts/vitrine2/home").then(m => ({ default: m.VitrineHome })));
export function Storefront(props: StorefrontProps) {
  const instance="catalog-builder-"+useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const layout=getThemeId(props.catalog.theme.layoutId);
  const builder=activeBuilder(props.catalog.theme,props.catalog.sales_mode);
  const catalog={...props.catalog,theme:builderTheme(props.catalog.theme,props.catalog.sales_mode)};
  const resolved={...props,catalog};
  const content=layout==="vitrine2"?<VitrineHome key={catalog.slug} {...resolved}/>:<div data-layout-boundary={layout}>
    {layout==="colecoes"?<SegmentedStorefront key={catalog.slug} {...resolved}/>:<ClassicStorefront key={catalog.slug} {...resolved}/>}
    <StoreFooter catalog={catalog} preview={props.preview}/>
  </div>;
  const css=catalogBuilderCSS(builder,layout,instance);
  return <Suspense fallback={<p role="status">Carregando vitrine…</p>}>{builder?<div data-builder-instance={instance} style={{containerType:"inline-size",containerName:instance,minWidth:0,width:"100%"}}><style>{css}</style>{content}</div>:content}</Suspense>;
}
