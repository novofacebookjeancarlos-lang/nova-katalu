import { ResilientImage } from "../storefront/shared/resilient-image";
import {Button,Field,Select,InlineNotice} from "../../ui";
import { productPhoto } from "../../lib/product-photo";
import type { Product } from "../../lib/catalog";
import {useState} from "react";
import {ImagePlus,Package} from "lucide-react";
import type {Turn,WorkspaceState} from "./contracts";
export function ImageApplication({turn,shop,targets,disabled,onApply,products=[]}:{products?:Product[];turn:Turn;shop:string;targets:WorkspaceState["targets"];disabled:boolean;onApply:(target:string)=>void}){
 const [target,setTarget]=useState(turn.purpose==="banner"?shop:""),[confirming,setConfirming]=useState(false);
 if(turn.applied_at)return <InlineNotice tone="success">Imagem aplicada à loja.</InlineNotice>;
 const banner=turn.purpose==="banner";
 const options=turn.purpose==="category"?targets?.categories??[]:targets?.products??[];
 return <div className="sc-ai-image-apply"><Button type="button" disabled={disabled} onClick={()=>setConfirming(!confirming)}><ImagePlus size={16}/> {banner?"Usar como banner":turn.purpose==="category"?"Usar na categoria":"Usar no produto"}</Button>
 {confirming&&<div><p>{banner?"Adicionar a imagem ao carrossel da loja.":turn.purpose==="category"?"Substituir a foto atual da categoria selecionada.":"Adicionar uma foto ao produto selecionado."} A arte poderá ficar visível na vitrine pública.</p>{!banner&&<><Field label="Destino"><Select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Selecione {turn.purpose==="category"?"a categoria":"o produto"}</option>{options.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>{turn.purpose!=="category"&&target&&<span className="pt-entity"><span className="pt-entity-thumb"><ResilientImage sources={[productPhoto(products.find(p=>p.id===target))].filter((url):url is string=>!!url)} alt="" fallback={<Package aria-hidden="true"/>}/></span><span>{options.find(p=>p.id===target)?.name}</span></span>}</>}<div className="sc-ai-image-actions"><Button type="button" disabled={disabled} onClick={()=>setConfirming(false)}>Cancelar</Button><Button variant="primary" type="button" disabled={disabled||!target} onClick={()=>onApply(target)}>Confirmar aplicação</Button></div></div>}
 </div>;
}
