import {availableRailViews} from "../../../../lib/rail-view-metadata.ts";
import type { Product } from "../../../../lib/catalog";
import { productPhotoSources } from "../../../../lib/product-photo.ts";

// Merchant metadata refers to the canonical gallery. Legacy demo names remain supported.
export function railMedia(product: Product, preferred?: string) {
  const photos = productPhotoSources(product,preferred?{photo:preferred}:undefined);
  const groups=availableRailViews(product.rail_views,product.photos);
  const selected=photos[0];
  const explicit=groups.find(view=>view.front===selected||view.back===selected||view.side===selected)??(!preferred?groups[0]:undefined);
  const front=explicit?.front??selected;
  const prefix = front?.startsWith("/store-demos/premium-masculino/") && front.endsWith("-front.webp")
    ? front.slice(0,-"-front.webp".length) : undefined;
  const side = explicit?.side ?? (prefix && photos.includes(prefix + "-side.webp") ? prefix + "-side.webp" : null);
  const back = explicit?.back ?? (prefix && photos.includes(prefix + "-back.webp") ? prefix + "-back.webp" : null);
  const angleMedia = Boolean(back);
  const views = angleMedia
    ? [{src:front!,label:"Frente"},...(side?[{src:side,label:"Lateral"}]:[]),{src:back!,label:"Costas"}]
    : photos.map((src,index) => ({src,label:index===0?"Foto principal":`Foto ${index+1}`}));
  return {front,side:angleMedia?side:null,back,angleMedia,views,hangerIncluded:explicit?.hanger??Boolean(prefix&&back)};
}

// Retained for the previous simulation's rollback tests, not the active rail.
export function railProfile(angle: number, rest: number) {
  const fraction = Math.min(1, Math.max(0, Math.abs(angle / rest)));
  const t = Math.min(1, Math.max(0, (fraction - 0.15) / 0.70));
  return t * t * (3 - 2 * t);
}

