import type { Product, Variant } from "../../../lib/catalog";
import type { FooterSettings } from "../config/footer";
export function productInformationData(product:Product,variant?:Variant,footer?:FooterSettings){
 const specs=Object.entries(variant?.attributes??{}).filter(([key])=>!["cor","tamanho"].includes(key.toLowerCase()));
 return {specs,hasInformation:Boolean(product.description||specs.length||footer?.measures||footer?.returns||footer?.shipping)};
}
