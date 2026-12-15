import {useState} from "react";
import {ChevronLeft,ChevronRight,Copy,Megaphone,Pencil,Plus,Search,Ticket} from "lucide-react";
import {ActionButton,DataTable,EmptyMessage,StatusBadge,TextInput,SelectInput} from "../../ui/vitrina/primitives";
import {money} from "../../lib/brand";
import type {Campaign,Coupon} from "./types";
type Props={campaigns:Campaign[];coupons:Coupon[];loading:boolean;busy:boolean;operation:string;copied?:string;error:string;newCampaign:()=>void;newCoupon:()=>void;editCampaign:(c:Campaign)=>void;editCoupon:(c:Coupon)=>void;share:(c:Campaign)=>void};
const pageSize=10;
const formatDate=(value:string|null)=>value?new Date(value).toLocaleDateString("pt-BR"):"Sem término";
function Status({active}:{active:boolean}){return <StatusBadge tone={active?"success":"neutral"}><span data-operations-status-dot/>{active?"Ativo":"Inativo"}</StatusBadge>;}
export function MarketingLists(p:Props){
 const [tab,setTab]=useState<"coupons"|"campaigns">("coupons"),[query,setQuery]=useState(""),[status,setStatus]=useState("all"),[page,setPage]=useState(0);
 const isCoupon=tab==="coupons";
 const match=(name:string,active:boolean)=>name.toLocaleLowerCase("pt-BR").includes(query.trim().toLocaleLowerCase("pt-BR"))&&(status==="all"||active===(status==="active"));
 const coupons=p.coupons.filter(c=>match(c.code,c.active)),campaigns=p.campaigns.filter(c=>match(c.name,c.active));
 const count=isCoupon?coupons.length:campaigns.length,last=Math.max(0,Math.ceil(count/pageSize)-1),current=Math.min(page,last);
 const first=current*pageSize;
 function switchTab(next:typeof tab){setTab(next);setQuery("");setStatus("all");setPage(0);}
 const create=isCoupon?p.newCoupon:p.newCampaign;
 return <section data-operations-list aria-label="Gerenciamento de ofertas">
  <div data-operations-tabs aria-label="Tipo de oferta">
   <button type="button" aria-pressed={isCoupon} onClick={()=>switchTab("coupons")}><Ticket size={18} aria-hidden="true"/>Cupons <span>{p.coupons.length}</span></button>
   <button type="button" aria-pressed={!isCoupon} onClick={()=>switchTab("campaigns")}><Megaphone size={18} aria-hidden="true"/>Campanhas <span>{p.campaigns.length}</span></button>
  </div>
  <div data-operations-toolbar>
   <label data-operations-search><Search size={18} aria-hidden="true"/><TextInput type="search" aria-label={isCoupon?"Buscar cupom":"Buscar campanha"} placeholder={isCoupon?"Buscar por código":"Buscar por nome"} value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></label>
   <SelectInput aria-label="Filtrar por status" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="all">Todos os status</option><option value="active">Ativos</option><option value="inactive">Inativos</option></SelectInput>
   <ActionButton type="button" onClick={create} disabled={p.busy||p.loading}><Plus size={18} aria-hidden="true"/>{isCoupon?"Novo cupom":"Nova campanha"}</ActionButton>
  </div>
  {p.loading?<div data-operations-loading role="status">Carregando {isCoupon?"cupons":"campanhas"}…</div>:count===0?<EmptyMessage icon={isCoupon?<Ticket size={28} aria-hidden="true"/>:<Megaphone size={28} aria-hidden="true"/>} title={query||status!=="all"?"Nenhum resultado":isCoupon?"Nenhum cupom cadastrado":"Nenhuma campanha cadastrada"} description={query||status!=="all"?"Altere os filtros para encontrar outras ofertas.":isCoupon?"Crie um cupom para oferecer descontos no checkout.":"Crie uma campanha para divulgar suas ofertas."} action={!query&&status==="all"?<ActionButton type="button" variant="secondary" onClick={create} disabled={p.busy}><Plus size={16} aria-hidden="true"/>{isCoupon?"Criar cupom":"Criar campanha"}</ActionButton>:undefined}/>:<div data-operations-table>
   {isCoupon?<DataTable label="Cupons cadastrados"><thead><tr><th scope="col">Código</th><th scope="col">Desconto</th><th scope="col">Condições</th><th scope="col">Validade</th><th scope="col">Status</th><th scope="col" data-table-actions>Ações</th></tr></thead><tbody>
    {coupons.slice(first,first+pageSize).map(c=><tr key={c.id}><td><strong>{c.code}</strong>{c.campaign_id&&<small>{p.campaigns.find(item=>item.id===c.campaign_id)?.name??"Campanha vinculada"}</small>}</td><td data-cell-label="Desconto"><strong>{c.kind==="percent"?c.value+"%":money(c.value)}</strong><small>{c.kind==="percent"?"Percentual":"Valor fixo"}</small></td><td data-cell-label="Condições"><span>Mín. {money(Number(c.minimum_cents))}</span><small>{c.max_uses??"Sem limite"} usos{c.first_purchase_only?" · Primeira compra":""}</small></td><td data-cell-label="Validade">{formatDate(c.ends_at)}<small>Desde {formatDate(c.starts_at)}</small></td><td data-cell-label="Status"><Status active={c.active}/></td><td data-table-actions><ActionButton type="button" variant="secondary" disabled={p.busy} onClick={()=>p.editCoupon(c)} aria-label={"Editar cupom "+c.code}><Pencil size={16} aria-hidden="true"/>Editar</ActionButton></td></tr>)}
   </tbody></DataTable>:<DataTable label="Campanhas cadastradas"><thead><tr><th scope="col">Campanha</th><th scope="col">Cupons</th><th scope="col">Validade</th><th scope="col">Status</th><th scope="col" data-table-actions>Ações</th></tr></thead><tbody>
    {campaigns.slice(first,first+pageSize).map(c=><tr key={c.id}><td><strong>{c.name}</strong>{c.message&&<small data-operations-message>{c.message}</small>}</td><td data-cell-label="Cupons">{p.coupons.filter(x=>x.campaign_id===c.id).length}</td><td data-cell-label="Validade">{formatDate(c.ends_at)}<small>Desde {formatDate(c.starts_at)}</small></td><td data-cell-label="Status"><Status active={c.active}/></td><td data-table-actions><div data-operations-row-actions data-table-action-group><ActionButton type="button" variant="secondary" disabled={p.busy} onClick={()=>p.editCampaign(c)} aria-label={"Editar campanha "+c.name}><Pencil size={16} aria-hidden="true"/>Editar</ActionButton><ActionButton type="button" variant="secondary" busy={p.busy&&p.operation==="share:"+c.id} disabled={p.busy} feedback={{busyLabel:"Copiando…",successLabel:"Copiado",confirmed:p.copied===c.id,errorLabel:"Tentar novamente",failed:p.operation==="share:"+c.id&&!!p.error}} onClick={()=>p.share(c)}><Copy size={16} aria-hidden="true"/>Copiar divulgação</ActionButton></div></td></tr>)}
   </tbody></DataTable>}
  </div>}
  {!p.loading&&count>0&&<div data-operations-pagination><span>Mostrando {first+1}–{Math.min(first+pageSize,count)} de {count} registros</span><div><ActionButton type="button" variant="secondary" aria-label="Página anterior" disabled={current===0} onClick={()=>setPage(current-1)}><ChevronLeft size={18} aria-hidden="true"/></ActionButton><span>{current+1} / {last+1}</span><ActionButton type="button" variant="secondary" aria-label="Próxima página" disabled={current===last} onClick={()=>setPage(current+1)}><ChevronRight size={18} aria-hidden="true"/></ActionButton></div></div>}
 </section>;
}
