import { useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { uploadImage } from "../lib/media";

export function MediaField({ db, shop, area, count = 1, onUploaded, onUploadChange, label }: {
  db: SupabaseClient; shop: string; area: "logo" | "product"; count?: number; label?: ReactNode; onUploaded: (urls: string[]) => void; onUploadChange?: (busy: boolean) => void;
}) {
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState("");
  return <div><label className={label ? "media-picker" : undefined}>{label ?? (area === "logo" ? "Enviar logo" : "Enviar fotos")}
    <input className={label ? "sr-only" : undefined} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple={count > 1} disabled={busy}
      onChange={async event => {
        const input = event.currentTarget;
        const files = Array.from(input.files ?? []);
        input.value = "";
        if (!files.length) return;
        if (files.length > count) { setMessage(`Selecione até ${count} imagens.`); return; }
        setBusy(true);
        onUploadChange?.(true);
        setMessage("Enviando…");
        const urls: string[] = [];
        try {
          for (const file of files) urls.push(await uploadImage(db,shop,area,file));
          setMessage("Imagem enviada.");
        } catch (error) {
          setMessage(error instanceof Error ? error.message : "Não foi possível enviar a imagem.");
        } finally {
          if (urls.length) onUploaded(urls);
          setBusy(false);
          onUploadChange?.(false);
        }
      }} />
    </label><p role="status">{message}</p></div>;
}
