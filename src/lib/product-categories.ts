import type {Product} from "./catalog";
export function productCategoryNames(product:Product):string[]{return product.categories ?? (product.category ? [product.category] : []);}
export function inProductCategory(product:Product,category:string):boolean{return productCategoryNames(product).includes(category);}
export function sharesProductCategory(a:Product,b:Product):boolean{return productCategoryNames(a).some(name=>inProductCategory(b,name));}
