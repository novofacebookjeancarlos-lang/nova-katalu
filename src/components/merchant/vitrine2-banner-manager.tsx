import { useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ArrowDown, ArrowUp, Trash2, Upload } from "lucide-react";
import { PreviewImage } from "../../features/security-foundation/private-preview";
import { getBanners, getVitrine2Banners, maxBanners, moveBanner } from "../../features/storefront/config/banners";
import type { Theme } from "../../lib/catalog";
import { MediaField } from "../media-field";
import { UiIsland, Button } from "../../ui";

type Device = "desktop" | "mobile";
const devices = [
  { id: "desktop" as const, title: "Banners para computador", hint: "Imagens horizontais, recomendadas 1536 × 576 px." },
  { id: "mobile" as const, title: "Banners para celular", hint: "Imagens verticais, recomendadas 800 × 1000 px." },
];

export function Vitrine2BannerManager({ db, shop, theme, update, onUploadChange }: {
  db: SupabaseClient;
  shop: string;
  theme: Theme;
  update: (values: Partial<Theme>) => void;
  onUploadChange: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  function save(device: Device, urls: string[]) {
    const key = device === "desktop" ? "desktopBanners" : "mobileBanners";
    update({ settingsByLayout: {
      ...theme.settingsByLayout,
      vitrine2: { ...theme.settingsByLayout?.vitrine2, [key]: getBanners({ banners: urls }) },
    } });
  }
  return <UiIsland><div className="pt-editor-stack">
    <h3>Banners da Vitrine V2</h3>
    <p>As duas versões são independentes. Se não enviar um banner para um dispositivo, não aparece nenhum banner nele. Os outros layouts continuam usando os banners compartilhados.</p>
    {devices.map(({ id, title, hint }) => {
      const urls = getVitrine2Banners(theme, id);
      return <section key={id} className="pt-editor-media-card" data-device={id} aria-label={title}>
        <h4>{title} ({urls.length}/{maxBanners})</h4>
        <p>{hint} Até 5 MB por imagem. O primeiro banner aparece no topo; os seguintes, ao longo da home.</p>
        {urls.length === 0 && <p className="ui-muted">Nenhum banner cadastrado para {id === "mobile" ? "celular" : "computador"}.</p>}
        <ol className="pt-editor-list">
          {urls.map((url, index) => <li className="pt-editor-banner-item" key={url}>
            <PreviewImage className="pt-editor-media-image" src={url} alt={`Banner ${index + 1} para ${id === "mobile" ? "celular" : "computador"}`} />
            <div className="pt-editor-media-actions">
              <strong>Banner {index + 1}{index === 0 && " · Principal"}</strong>
              <Button type="button" className="pt-editor-icon-button" disabled={busy || index === 0}
                aria-label={`Subir banner ${index + 1} de ${title}`}
                onClick={() => save(id, moveBanner(urls, index, index - 1))}><ArrowUp size={18} /></Button>
              <Button type="button" className="pt-editor-icon-button" disabled={busy || index === urls.length - 1}
                aria-label={`Descer banner ${index + 1} de ${title}`}
                onClick={() => save(id, moveBanner(urls, index, index + 1))}><ArrowDown size={18} /></Button>
              <Button type="button" className="pt-editor-icon-button" disabled={busy}
                aria-label={`Remover banner ${index + 1} de ${title}`}
                onClick={() => save(id, urls.filter((_, position) => position !== index))}><Trash2 size={18} /></Button>
            </div>
          </li>)}
        </ol>
        {urls.length < maxBanners && <MediaField foundation imageKind="banner" db={db} shop={shop} area="product" count={maxBanners - urls.length}
          label={<><Upload size={16} aria-hidden="true" /> {urls.length ? "Adicionar banners" : "Enviar banner"} para {id === "mobile" ? "celular" : "computador"}</>}
          onUploadChange={value => { setBusy(value); onUploadChange(value); }}
          onUploaded={uploaded => save(id, [...urls, ...uploaded])} />}
        {urls.length >= maxBanners && <p>Limite atingido. Remova um banner para adicionar outro.</p>}
      </section>;
    })}
  </div></UiIsland>;
}
