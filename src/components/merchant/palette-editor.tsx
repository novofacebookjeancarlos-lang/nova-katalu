import { useState } from "react";
import { hexColor, paletteContrast, paletteFields, parseStorePalette, storefrontPalettes, type PaletteField, type StorePalette } from "../../features/storefront/config/palette";
import type { Theme } from "../../lib/catalog";
import "./palette-editor.css";

export function PaletteEditor({ theme, update }: { theme: Theme; update: (values: Partial<Theme>) => void }) {
  const saved = parseStorePalette(theme.palette);
  const palette = saved ?? { ...storefrontPalettes[0].colors, primary: hexColor.test(theme.accent ?? "") ? theme.accent! : storefrontPalettes[0].colors.primary };
  const [draft, setDraft] = useState<Partial<Record<PaletteField, string>>>({});
  const valid = paletteContrast(palette.text, palette.background) >= 4.5 && paletteContrast(palette.text, palette.surface) >= 4.5;
  function apply(colors: StorePalette) {
    setDraft({});
    update({ palette: colors });
  }
  function editHex(key: PaletteField, value: string) {
    setDraft(current => ({ ...current, [key]: value }));
    const color = value.startsWith("#") ? value : "#" + value;
    if (hexColor.test(color)) update({ palette: { ...palette, [key]: color.toLowerCase() } });
  }
  return <div className="palette-editor">
    <fieldset>
      <legend>Paletas prontas</legend>
      <div className="palette-presets">
        {storefrontPalettes.map(({ name, colors }) => <button type="button" key={name}
          aria-pressed={!!saved && paletteFields.every(({ key }) => saved[key] === colors[key])}
          onClick={() => apply(colors)}>
          <span className="palette-samples" aria-hidden="true">{paletteFields.map(({ key }) => <i key={key} style={{ backgroundColor: colors[key] }} />)}</span>
          <span>{name}</span>
        </button>)}
      </div>
    </fieldset>
    <fieldset>
      <legend>Personalizar cores</legend>
      <div className="palette-fields">
        {paletteFields.map(({ key, name, description }) => <div className="palette-field" key={key}>
          <div><strong>{name}</strong><p>{description}</p></div>
          <input type="color" aria-label={`Escolher cor de ${name}`} value={palette[key]}
            onChange={event => apply({ ...palette, [key]: event.target.value })} />
          <input type="text" aria-label={`Código HEX de ${name}`} value={draft[key] ?? palette[key]} maxLength={7}
            spellCheck={false} autoComplete="off" onChange={event => editHex(key, event.target.value)}
            onBlur={() => setDraft(current => ({ ...current, [key]: undefined }))} />
        </div>)}
      </div>
      {!valid && <p className="palette-warning" role="status">O texto tem pouco contraste com o fundo ou os cards. Escolha um texto mais claro ou mais escuro.</p>}
    </fieldset>
  </div>;
}
