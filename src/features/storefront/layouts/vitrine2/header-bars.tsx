import { Clock3, CreditCard, RotateCcw, Store } from "lucide-react";
import type { CSSProperties } from "react";
import type { Catalog } from "../../../../lib/catalog";

const safeColor = (value: string | undefined, fallback: string) =>
  value && /^#[a-f0-9]{6}$/i.test(value) ? value : fallback;

export function v2HeaderPalette(catalog: Catalog): CSSProperties {
  const config = catalog.theme.settingsByLayout?.vitrine2;
  return {
    "--v2-header-bg": safeColor(config?.v2HeaderBackground, "#2d3139"),
    "--v2-offer-bg": safeColor(config?.v2TopBackground, "#191b20"),
    "--v2-head-accent": safeColor(config?.v2HeaderAccent, "#00df8b"),
  } as CSSProperties;
}

/** Editorial notices only. Prices, coupons and shipping rules are owned by checkout. */
export function Vitrine2TopBars({ catalog }: { catalog: Catalog }) {
  const config = catalog.theme.settingsByLayout?.vitrine2;
  const message = config?.v2TopMessage?.trim() || catalog.theme.settings?.announcement?.trim();
  const dispatch = config?.v2DispatchMessage?.trim();
  const benefits = [
    dispatch && config?.v2ShowDispatch !== false
      ? { icon: Clock3, text: dispatch } : null,
    catalog.theme.settings?.allowPickup && config?.v2ShowPickup !== false
      ? { icon: Store, text: "Retirada na loja" } : null,
    catalog.sales_mode === "storefront" && config?.v2ShowPayment !== false
      ? { icon: CreditCard, text: "Pagamento no checkout" } : null,
    catalog.theme.settings?.footer?.returns && config?.v2ShowReturns !== false
      ? { icon: RotateCcw, text: "Trocas e devoluções" } : null,
  ].filter((benefit): benefit is { icon: typeof Clock3; text: string } => !!benefit);

  if (!message && !benefits.length) return null;
  return <div className="v2-top-bars">
    {message && <div className="v2-offer-announcement">
      <p>{message}</p>
    </div>}
    {benefits.length > 0 && <div className="v2-trust-strip" role="list" aria-label="Informações da loja">
      {benefits.map(({icon: Icon,text}) =>
        <span key={text} className="v2-trust-item" role="listitem"><Icon size={19} aria-hidden="true"/>{text}</span>)}
    </div>}
  </div>;
}
