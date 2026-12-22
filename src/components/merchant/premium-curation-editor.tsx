import {useState,type ReactNode} from "react";
import {Link} from "@tanstack/react-router";
import {ArrowDown,ArrowUp,Plus,X} from "lucide-react";
import type {Catalog,Product} from "../../lib/catalog";
import {productPhotoSources} from "../../lib/product-photo";
import {PreviewImage} from "../../features/security-foundation/private-preview";
import {moveItem, orderedCategories, premiumCategoryLimit, premiumCuration, premiumHomeLimit} from "../../features/storefront/config/premium-curation";
import {Badge,Button,Card,Field,Input,Notice,Select} from "../../ui";
import type {Category} from "./types";
import type {UpdateLayoutSettings} from "./layout-settings-patch";

type Props={catalog:Catalog;categories:Category[];updateLayout:UpdateLayoutSettings};
const normalize=(text:string)=>text.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("pt-BR");

function ProductRow({product,action}:{product?:Product;action:ReactNode}){
 const photo=product&&productPhotoSources(product)[0];
 return <div className="pt-premium-row">
  <div className="pt-premium-photo">{photo&&<PreviewImage src={photo} alt="" />}</div>
  <div className="pt-premium-copy"><strong>{product?.name??"Produto indisponível"}</strong><small>{product?.category??"Sem categoria"}</small></div>
  <div className="pt-premium-actions">{action}</div>
 </div>;
}
export function PremiumHomeEditor({catalog,updateLayout}:Props){
 const {theme,products}=catalog;
 const {ids}=premiumCuration(theme);
 const [query,setQuery]=useState(""),[category,setCategory]=useState(""),[page,setPage]=useState(0);
 const eligible=products.filter(p=>productPhotoSources(p).length>0);
 const byId=new Map(eligible.map(p=>[p.id,p]));
 const candidates=eligible.filter(p=>!ids.includes(p.id)&&(!category||p.category===category)&&normalize(p.name).includes(normalize(query.trim())));
 const setIds=(next:string[])=>updateLayout(theme.layoutId,{premiumHomeProductIds:next});
 const categories=[...new Set(eligible.flatMap(p=>p.category?[p.category]:[]))];
 const pageCount=Math.max(1,Math.ceil(candidates.length/12)),currentPage=Math.min(page,pageCount-1);
 return <div className="pt-premium-editor">
  <Card title="Vitrine inicial" description="Escolha até 12 produtos e organize a ordem em que aparecem no cabide.">
   <div className="pt-premium-summary"><Badge tone={ids.length===premiumHomeLimit?"success":"neutral"}>{ids.length} de {premiumHomeLimit} selecionados</Badge><Button disabled={!ids.length} onClick={()=>setIds([])}>Seleção automática</Button></div>
   {!ids.length?<Notice title="Seleção automática">A loja mantém sua apresentação atual até você escolher os destaques.</Notice>:
    <div className="pt-premium-list">{ids.map((id,index)=><ProductRow key={id} product={byId.get(id)} action={<>
     <Button aria-label={`Subir posição ${index+1}`} disabled={!index} onClick={()=>setIds(moveItem(ids,index,-1))}><ArrowUp aria-hidden="true"/></Button>
     <Button aria-label={`Descer posição ${index+1}`} disabled={index===ids.length-1} onClick={()=>setIds(moveItem(ids,index,1))}><ArrowDown aria-hidden="true"/></Button>
     <Button aria-label={`Remover ${byId.get(id)?.name??"produto indisponível"}`} onClick={()=>setIds(ids.filter(item=>item!==id))}><X aria-hidden="true"/></Button>
    </>}/>)}</div>}
  </Card>
  <Card title="Adicionar produtos" description="Produtos visíveis com foto, inclusive os importados por ZIP.">
   <Field label="Buscar produto"><Input type="search" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}} placeholder="Nome da peça"/></Field>
   <Field label="Filtrar por categoria"><Select value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}><option value="">Todas as categorias</option>{categories.map(name=><option key={name}>{name}</option>)}</Select></Field>
   {!candidates.length?<p className="ui-muted">Nenhum produto disponível neste filtro.</p>:<div className="pt-premium-list">{candidates.slice(currentPage*12,currentPage*12+12).map(product=><ProductRow key={product.id} product={product} action={<Button disabled={ids.length>=premiumHomeLimit} aria-label={`Adicionar ${product.name}`} onClick={()=>setIds([...ids,product.id])}><Plus aria-hidden="true"/>Adicionar</Button>}/>)}</div>}
   {pageCount>1&&<div className="pt-premium-summary"><Button disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Anterior</Button><span>{currentPage+1} / {pageCount}</span><Button disabled={currentPage===pageCount-1} onClick={()=>setPage(currentPage+1)}>Próxima</Button></div>}
  </Card>
 </div>;
}
export function PremiumCategoriesEditor({catalog,categories,updateLayout}:Props){
 const {theme}=catalog;
 const order=orderedCategories(categories.map(c=>c.name),premiumCuration(theme).categoryOrder);
 const setOrder=(next:string[])=>updateLayout(theme.layoutId,{premiumCategoryOrder:next.slice(0,premiumCategoryLimit)});
 return <Card title="Categorias da arara" description="Use as categorias do catálogo e defina a ordem do menu da vitrine.">
  <div className="pt-premium-summary"><Badge>Início · Todos os produtos</Badge><Link className="pt-editor-demo" to="/painel" search={{secao:"categorias"}}>Gerenciar categorias</Link></div>
  {!order.length?<Notice title="Nenhuma categoria">Crie categorias no catálogo e vincule os produtos a elas.</Notice>:<div className="pt-premium-list">{order.map((name,index)=><div key={name} className="pt-premium-row">
   <div className="pt-premium-copy"><strong>{name}</strong><small>{catalog.products.filter(p=>p.category===name).length} produtos visíveis</small></div>
   <div className="pt-premium-actions"><Button aria-label={`Subir ${name}`} disabled={!index||index>=premiumCategoryLimit} onClick={()=>setOrder(moveItem(order,index,-1))}><ArrowUp aria-hidden="true"/></Button><Button aria-label={`Descer ${name}`} disabled={index===order.length-1||index>=premiumCategoryLimit-1} onClick={()=>setOrder(moveItem(order,index,1))}><ArrowDown aria-hidden="true"/></Button></div>
  </div>)}</div>}
 </Card>;
}
