import type {Product} from "../../../../lib/catalog";
import {colorSwatch} from "../../../../lib/variant-colors.ts";
import {fashionAttributes,fashionValues} from "../../shared/variant-axes.ts";

/** Only real, sellable variants participate in the collection card. */
export function cardAvailability(product:Product){
 const rows=product.variants.filter(variant=>variant.stock>0).map(variant=>({variant,attrs:fashionAttributes(variant)}));
 const colors=fashionValues(rows,"Cor").map(value=>({value,swatch:colorSwatch(value)??colorSwatch(value.replace(/\s+/g,"-"))}));
 return {inStock:rows.length>0,colors,sizes:fashionValues(rows,"Tamanho")};
}
