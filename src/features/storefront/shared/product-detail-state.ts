import { useState } from "react";
import type { Product } from "../../../lib/catalog";
import { quantityDraft, quantityValue } from "../../../lib/numeric-input";
import { productPhotoSources } from "../../../lib/product-photo";
import { selectedFeedVariant } from "../../google-feed/feed-format";
import { variantChoices } from "./variant-axes";
import { maxVariantQuantity } from "./multi-variant";

/** Headless selection: same stock/variant/quantity and media behavior for either view. */
export function useProductDetailState(product:Product,requested:string){
 const [id,setId]=useState(()=>selectedFeedVariant(requested,product.variants) ?? (product.variants.find(v=>v.stock>0) ?? product.variants[0])?.id);
 const [photo,setPhoto]=useState<string>();
 const [quantityInput,setQuantityInput]=useState("");
 const variant=product.variants.find(v=>v.id===id);
 const stock=variant?.stock??0;
 const quantity=quantityValue(quantityInput,Math.min(stock,maxVariantQuantity));
 const photos=productPhotoSources(product);
 const active=photo||variant?.photo||photos[0];
 const selectVariant=(next:string)=>{setId(next);setQuantityInput("");setPhoto(undefined);};
 const {groups,optionGroups,hasSize,showOptions}=variantChoices(product.variants,id);
 const changeQuantity=(delta:number)=>setQuantityInput(String(delta<0?Math.max(1,quantity+delta):Math.min(stock,maxVariantQuantity,quantity+delta)));
 const editQuantity=(value:string)=>setQuantityInput(quantityDraft(value,Math.min(stock,maxVariantQuantity),1));
 return {id,variant,stock,quantity,quantityLimit:Math.min(stock,maxVariantQuantity),quantityInputMax:Math.max(1,stock),photos,active,setPhoto,selectVariant,groups,optionGroups,hasSize,showOptions,quantityInput,changeQuantity,editQuantity};
}
