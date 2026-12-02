import { useRef, useState } from "react";
import type { Theme } from "../../lib/catalog";
import { getThemeId } from "../../features/storefront/config/defaults";
import { layoutSettings, sectionNames, type LayoutSettings, type SectionId } from "../../features/storefront/config/layout-settings";

export function LayoutOptions({ theme, update }: { theme: Theme; update: (values: Partial<Theme>) => void }) {
  const id = getThemeId(theme.layoutId);
  const defaults = layoutSettings[id];
  const saved = theme.settingsByLayout?.[id];
  const sections = saved?.sections ?? defaults.sections;
  const drag = useRef<SectionId>(undefined);
  const [status, setStatus] = useState("");
  const save = (values: LayoutSettings) =>
    update({ settingsByLayout: { ...theme.settingsByLayout, [id]: { ...saved, ...values } } });
  function move(section: SectionId, index: number) {
    const next = sections.filter(item => item !== section);
    next.splice(index, 0, section);
    save({ sections: next });
    setStatus(`${sectionNames[section]} na posição ${index + 1}.`);
  }
  return <section className="appearance-card">
    <h2>Configurações deste layout</h2>
    <label>Colunas no computador<select value={saved?.columns ?? defaults.columns}
      onChange={event => save({ columns: Number(event.target.value) })}>
      {Array.from({ length: defaults.max - 1 }, (_, index) => index + 2)
        .map(value => <option key={value} value={value}>{value}</option>)}
    </select></label>
    <label className="appearance-choice"><input type="checkbox" checked={saved?.showRelated !== false}
      onChange={event => save({ showRelated: event.target.checked })} /> Mostrar produtos relacionados</label>
    <h3>Seções da página inicial</h3>
    <p>Arraste as seções ou use os botões para mudar a ordem.</p>
    <ul className="appearance-section-list">
      {[...sections, ...defaults.sections.filter(item => !sections.includes(item))].map((section, index) => <li
        key={section} draggable={sections.includes(section)} onDragStart={() => { drag.current = section; }}
        onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault();
          if (drag.current) move(drag.current, index);
          drag.current = undefined;
        }}>
        <label className="appearance-choice"><input type="checkbox" checked={sections.includes(section)}
          onChange={event => save({ sections: event.target.checked ? [...sections, section] : sections.filter(item => item !== section) })} />
          {sectionNames[section]}</label>
        {sections.includes(section) && <>
          <button type="button" aria-label={`Subir ${sectionNames[section]}`} disabled={index === 0} onClick={() => move(section, index - 1)}>↑</button>
          <button type="button" aria-label={`Descer ${sectionNames[section]}`} disabled={index === sections.length - 1} onClick={() => move(section, index + 1)}>↓</button>
        </>}
      </li>)}
    </ul>
    <p role="status" className="sr-only">{status}</p>
  </section>;
}
