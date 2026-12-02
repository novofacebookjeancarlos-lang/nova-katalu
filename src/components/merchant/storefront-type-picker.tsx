import type { Theme } from "../../lib/catalog";
import { typePairs } from "../../features/storefront/config/identity";
import "../../features/storefront/shared/type.css";

export function StorefrontTypePicker({ theme, update }: { theme: Theme; update: (values: Partial<Theme>) => void }) {
  return <fieldset className="appearance-options">
    <legend>Par de fontes</legend>
    {typePairs.map(pair => <label className="appearance-option appearance-choice" key={pair.id}>
      <input type="radio" name="storefront-font" checked={(theme.font ?? "moderno") === pair.id}
        onChange={() => update({ font: pair.id })} />
      <span style={{ fontFamily: pair.heading }}>{pair.name}</span>
    </label>)}
  </fieldset>;
}
