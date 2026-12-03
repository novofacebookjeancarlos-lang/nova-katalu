import type { AddVariants } from "./shared/multi-variant";
import { ClassicStorefront } from "./layouts/classico/storefront";
import { StoreFooter } from "./shared/store-footer";
import { SupplementStorefront } from "./layouts/fitness/retail";
import { SegmentedStorefront } from "./layouts/segments/storefront";
import type { Catalog } from "../../lib/catalog";
import type { AddProduct } from "./shared/product";
import "./shared/store.css";
import "./shared/type.css";
import "./shared/palette.css";
type Props = { catalog: Catalog; productId?: string; onAdd?: AddProduct; onAddMany?:AddVariants; onOpenBag?: () => void; cartCount?: number; preview?: boolean };
export function Storefront(props: Props) {
  return <>{props.catalog.theme.layoutId === "classico"
    ? <ClassicStorefront key={props.catalog.slug} {...props}/>
    : props.catalog.theme.layoutId === "fitness"
    ? <SupplementStorefront key={props.catalog.slug} {...props}/>
    : <SegmentedStorefront key={props.catalog.slug + ":" + props.catalog.theme.layoutId} {...props}/>}<StoreFooter catalog={props.catalog} preview={props.preview}/></>;
}
