import type { Product } from "../../../../lib/catalog";
import { productPhotoSources } from "../../../../lib/product-photo.ts";

// Views are named only for the bundled fictional catalogue. Merchant photos
// have no angle metadata yet; do not invent a side or a back for those items.
export function railMedia(product: Product) {
  const photos = [...new Set(product.photos.filter(src => typeof src === "string" && src.trim()).map(src => src.trim()))];
  const prefixes = Array.from({ length: 6 }, (_, index) => `/store-demos/premium-masculino/angles/peca-${index}`);
  const prefix = prefixes.find(candidate => photos[0] === candidate + "-front.webp");
  const side = prefix && photos.includes(prefix + "-side.webp") ? prefix + "-side.webp" : null;
  const back = prefix && photos.includes(prefix + "-back.webp") ? prefix + "-back.webp" : null;
  const sources = photos.length ? photos : productPhotoSources(product);
  const angleMedia = Boolean(side && back);
  const views = angleMedia
    ? [{ src: photos[0]!, label: "Frente" }, { src: side!, label: "Lateral" }, { src: back!, label: "Costas" }]
    : sources.map((src, index) => ({ src, label: index === 0 ? "Foto principal" : `Foto ${index + 1}` }));
  return { front: sources[0], side: angleMedia ? side : null, angleMedia, views };
}

// A side photograph is a separate image, not a front photograph rotated flat.
export function railProfile(angle: number, rest: number) {
  const fraction = Math.min(1, Math.max(0, Math.abs(angle / rest)));
  const t = Math.min(1, Math.max(0, (fraction - 0.15) / 0.70));
  return t * t * (3 - 2 * t);
}
