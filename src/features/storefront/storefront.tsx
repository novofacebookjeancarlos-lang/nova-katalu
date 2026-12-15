import { lazy, Suspense } from "react";
import { StoreFooter } from "./shared/store-footer";
import { getThemeId } from "./config/defaults";
import "./shared/palette.css";
import "./shared/type.css";
import type { StorefrontProps } from "./shared/contracts";

const ClassicStorefront = lazy(() => import("./layouts/classico/storefront").then(m => ({ default: m.ClassicStorefront })));
const SegmentedStorefront = lazy(() => import("./layouts/segments/storefront").then(m => ({ default: m.SegmentedStorefront })));
const VitrineHome = lazy(() => import("./layouts/vitrine2/home").then(m => ({ default: m.VitrineHome })));

export function Storefront(props: StorefrontProps) {
  if (props.catalog.theme.layoutId === "vitrine2") return <Suspense fallback={<p role="status">Carregando vitrine…</p>}><VitrineHome key={props.catalog.slug} {...props}/></Suspense>;
  const layout=getThemeId(props.catalog.theme.layoutId);
  return <Suspense fallback={<p role="status">Carregando vitrine…</p>}><div data-layout-boundary={layout}>
    {layout === "colecoes" ? <SegmentedStorefront key={props.catalog.slug} {...props}/>
    : <ClassicStorefront key={props.catalog.slug} {...props}/>}<StoreFooter catalog={props.catalog} preview={props.preview}/></div></Suspense>;
}
