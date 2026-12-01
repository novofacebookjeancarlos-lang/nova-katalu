import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import type { FormEvent, RefObject } from "react";
import type { Catalog } from "../../lib/catalog";
import { money } from "../../lib/brand";

type Props = {
  dialog: RefObject<HTMLDialogElement | null>;
  catalog: Catalog;
  cart: Record<string, number>;
  change: (id: string, quantity: number) => void;
  order: (event: FormEvent<HTMLFormElement>) => void;
  busy: boolean;
  message: string;
  whatsapp: string;
};

export function AtelierBag({ dialog, catalog, cart, change, order, busy, message, whatsapp }: Props) {
  const items = catalog.products.flatMap(product => product.variants.filter(variant => cart[variant.id] > 0).map(variant => ({
    product, variant, quantity: cart[variant.id], unit: variant.price_cents ?? product.sale_price_cents ?? product.price_cents,
  })));
  const subtotal = items.reduce((total, item) => total + item.unit * item.quantity, 0);
  const close = () => dialog.current?.close();
  return <dialog ref={dialog} className="atelier-bag-drawer" aria-labelledby="atelier-bag-title" onClick={event => {
    if (event.target === event.currentTarget) close();
  }}>
    <div className="atelier-bag-body">
      <header className="atelier-bag-header">
        <div><ShoppingBag size={20} aria-hidden="true" /><h2 id="atelier-bag-title">Sua sacola</h2>
          <span>{items.reduce((sum, item) => sum + item.quantity, 0)}</span></div>
        <button autoFocus type="button" aria-label="Fechar sacola" onClick={close}><X size={21} aria-hidden="true" /></button>
      </header>
      <div className="atelier-bag-items">
        {items.length ? <ul>{items.map(({ product, variant, quantity, unit }) => {
          const photo = variant.photo || product.photos[0];
          return <li key={variant.id}>
            <div className="atelier-bag-photo">{photo && <img src={photo} alt="" />}</div>
            <div><strong>{product.name}</strong>{variant.label !== "Padrão" && <small>{variant.label}</small>}
              <div className="atelier-stepper">
                <button type="button" aria-label={`Diminuir quantidade de ${product.name}`} disabled={busy || quantity <= 1} onClick={() => change(variant.id, quantity - 1)}><Minus size={15} /></button>
                <span>{quantity}</span>
                <button type="button" aria-label={`Aumentar quantidade de ${product.name}`} disabled={busy || quantity >= variant.stock}
                  onClick={() => change(variant.id, quantity + 1)}><Plus size={15} /></button>
              </div>
            </div>
            <div className="atelier-bag-line-total"><strong>{money(unit * quantity)}</strong>
              <button type="button" aria-label={`Remover ${product.name}`} disabled={busy} onClick={() => change(variant.id, 0)}><Trash2 size={16} /></button>
            </div>
          </li>;
        })}</ul> : <div className="atelier-bag-empty"><ShoppingBag size={35} strokeWidth={1.4} /><h3>Sua sacola está vazia</h3>
          <button className="atelier-primary" type="button" onClick={close}>Continuar comprando</button></div>}
        {message && <p className="atelier-bag-message" role="status">{message}</p>}
        {whatsapp && <a className="atelier-primary" href={whatsapp}>Continuar pelo WhatsApp</a>}
      </div>
      {items.length > 0 && <form className="atelier-bag-summary" onSubmit={order}>
        <div className="atelier-bag-subtotal"><strong>Subtotal</strong><strong>{money(subtotal)}</strong></div>
        <label>Seu nome<input name="buyer" required minLength={2} maxLength={120} autoComplete="name" placeholder="Como podemos chamar você?" /></label>
        <label>Como quer fazer o pedido?<select name="mode"><option value="whatsapp">Pelo WhatsApp</option><option value="online">Pela loja</option></select></label>
        <button className="atelier-primary" disabled={busy}>{busy ? "Registrando pedido…" : "Finalizar pedido"}</button>
        <button className="atelier-bag-continue" type="button" onClick={close}>Continuar comprando</button>
      </form>}
    </div>
  </dialog>;
}
