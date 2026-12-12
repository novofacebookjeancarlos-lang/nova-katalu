import type { Theme } from "../../lib/catalog";
import { typePairs } from "../../features/storefront/config/identity";
import "../../features/storefront/shared/type.css";

export function StorefrontTypePicker({theme,update}:{theme:Theme;update:(values:Partial<Theme>)=>void}){
 return <div className="appearance-typography">
  <fieldset className="appearance-font-section">
   <legend>Par de fontes</legend>
   <p>Compare o título e o texto de produto antes de escolher. A alteração aparece na prévia ao lado.</p>
   <div className="appearance-font-grid">
    {typePairs.map(pair=><label className="appearance-font-option" key={pair.id} data-selected={(theme.font??"moderno")===pair.id}>
     <input type="radio" name="storefront-font" value={pair.id} checked={(theme.font??"moderno")===pair.id}
      onChange={()=>update({font:pair.id})}/>
     <span className="appearance-font-sample">
      <strong style={{fontFamily:pair.heading}}>Sua marca em destaque</strong>
      <span style={{fontFamily:pair.body}}>Conheça os produtos da coleção.</span>
      <span className="appearance-font-glyphs" style={{fontFamily:pair.heading}} aria-hidden="true">Aa Bb 012345</span>
      <small>{pair.name} · {pair.heading} + {pair.body}</small>
     </span>
    </label>)}
   </div>
  </fieldset>
  <div className="form-grid appearance-display-controls">
   <label>Contorno dos cards<select value={theme.radius??"md"} onChange={event=>{
    const radius=event.target.value;
    if(radius==="sm"||radius==="md"||radius==="lg")update({radius});
   }}><option value="sm">Reto</option><option value="md">Arredondado</option><option value="lg">Suave</option></select><small>Define o formato das bordas dos produtos.</small></label>
   <label>Estilo do botão<select value={theme.buttonStyle??"solid"} onChange={event=>{
    update({buttonStyle:event.target.value==="outline"?"outline":"solid"});
   }}><option value="solid">Preenchido</option><option value="outline">Contornado</option></select><small>Estilo das ações de compra da vitrine.</small></label>
  </div>
 </div>;
}
