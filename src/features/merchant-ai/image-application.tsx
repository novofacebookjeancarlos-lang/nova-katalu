import { ProductThumbnailLabel } from "../../ui/vitrina/product-thumbnail";
import { productPhoto } from "../../lib/product-photo";
import type { Product } from "../../lib/catalog";
import {useState} from "react";
import {CheckCircle2,ImagePlus} from "lucide-react";
import type {Turn,WorkspaceState} from "./contracts";
export function ImageApplication({turn,shop,targets,disabled,onApply,products=[]}:{products?:Product[];turn:Turn;shop:string;targets:WorkspaceState["targets"];disabled:boolean;onApply:(target:string)=>void}){
 const [target,setTarget]=useState(turn.purpose==="banner"?shop:""),[confirming,setConfirming]=useState(false);
 if(turn.applied_at)return <p className="ai-image-applied"><CheckCircle2 size={16}/> Imagem aplicada à loja.</p>;
 const banner=turn.purpose==="banner";
 const options=turn.purpose==="category"?targets?.categories??[]:targets?.products??[];
 return <div className="ai-image-apply"><button type="button" disabled={disabled} onClick={()=>setConfirming(!confirming)}><ImagePlus size={16}/> {banner?"Usar como banner":turn.purpose==="category"?"Usar na categoria":"Usar no produto"}</button>
 {confirming&&<div><p>{banner?"Adicionar a imagem ao carrossel da loja.":turn.purpose==="category"?"Substituir a foto atual da categoria selecionada.":"Adicionar uma foto ao produto selecionado."} A arte poderá ficar visível na vitrine pública.</p>{!banner&&<label>Destino<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Selecione {turn.purpose==="category"?"a categoria":"o produto"}</option>{options.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>{turn.purpose!=="category"&&target&&<span className="product-thumbnail-preview"><ProductThumbnailLabel src={productPhoto(products.find(p=>p.id===target))}>{options.find(p=>p.id===target)?.name}</ProductThumbnailLabel></span>}</label>}<div className="ai-image-actions"><button type="button" disabled={disabled} onClick={()=>setConfirming(false)}>Cancelar</button><button type="button" disabled={disabled||!target} onClick={()=>onApply(target)}>Confirmar aplicação</button></div></div>}
 </div>;
}
