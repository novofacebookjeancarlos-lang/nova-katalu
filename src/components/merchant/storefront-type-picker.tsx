import type { Theme } from "../../lib/catalog";
import { typePairs } from "../../features/storefront/config/identity";
import "../../features/storefront/shared/type.css";

export function StorefrontTypePicker({ theme, update }: { theme: Theme; update: (values: Partial<Theme>) => void }) {
  return <><fieldset className="appearance-options">
    <legend>Par de fontes</legend>
    {typePairs.map(pair => <label className="appearance-option appearance-choice" key={pair.id}>
      <input type="radio" name="storefront-font" checked={(theme.font ?? "moderno") === pair.id}
        onChange={() => update({ font: pair.id })} />
      <span style={{ fontFamily: pair.heading }}>{pair.name}</span>
    </label>)}
  </fieldset>
  <div className="form-grid">
    <label>Contorno dos cards<select value={theme.radius ?? "md"} onChange={event => {
      const radius = event.target.value;
      if (radius === "sm" || radius === "md" || radius === "lg") update({ radius });
    }}><option value="sm">Reto</option><option value="md">Arredondado</option><option value="lg">Suave</option></select></label>
    <label>Estilo do botão<select value={theme.buttonStyle ?? "solid"} onChange={event => {
      update({ buttonStyle: event.target.value === "outline" ? "outline" : "solid" });
    }}><option value="solid">Preenchido</option><option value="outline">Contornado</option></select></label>
  </div></>;
}
