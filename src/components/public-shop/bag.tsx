import { Minus, Plus, X } from "lucide-react";
import type { FormEvent, RefObject } from "react";
import { money } from "../../lib/brand";
import type { Catalog } from "../../lib/catalog";
import { ProductImage } from "./product";

type Props = {
  dialog: RefObject<HTMLDialogElement | null>; catalog: Catalog; cart: Record<string, number>;
  change: (id: string, quantity: number) => void; order: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean; message: string; whatsapp: string;
};

export function ShoppingBag({ dialog, catalog, cart, change, order, busy, message, whatsapp }: Props) {
  const lines = catalog.products.flatMap(product => product.variants.filter(variant => cart[variant.id] > 0).map(variant => ({
    product, variant, quantity: cart[variant.id], unit: variant.price_cents ?? product.sale_price_cents ?? product.price_cents,
  })));
  const subtotal = lines.reduce((sum, line) => sum + line.unit * line.quantity, 0);
  return <dialog className="vs-bag" ref={dialog} aria-labelledby="vs-bag-title">
    <header><h2 id="vs-bag-title">Sua sacola</h2>
      <button className="vs-secondary" type="button" aria-label="Fechar sacola" onClick={() => dialog.current?.close()}><X size={20} aria-hidden="true" /></button>
    </header>
    <div className="vs-bag-lines">
      {lines.length ? <ul>{lines.map(({ product, variant, quantity, unit }) => <li key={variant.id}>
        <ProductImage src={variant.photo || product.photos[0]} />
        <div><strong>{product.name}</strong>{variant.label !== "Padrão" && <span>{variant.label}</span>}
          <div className="vs-actions">
            <button className="vs-secondary" type="button" aria-label={`Diminuir quantidade de ${product.name}`} disabled={busy || quantity <= 1}
              onClick={() => change(variant.id, quantity - 1)}><Minus size={16} aria-hidden="true" /></button>
            <span>{quantity}</span>
            <button className="vs-secondary" type="button" aria-label={`Aumentar quantidade de ${product.name}`} disabled={busy || quantity >= variant.stock}
              onClick={() => change(variant.id, quantity + 1)}><Plus size={16} aria-hidden="true" /></button>
            <button className="vs-remove" type="button" disabled={busy} aria-label={`Remover ${product.name}`} onClick={() => change(variant.id, 0)}>Remover</button>
          </div>
        </div><strong>{money(quantity * unit)}</strong>
      </li>)}</ul> : !whatsapp && <p>Sua sacola está vazia.</p>}
      {message && <p role="status">{message}</p>}
      {whatsapp && <a className="vs-primary" href={whatsapp}>Continuar pelo WhatsApp</a>}
    </div>
    {lines.length > 0 && <form className="vs-bag-order" onSubmit={order}>
      <div><strong>Subtotal</strong><strong>{money(subtotal)}</strong></div>
      <label>Seu nome<input name="buyer" required minLength={2} maxLength={120} autoComplete="name" /></label>
      <button className="vs-primary" disabled={busy}>{busy ? "Registrando pedido…" : "Registrar pedido para WhatsApp"}</button>
    </form>}
  </dialog>;
}
