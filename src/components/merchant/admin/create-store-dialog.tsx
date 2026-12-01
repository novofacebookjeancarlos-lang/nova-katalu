import { useRef, useState, type FormEvent } from "react";
import { Plus, Store, X } from "lucide-react";
import "./shell.css";
import { normalizeStoreSlug, validStoreSlug, storeAddress } from "../../../lib/host-routing";

export function CreateStoreDialog({ create }: { create: (slug: string) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const slug = normalizeStoreSlug(name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setError("");
    try {
      if (slug.length < 3 || !validStoreSlug(slug)) throw new Error("Escolha um nome válido e não reservado.");
      await create(slug);
      setName("");
      dialog.current?.close();
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar seu catálogo.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button type="button" className="merchant-create-trigger" onClick={() => { setError(""); dialog.current?.showModal(); address.current?.focus(); }}>
      <Plus size={18} aria-hidden="true" /> Começar meu catálogo
    </button>
    <dialog ref={dialog} className="merchant-dialog" aria-labelledby="new-shop-title" onCancel={event => { if (saving) event.preventDefault(); }}>
      <form onSubmit={submit}>
        <header><span className="merchant-dialog-icon"><Store size={21} aria-hidden="true" /></span>
          <button type="button" className="merchant-dialog-close" aria-label="Fechar" disabled={saving} onClick={() => dialog.current?.close()}><X size={19} /></button>
        </header>
        <h2 id="new-shop-title">Criar catálogo</h2>
        <label>Nome da sua marca
          <input ref={address} name="brand" required maxLength={100} value={name} onChange={event => setName(event.target.value)} placeholder="Minha loja" />
          {slug && <small>Endereço: {storeAddress(slug, import.meta.env.VITE_USELINK_BASE_DOMAIN ?? "")}</small>}
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" className="merchant-dialog-close" disabled={saving} onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" disabled={saving}>{saving ? "Criando…" : "Criar loja"}</button>
        </footer>
      </form>
    </dialog>
  </>;
}
