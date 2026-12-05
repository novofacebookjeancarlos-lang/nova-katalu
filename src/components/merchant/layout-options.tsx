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
  const selectedColumns=saved?.columns??defaults.columns;
  return <section className="appearance-card appearance-layout-config">
    <h2>Configurações deste layout</h2>
    <p>Organize a quantidade de produtos por linha e escolha a ordem das seções da página inicial.</p>
    <div className="appearance-column-control">
      <label htmlFor="appearance-columns">Colunas no computador
        <select id="appearance-columns" className="appearance-columns-select" value={selectedColumns}
          onChange={event=>save({columns:Number(event.target.value)})}>
          {[1,2,3,4,5].map(value=><option key={value} value={value}>{value} {value===1?"coluna":"colunas"}</option>)}
        </select>
      </label>
      <span className="appearance-column-preview" aria-hidden="true" style={{gridTemplateColumns:`repeat(${selectedColumns}, minmax(0, 1fr))`}}>
       {Array.from({length:selectedColumns},(_,index)=><i key={index}/>)}
      </span>
      <small>Exemplo de distribuição em uma linha no computador.</small>
    </div>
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
