import type { Product } from "../../../../lib/catalog";
import { productPhotoSources } from "../../../../lib/product-photo.ts";

// Only explicitly named front/side/back cutouts are classified.
// Ordinary merchant uploads do not carry angle metadata yet.
export function railMedia(product: Product, preferred?: string) {
  const photos = productPhotoSources(product,preferred?{photo:preferred}:undefined);
  const front = photos[0];
  const prefix = front?.startsWith("/store-demos/premium-masculino/") && front.endsWith("-front.webp")
    ? front.slice(0,-"-front.webp".length) : undefined;
  const side = prefix && photos.includes(prefix + "-side.webp") ? prefix + "-side.webp" : null;
  const back = prefix && photos.includes(prefix + "-back.webp") ? prefix + "-back.webp" : null;
  const angleMedia = Boolean(side && back);
  const views = angleMedia
    ? [{ src: front!, label: "Frente" }, { src: side!, label: "Lateral" }, { src: back!, label: "Costas" }]
    : photos.map((src,index) => ({src,label:index===0?"Foto principal":`Foto ${index+1}`}));
  return { front, side: angleMedia ? side : null, back: angleMedia ? back : null, angleMedia, views };
}

// Retained for the previous simulation's rollback tests, not the active rail.
export function railProfile(angle: number, rest: number) {
  const fraction = Math.min(1, Math.max(0, Math.abs(angle / rest)));
  const t = Math.min(1, Math.max(0, (fraction - 0.15) / 0.70));
  return t * t * (3 - 2 * t);
}
