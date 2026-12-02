import { useRef, useState } from "react";
import type { Catalog } from "../../lib/catalog";
import { Storefront } from "../../features/storefront/storefront";
import { ShoppingBag } from "../../features/storefront/shared/bag";

export function StorefrontPreview({ catalog }: { catalog: Catalog }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [message, setMessage] = useState("");
  const opening = () => { if (!dialog.current?.open) dialog.current?.showModal(); };
  return <>
    <Storefront catalog={catalog} preview onOpenBag={opening} onAdd={(id, quantity = 1) => {
      const stock = catalog.products.flatMap(product => product.variants).find(variant => variant.id === id)?.stock ?? 0;
      setCart(current => ({ ...current, [id]: Math.min(stock, (current[id] ?? 0) + quantity) }));
      opening();
    }} cartCount={Object.values(cart).reduce((total, amount) => total + amount, 0)} />
    <ShoppingBag dialog={dialog} catalog={{ ...catalog, id: "demo" }} cart={cart} busy={false}
      change={(id, quantity) => { setCart(current => ({ ...current, [id]: quantity })); setMessage(""); }}
      order={event => { event.preventDefault(); setMessage("Pedido simulado na prévia."); }} message={message} whatsapp="" />
  </>;
}
