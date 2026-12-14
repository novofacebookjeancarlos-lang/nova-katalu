import { PreviewImage } from "../../features/security-foundation/private-preview";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { useState } from "react";
import "./banner-manager.css";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowDown, ArrowUp, Trash2, Upload } from "lucide-react";
import type { Theme } from "../../lib/catalog";
import { bannerPatch, getBanners, maxBanners, moveBanner } from "../../features/storefront/config/banners";
import { MediaField } from "../media-field";
export function BannerManager({db, shop, theme, update, onUploadChange}: {
  db: SupabaseClient; shop: string; theme: Theme; update: (values: Partial<Theme>) => void;
  onUploadChange: (busy: boolean) => void;
}) {
  const reduce=useReducedMotion();
  const urls = getBanners(theme);
  const [busy, setBusy] = useState(false);
  const save = (next: string[]) => update(bannerPatch(next));
  return <div className="appearance-upload banner-manager" data-area="banner">
    <h3>Banners ({urls.length}/{maxBanners})</h3>
    <p>Use imagens horizontais de mesma proporção, como 1600 × 600 px. Até 5 MB por imagem. A ordem define a sequência da vitrine.</p>
    <ol className="banner-manager-list">
      <AnimatePresence initial={false}>{urls.map((url, index) => <motion.li layout={!reduce} initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={reduce?{opacity:0}:{opacity:0,scale:.96}} transition={{duration:reduce?0:.24}} key={url}>
        <PreviewImage src={url} alt={`Banner ${index+1}`} />
        <div className="banner-manager-actions">
          <strong>Banner {index+1}{index === 0 && " · Principal"}</strong>
          <button type="button" className="appearance-quiet" disabled={busy || index===0} aria-label={`Mover banner ${index+1} para cima`} onClick={() => save(moveBanner(urls,index,index-1))}><ArrowUp size={18}/></button>
          <button type="button" className="appearance-quiet" disabled={busy || index===urls.length-1} aria-label={`Mover banner ${index+1} para baixo`} onClick={() => save(moveBanner(urls,index,index+1))}><ArrowDown size={18}/></button>
          <button type="button" className="appearance-quiet" disabled={busy} aria-label={`Remover banner ${index+1}`} onClick={() => save(urls.filter(item=>item!==url))}><Trash2 size={18}/></button>
        </div>
      </motion.li>)}</AnimatePresence>
    </ol>
    {urls.length < maxBanners && <MediaField imageKind="banner" db={db} shop={shop} area="product" count={maxBanners-urls.length}
      label={<><Upload size={16} aria-hidden="true"/> {urls.length ? "Adicionar banners" : "Enviar banner"}</>}
      onUploadChange={value => {setBusy(value); onUploadChange(value);}}
      onUploaded={uploaded => save([...urls,...uploaded])}/>}
    {urls.length >= maxBanners && <p>Limite de banners atingido. Remova um para adicionar outro.</p>}
  </div>;
}
