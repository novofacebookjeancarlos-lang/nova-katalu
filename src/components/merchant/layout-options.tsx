import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { ActionButton } from "../../ui/vitrina/primitives";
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
  const selectedColumns=Math.max(1,Math.min(5,saved?.columns??defaults.columns));
  const columnGroup=useId();
  return <section className="appearance-card appearance-layout-config">
    <h2>Configurações deste layout</h2>
    <p>Organize a quantidade de produtos por linha e escolha a ordem das seções da página inicial.</p>
    <fieldset className="appearance-column-control">
      <legend>Produtos por linha no computador</legend>
      <div className="appearance-column-choices">
        {[1,2,3,4,5].map(value=><label key={value} className="appearance-column-choice">
          <input type="radio" name={columnGroup} value={value} checked={selectedColumns===value}
            onChange={()=>save({columns:value})} aria-label={value+" "+(value===1?"coluna":"colunas")}/>
          <svg viewBox="0 0 40 24" aria-hidden="true">{Array.from({length:value},(_,i)=><rect key={i} x={1+i*38/value} y="2" width={Math.max(2,38/value-2)} height="20" rx="1.5"/>)}</svg>
          <span>{value}</span>
        </label>)}
      </div>
      <small>Selecionado: {selectedColumns} {selectedColumns===1?"coluna":"colunas"}. Confira na prévia Desktop. Use Publicar alterações para atualizar a vitrine.</small>
    </fieldset>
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
          <ActionButton type="button" variant="secondary" aria-label={`Subir ${sectionNames[section]}`} disabled={index === 0} onClick={() => move(section, index - 1)}><ArrowUp size={16} aria-hidden="true"/></ActionButton>
          <ActionButton type="button" variant="secondary" aria-label={`Descer ${sectionNames[section]}`} disabled={index === sections.length - 1} onClick={() => move(section, index + 1)}><ArrowDown size={16} aria-hidden="true"/></ActionButton>
        </>}
      </li>)}
    </ul>
    <p role="status" className="sr-only">{status}</p>
  </section>;
}
