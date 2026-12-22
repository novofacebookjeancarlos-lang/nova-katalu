import { useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp } from "lucide-react";
import { Button, Card } from "../../ui";
import type { Theme } from "../../lib/catalog";
import type { UpdateLayoutSettings } from "./layout-settings-patch";
import { getThemeId } from "../../features/storefront/config/defaults";
import { layoutSettings, sectionNames, type LayoutSettings, type SectionId } from "../../features/storefront/config/layout-settings";

export function LayoutOptions({ theme, updateLayout, builderEnabled=false,premium=false }: { theme: Theme; updateLayout: UpdateLayoutSettings;builderEnabled?:boolean;premium?:boolean }) {
  const id = getThemeId(theme.layoutId);
  const defaults = layoutSettings[id];
  const saved = theme.settingsByLayout?.[id];
  const sections = saved?.sections ?? defaults.sections;
  const drag = useRef<SectionId>(undefined);
  const [status, setStatus] = useState("");
  const save = (values: LayoutSettings) => updateLayout(id, values);
  function move(section: SectionId, index: number) {
    const next = sections.filter(item => item !== section);
    next.splice(index, 0, section);
    save({ sections: next });
    setStatus(`${sectionNames[section]} na posição ${index + 1}.`);
  }
  const selectedColumns=Math.max(1,Math.min(5,saved?.columns??defaults.columns));
  const columnGroup=useId();
  return <Card title="Configurações deste layout" description={premium?"Configure a quantidade de peças por linha.":builderEnabled?"Configurações de grade e produtos relacionados deste layout.":"Organize a quantidade de produtos por linha e a ordem das seções da página inicial."}>
    <fieldset className="pt-editor-fieldset">
      <legend className="pt-editor-legend">Produtos por linha no computador</legend>
      <div className="pt-editor-column-grid">
        {[1,2,3,4,5].map(value=><label key={value} className="pt-editor-column-option" data-selected={selectedColumns===value}>
          <input className="ui-choice-input" type="radio" name={columnGroup} value={value} checked={selectedColumns===value}
            onChange={()=>save({columns:value})} aria-label={value+" "+(value===1?"coluna":"colunas")}/>
          <svg className="pt-editor-column-icon" viewBox="0 0 40 24" aria-hidden="true">{Array.from({length:value},(_,i)=><rect key={i} x={1+i*38/value} y="2" width={Math.max(2,38/value-2)} height="20" rx="1.5"/>)}</svg>
          <span>{value}</span>
        </label>)}
      </div>
      <small className="pt-editor-note">Selecionado: {selectedColumns} {selectedColumns===1?"coluna":"colunas"}. Confira na prévia Desktop. Use Publicar alterações para atualizar a vitrine.</small>
    </fieldset>
    {!premium&&<label className="ui-choice"><input className="ui-choice-input" type="checkbox" checked={saved?.showRelated !== false}
      onChange={event => save({ showRelated: event.target.checked })} /> Mostrar produtos relacionados</label>}
    {!builderEnabled&&!premium&&<><h3 className="pt-editor-legend">Seções da página inicial</h3>
    <p className="ui-muted">Arraste as seções ou use os botões para mudar a ordem.</p>
    <ul className="pt-editor-list">
      {[...sections, ...defaults.sections.filter(item => !sections.includes(item))].map((section, index) => <li
        className="pt-editor-list-row" key={section} draggable={sections.includes(section)} onDragStart={() => { drag.current = section; }}
        onDragOver={event => event.preventDefault()} onDrop={event => {
          event.preventDefault();
          if (drag.current) move(drag.current, index);
          drag.current = undefined;
        }}>
        <label className="ui-choice"><input className="ui-choice-input" type="checkbox" checked={sections.includes(section)}
          onChange={event => save({ sections: event.target.checked ? [...sections, section] : sections.filter(item => item !== section) })} />
          {sectionNames[section]}</label>
        {sections.includes(section) && <div className="pt-editor-order-actions">
          <Button className="pt-editor-icon-button" type="button" variant="secondary" aria-label={`Subir ${sectionNames[section]}`} disabled={index === 0} onClick={() => move(section, index - 1)}><ArrowUp size={16} aria-hidden="true"/></Button>
          <Button className="pt-editor-icon-button" type="button" variant="secondary" aria-label={`Descer ${sectionNames[section]}`} disabled={index === sections.length - 1} onClick={() => move(section, index + 1)}><ArrowDown size={16} aria-hidden="true"/></Button>
        </div>}
      </li>)}
    </ul>
    <p role="status" className="ui-sr-only">{status}</p></>}
  </Card>;
}
