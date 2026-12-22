import {Button,Select,Stack,InlineNotice} from "../../ui";
import type {RailViewSet} from "../../lib/rail-view-metadata";

export function RailViewsEditor({photos,views,onChange}:{photos:string[];views:RailViewSet[];onChange:(views:RailViewSet[])=>void}){
 function set(index:number,patch:Partial<RailViewSet>){
  onChange(views.map((view,i)=>i===index?{...view,...patch}:view));
 }
 if(photos.length<2&&!views.length)return null;
 return <details open={views.length>0||undefined}>
  <summary>Fotos para arara Premium (opcional)</summary>
  <Stack>
   <InlineNotice>Use as fotos reais da mesma cor. Para a arara, vincule a frente e as costas; a lateral é opcional. A foto da variação deve ser a frente correspondente.</InlineNotice>
   {views.map((view,index)=><fieldset key={index} className="pt-form-grid">
    <legend>Conjunto {index+1}</legend>
    {(["front","back","side"] as const).map(key=><label key={key} className="pt-form-label">
     <span>{key==="front"?"Frente":key==="back"?"Costas":"Lateral (opcional)"}</span>
     <Select value={view[key]??""} onChange={event=>set(index,key==="side"?{side:event.target.value||undefined}:{[key]:event.target.value})}>
      <option value="">Selecione a foto</option>
      {photos.map((url,i)=><option value={url} key={url}>Foto {i+1}{i===0?" (capa)":""}</option>)}
     </Select>
    </label>)}
    <label><input type="checkbox" checked={view.hanger} onChange={event=>set(index,{hanger:event.target.checked})}/> As fotos já incluem o cabide</label>
    <Button type="button" variant="secondary" onClick={()=>onChange(views.filter((_,i)=>i!==index))}>Remover conjunto</Button>
   </fieldset>)}
   <Button type="button" variant="secondary" disabled={views.length>=Math.floor(photos.length/2)} onClick={()=>onChange([...views,{front:"",back:"",hanger:false}])}>Adicionar conjunto de fotos</Button>
  </Stack>
 </details>;
}
