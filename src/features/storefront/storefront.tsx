import type { PublicListingControls } from "./shared/use-public-catalog-listing";
import type { AddVariants } from "./shared/multi-variant";
import { ClassicStorefront } from "./layouts/classico/storefront";
import { StoreFooter } from "./shared/store-footer";
import { getThemeId } from "./config/defaults";
import { SegmentedStorefront } from "./layouts/segments/storefront";
import type { Catalog } from "../../lib/catalog";
import type { AddProduct } from "./shared/product";
import type { PublicCheckoutStatus } from "../storefront-checkout/status-contract";
import "./shared/palette.css";
import "./shared/type.css";
import { VitrineHome } from "./layouts/vitrine2/home";
type Props = { catalog: Catalog; productId?: string; onAdd?: AddProduct; onAddMany?:AddVariants; onOpenBag?: () => void; cartCount?: number; preview?: boolean; checkoutStatus?: PublicCheckoutStatus; listing?:PublicListingControls };
export function Storefront(props: Props) {
  if (props.catalog.theme.layoutId === "vitrine2") return <VitrineHome key={props.catalog.slug} {...props}/>;
  return <>{getThemeId(props.catalog.theme.layoutId) === "colecoes"
    ? <SegmentedStorefront key={props.catalog.slug} {...props}/>
    : <ClassicStorefront key={props.catalog.slug} {...props}/>}<StoreFooter catalog={props.catalog} preview={props.preview}/></>;
}
