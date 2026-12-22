import type { Product as CatalogProduct } from "../../../../lib/catalog";
import { productPhotoSources } from "../../../../lib/product-photo.ts";
import { availableRailViews } from "../../../../lib/rail-view-metadata.ts";
import { colorSwatch } from "../../../../lib/variant-colors.ts";
import { fashionAttributes } from "../../shared/variant-axes.ts";
import { getDisplayPrice } from "../../shared/display-price.ts";
import { PRODUCTS, type Colorway, type GarmentKind, type Product } from "./data/products.ts";
function kindOf(p:CatalogProduct):GarmentKind {
 const name=(p.name+" "+p.category).toLowerCase();
 return /time|jersey|futebol/.test(name)?"jersey":/moletom|hoodie/.test(name)?"hoodie":/regata/.test(name)?"tank":/manga longa/.test(name)?"longsleeve":"tee";
}
export function colorName(v:CatalogProduct["variants"][number]){return fashionAttributes(v).Cor??"Única";}
export function showroomProduct(p:CatalogProduct,showPrice:boolean):Product{
 const source=PRODUCTS.find(d=>"showroom-demo-"+d.id===p.id);
 const amount=showPrice?getDisplayPrice(p):null;
 const price=amount==null?null:amount/100;
 if(source&&!p.photos.length)return {...source,id:p.id,title:p.name,price,details:p.description?[p.description]:[]};
 const names=[...new Set(p.variants.map(colorName))];
 const colors:Colorway[]=(names.length?names:["Única"]).map((name,i)=>({id:name,name,code:String(i+1).padStart(2,"0"),hex:colorSwatch(name)??"#949494",ink:"#171717"}));
 const views=availableRailViews(p.rail_views,p.photos);
 const images:Product["images"]={};
 for(const c of colors){
  const variant=p.variants.find(v=>colorName(v)===c.name&&v.photo);
  const front=variant?.photo??(colors.length===1?(views[0]?.front??productPhotoSources(p)[0]):undefined);
  const view=views.find(v=>v.front===front);
  if(front&&p.photos.includes(front))images[c.id]={front,back:view?.back,hanger:view?.hanger??false};
 }
 // An unclassified gallery image is a generic product photo, not evidence of a color or back view.
 if(!Object.values(images).some(v=>v?.front)&&p.photos[0])images[colors[0]!.id]={front:p.photos[0],hanger:false};
 return {id:p.id,title:p.name,kind:kindOf(p),colors,price,weight:1,print:{front:"none",back:"none"},real:true,details:p.description?[p.description]:[],images};
}
