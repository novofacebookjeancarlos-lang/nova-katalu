import { ClassicStorefront } from "./layouts/classico/storefront";
import { StoreFooter } from "./shared/store-footer";
import { getThemeId } from "./config/defaults";
import { SegmentedStorefront } from "./layouts/segments/storefront";
import "./shared/palette.css";
import "./shared/type.css";
import { VitrineHome } from "./layouts/vitrine2/home";
import type { StorefrontProps } from "./shared/contracts";
export function Storefront(props: StorefrontProps) {
  if (props.catalog.theme.layoutId === "vitrine2") return <VitrineHome key={props.catalog.slug} {...props}/>;
  return <>{getThemeId(props.catalog.theme.layoutId) === "colecoes"
    ? <SegmentedStorefront key={props.catalog.slug} {...props}/>
    : <ClassicStorefront key={props.catalog.slug} {...props}/>}<StoreFooter catalog={props.catalog} preview={props.preview}/></>;
}
