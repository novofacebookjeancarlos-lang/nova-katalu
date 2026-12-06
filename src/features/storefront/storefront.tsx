import type { AddVariants } from "./shared/multi-variant";
import { ClassicStorefront } from "./layouts/classico/storefront";
import { StoreFooter } from "./shared/store-footer";
import { getThemeId } from "./config/defaults";
import { SegmentedStorefront } from "./layouts/segments/storefront";
import type { Catalog } from "../../lib/catalog";
import type { AddProduct } from "./shared/product";
import "./shared/store.css";
import "./shared/type.css";
import "./shared/palette.css";
type Props = { catalog: Catalog; productId?: string; onAdd?: AddProduct; onAddMany?:AddVariants; onOpenBag?: () => void; cartCount?: number; preview?: boolean };
export function Storefront(props: Props) {
  return <>{getThemeId(props.catalog.theme.layoutId) === "colecoes"
    ? <SegmentedStorefront key={props.catalog.slug} {...props}/>
    : <ClassicStorefront key={props.catalog.slug} {...props}/>}<StoreFooter catalog={props.catalog} preview={props.preview}/></>;
}
