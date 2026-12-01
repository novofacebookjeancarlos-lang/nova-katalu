import { useRef, useState, type FormEvent } from "react";
import { Plus, Store, X } from "lucide-react";
import "./shell.css";

export function CreateStoreDialog({ create }: { create: (slug: string) => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setError("");
    try {
      await create(String(new FormData(form).get("slug")));
      dialog.current?.close();
      form.reset();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível criar a loja.");
    } finally {
      setSaving(false);
    }
  }

  return <>
    <button type="button" className="merchant-create-trigger" onClick={() => { setError(""); dialog.current?.showModal(); address.current?.focus(); }}>
      <Plus size={18} aria-hidden="true" /> Nova loja
    </button>
    <dialog ref={dialog} className="merchant-dialog" aria-labelledby="new-shop-title" onCancel={event => { if (saving) event.preventDefault(); }}>
      <form onSubmit={submit}>
        <header><span className="merchant-dialog-icon"><Store size={21} aria-hidden="true" /></span>
          <button type="button" className="merchant-dialog-close" aria-label="Fechar" disabled={saving} onClick={() => dialog.current?.close()}><X size={19} /></button>
        </header>
        <h2 id="new-shop-title">Criar loja</h2>
        <label>Endereço da nova loja
          <input ref={address} name="slug" required pattern="[a-z0-9][a-z0-9-]{1,62}[a-z0-9]" placeholder="minha-loja" />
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
