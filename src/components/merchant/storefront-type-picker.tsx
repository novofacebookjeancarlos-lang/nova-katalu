import type { Theme } from "../../lib/catalog";
import { typePairs } from "../../features/storefront/config/identity";
import "../../features/storefront/shared/type.css";
import { Field, Select } from "../../ui";

export function StorefrontTypePicker({theme,update}:{theme:Theme;update:(values:Partial<Theme>)=>void}){
 return <div className="pt-editor-stack">
  <fieldset className="pt-editor-fieldset">
   <legend className="pt-editor-legend">Par de fontes</legend>
   <p className="ui-muted">Compare o título e o texto de produto antes de escolher. A alteração aparece na prévia ao lado.</p>
   <div className="pt-editor-font-grid">
    {typePairs.map(pair=><label className="pt-editor-font-option" key={pair.id} data-selected={(theme.font??"moderno")===pair.id}>
     <input className="ui-choice-input" type="radio" name="storefront-font" value={pair.id} checked={(theme.font??"moderno")===pair.id}
      onChange={()=>update({font:pair.id})}/>
     <span className="pt-editor-font-sample">
      <strong className="pt-editor-font-title" style={{fontFamily:pair.heading}}>Sua marca em destaque</strong>
      <span className="pt-editor-font-body" style={{fontFamily:pair.body}}>Conheça os produtos da coleção.</span>
      <span className="pt-editor-font-glyphs" style={{fontFamily:pair.heading}} aria-hidden="true">Aa Bb 012345</span>
      <small className="pt-editor-note">{pair.name} · {pair.heading} + {pair.body}</small>
     </span>
    </label>)}
   </div>
  </fieldset>
  <div className="pt-editor-form-grid">
   <Field label="Contorno dos cards" hint="Define o formato das bordas dos produtos."><Select value={theme.radius??"md"} onChange={event=>{
    const radius=event.target.value;
    if(radius==="sm"||radius==="md"||radius==="lg")update({radius});
   }}><option value="sm">Reto</option><option value="md">Arredondado</option><option value="lg">Suave</option></Select></Field>
   <Field label="Estilo do botão" hint="Estilo das ações de compra da vitrine."><Select value={theme.buttonStyle??"solid"} onChange={event=>{
    update({buttonStyle:event.target.value==="outline"?"outline":"solid"});
   }}><option value="solid">Preenchido</option><option value="outline">Contornado</option></Select></Field>
  </div>
 </div>;
}
