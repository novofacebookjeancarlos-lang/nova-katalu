import { useState } from "react";
import { hexColor, paletteContrast, paletteFields, parseStorePalette, storefrontPalettes, type PaletteField, type StorePalette } from "../../features/storefront/config/palette";
import type { Theme } from "../../lib/catalog";
import { Button, Input, Notice } from "../../ui";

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
  return <div className="pt-editor-stack">
    <fieldset className="pt-editor-fieldset">
      <legend className="pt-editor-legend">Combinações prontas</legend>
      <div className="pt-editor-palette-grid">
        {storefrontPalettes.map(({ name, colors }) => <Button className="pt-editor-palette-option" key={name}
          aria-pressed={!!saved && paletteFields.every(({ key }) => saved[key] === colors[key])}
          onClick={() => apply(colors)}>
          <span className="pt-editor-swatches" aria-hidden="true">{paletteFields.map(({ key }) => <i className="pt-editor-swatch" key={key} style={{ backgroundColor: colors[key] }} />)}</span>
          <span>{name}</span>
        </Button>)}
      </div>
    </fieldset>
    <details className="pt-editor-disclosure">
      <summary>Escolher minhas próprias cores</summary>
      <div className="pt-editor-stack">
        {paletteFields.map(({ key, name, description }) => <div className="pt-editor-color-row" key={key}>
          <div><strong>{name}</strong><p className="pt-editor-note">{description}</p></div>
          <Input className="pt-editor-color-input" type="color" aria-label={`Escolher cor de ${name}`} value={palette[key]}
            onChange={event => apply({ ...palette, [key]: event.target.value })} />
          <details><summary>Digitar código da cor</summary><Input className="pt-editor-hex" type="text" aria-label={`Código da cor de ${name}`} value={draft[key] ?? palette[key]} maxLength={7}
            spellCheck={false} autoComplete="off" onChange={event => editHex(key, event.target.value)}
            onBlur={() => setDraft(current => ({ ...current, [key]: undefined }))} /></details>
        </div>)}
      </div>
      {!valid && <Notice announce tone="warning" title="Texto difícil de ler">Escolha letras mais claras ou mais escuras para facilitar a leitura.</Notice>}
    </details>
  </div>;
}
