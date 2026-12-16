import { PreviewImage } from "../../features/security-foundation/private-preview";
import { motion, AnimatePresence, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Button } from "../../ui";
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
  return <div className="pt-editor-stack" data-area="banner">
    <h3 className="pt-editor-legend">Banners ({urls.length}/{maxBanners})</h3>
    <p className="ui-muted">Use imagens horizontais de mesma proporção, como 1600 × 600 px. Até 5 MB por imagem. A ordem define a sequência da vitrine.</p>
    <ol className="pt-editor-list">
      <AnimatePresence initial={false}>{urls.map((url, index) => <motion.li className="pt-editor-banner-item" layout={!reduce} initial={reduce?false:{opacity:0,y:8}} animate={{opacity:1,y:0}} exit={reduce?{opacity:0}:{opacity:0,scale:.96}} transition={{duration:reduce?0:.24}} key={url}>
        <PreviewImage className="pt-editor-media-image" src={url} alt={`Banner ${index+1}`} />
        <div className="pt-editor-media-actions">
          <strong>Banner {index+1}{index === 0 && " · Principal"}</strong>
          <Button type="button" className="pt-editor-icon-button" disabled={busy || index===0} aria-label={`Mover banner ${index+1} para cima`} onClick={() => save(moveBanner(urls,index,index-1))}><ArrowUp size={18}/></Button>
          <Button type="button" className="pt-editor-icon-button" disabled={busy || index===urls.length-1} aria-label={`Mover banner ${index+1} para baixo`} onClick={() => save(moveBanner(urls,index,index+1))}><ArrowDown size={18}/></Button>
          <Button type="button" className="pt-editor-icon-button" disabled={busy} aria-label={`Remover banner ${index+1}`} onClick={() => save(urls.filter(item=>item!==url))}><Trash2 size={18}/></Button>
        </div>
      </motion.li>)}</AnimatePresence>
    </ol>
    {urls.length < maxBanners && <MediaField foundation imageKind="banner" db={db} shop={shop} area="product" count={maxBanners-urls.length}
      label={<><Upload size={16} aria-hidden="true"/> {urls.length ? "Adicionar banners" : "Enviar banner"}</>}
      onUploadChange={value => {setBusy(value); onUploadChange(value);}}
      onUploaded={uploaded => save([...urls,...uploaded])}/>}
    {urls.length >= maxBanners && <p className="ui-muted">Limite de banners atingido. Remova um para adicionar outro.</p>}
  </div>;
}
