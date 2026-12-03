import type {Catalog} from "../../../lib/catalog";
import {canonicalPageUrl} from "../../../lib/host-routing";

function secureImage(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:") return url.href;
  } catch {
    return undefined;
  }
}

export function storefrontHead(catalog: Catalog | null | undefined, productId: string | undefined, base: string, cutover: boolean) {
  const product = catalog?.products.find(item => item.id === productId);
  if (!catalog || catalog.id === "demo" || (productId && !product)) {
    return {meta:[{name:"robots",content:"noindex, follow"}]};
  }

  const title = product ? product.name + " | " + catalog.theme.name : catalog.theme.name;
  const description = (product?.description?.trim() || catalog.theme.headline?.trim() || "Confira o catálogo de " + catalog.theme.name)
    .replace(/\s+/g," ").slice(0,160);
  const path = "/loja/" + encodeURIComponent(catalog.slug) + (product ? "/produto/" + encodeURIComponent(product.id) : "");
  const page = new URL(path,"https://" + base);
  const canonical = (canonicalPageUrl(page,base,cutover) ?? page).href;
  const image = secureImage(product ? product.photos[0] : catalog.theme.logo || catalog.theme.banner);
  return {
    links:[{rel:"canonical",href:canonical}],
    meta:[
      {title},
      {name:"description",content:description},
      {property:"og:title",content:title},
      {property:"og:description",content:description},
      {property:"og:url",content:canonical},
      ...(image ? [{property:"og:image",content:image},{property:"og:image:alt",content:product?.name ?? title}] : []),
      ...(product ? [{"script:ld+json":{"@context":"https://schema.org","@type":"Product",name:product.name,description,url:canonical,...(image ? {image} : {})}}] : []),
    ],
  };
}
