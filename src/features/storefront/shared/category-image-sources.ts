import type {Product} from "../../../lib/catalog";
export function categoryImageSources(products:readonly Product[],category:string,cover?:string|null):string[]{
 return [...new Set([...(cover?[cover]:[]),...products.filter(p=>p.category===category).flatMap(p=>[...p.photos,...p.variants.flatMap(v=>v.photo?[v.photo]:[])])]).values()].filter(s=>typeof s==="string"&&s.trim().length>0).slice(0,8);
}
