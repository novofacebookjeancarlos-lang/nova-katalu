import { useEffect,useState } from "react";
import { ArrowLeft, Check, CheckCircle2, Clock3, Package, ShoppingBag, UserRound, X, XCircle } from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RippleButton } from "../../ui/vitrina/motion/ripple-button";
import { Dialog } from "../../ui/vitrina/dialog";
import { OrderContact } from "./order-contact";
import { paymentLabelsCatalog,addressText,type CatalogCheckout } from "../storefront/shared/catalog-checkout";
import { money } from "../../lib/brand";
import { BrandIcon } from "../storefront/shared/store-footer";
import "./merchant-orders.css";

type Item = { variant:string; name:string; label:string; quantity:number; price_cents:number };
export type Order={id:string;order_code?:string|null;catalog_checkout?:CatalogCheckout|null;channel:string;status:string;buyer:string;created_at:string;customer_id?:string|null;buyer_phone?:string|null;total_cents:number;items:Item[];confirmed_at:string|null};
const statuses:Record<string,string>={requested:"Solicitado",pending:"Aguardando pagamento",paid:"Pago",canceled:"Cancelado"};
function status(order:Order){
 return order.channel==="whatsapp"?(order.status==="canceled"?"Venda não realizada":order.confirmed_at?"Venda realizada":"Pendente"):statuses[order.status]??order.status;
}
const tone=(order:Order)=>order.status==="canceled"?"canceled":order.confirmed_at||order.status==="paid"?"complete":"pending";
type Action="confirm"|"cancel";
export function Orders({db,shop,orders,refresh,notify}:{db:SupabaseClient;shop:string;orders:Order[];refresh:()=>Promise<void>;notify:(message:string)=>void}){
 const [selected,setSelected]=useState<string>();
 const [search,setSearch]=useState("");
 const [channel,setChannel]=useState("");
 const [filter,setFilter]=useState("");
 const [confirmation,setConfirmation]=useState<Action>();
 const [busy,setBusy]=useState(false);
 const [success,setSuccess]=useState<Action>();
 const [error,setError]=useState("");
 const opened=orders.find(order=>order.id===selected);
 const filtered=orders.filter(order=>(!channel||order.channel===channel)&&(!filter||tone(order)===filter)&&[order.buyer,order.buyer_phone,order.order_code].some(value=>value?.toLocaleLowerCase("pt-BR").includes(search.trim().toLocaleLowerCase("pt-BR"))));
 function close(){setSelected(undefined);setConfirmation(undefined);setSuccess(undefined);setError("");}
 useEffect(()=>{if(!success)return;const timeout=window.setTimeout(()=>{setSelected(undefined);setConfirmation(undefined);setSuccess(undefined);setError("");},1500);return()=>window.clearTimeout(timeout);},[success]);
 async function updateOrder(order:Order,action:Action){
   if(busy)return;setBusy(true);setError("");
   try{
     const {error}=await db.rpc(action==="cancel"?"cancel_whatsapp_order":"confirm_whatsapp_order",{shop,order_id:order.id});
     if(error){setError(error.message);return;}
     setSuccess(action);setConfirmation(undefined);
     notify(action==="confirm"?"Venda realizada. Estoque e faturamento atualizados.":"Venda não realizada. Estoque e faturamento atualizados quando necessário.");
     await refresh();
   }catch{setError("Não foi possível atualizar os dados. Confira a lista antes de tentar novamente.");}finally{setBusy(false);}
 }
 return <section className="vt-management merchant-orders-v2">
   <header><div><h2>Pedidos recebidos</h2><p>Acompanhe seus pedidos e confirme as vendas.</p></div><span className="mo-count">{filtered.length} pedidos</span></header>
   <div className="vt-list"><div className="vt-toolbar">
     <label>Buscar pedido<input type="search" placeholder="Nome, telefone ou código" value={search} onChange={e=>setSearch(e.target.value)}/></label>
     <label>Status<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">Todos</option><option value="pending">Pendentes</option><option value="complete">Realizados</option><option value="canceled">Cancelados</option></select></label>
     <label>Canal<select value={channel} onChange={e=>setChannel(e.target.value)}><option value="">Todos os canais</option><option value="whatsapp">WhatsApp</option><option value="online">Online</option></select></label>
   </div>
   {filtered.length?<div className="vt-scroll"><table><thead><tr><th>Pedido</th><th>Comprador</th><th>Total</th><th>Status</th><th>Ação</th></tr></thead><tbody>
     {filtered.map(order=><tr key={order.id}><td><strong>{order.order_code?"#"+order.order_code:"—"}</strong><small className="mo-muted">{new Date(order.created_at).toLocaleDateString("pt-BR")}</small></td><th scope="row">{order.buyer}{order.buyer_phone&&<small className="mo-muted">{order.buyer_phone}</small>}</th><td><strong>{money(order.total_cents)}</strong></td><td><span className="mo-status" data-tone={tone(order)}>{status(order)}</span></td><td><button type="button" className="vt-secondary" aria-label={"Ver pedido de "+order.buyer} onClick={()=>{setSelected(order.id);setError("");}}>Detalhes</button></td></tr>)}
   </tbody></table></div>:<p>{orders.length?"Nenhum pedido corresponde aos filtros.":"Nenhum pedido recebido."}</p>}</div>
   {opened&&<Dialog title={opened.order_code?"Pedido #"+opened.order_code:"Detalhes do pedido"} busy={busy||!!success} onClose={close}>
     <div className="mo-dialog-content">
       {success?<div className="mo-success" role="status"><span className="mo-success-icon"><Check size={38} strokeWidth={2.5}/></span><h3>{success==="confirm"?"Venda confirmada!":"Pedido atualizado!"}</h3><p>{success==="confirm"?"Estoque e faturamento atualizados com sucesso.":"A venda foi marcada como não realizada."}</p><span className="mo-success-progress"/></div>:<>
         <div className="mo-meta"><span className="mo-status" data-tone={tone(opened)}>{tone(opened)==="pending"?<Clock3 size={14}/>:tone(opened)==="complete"?<CheckCircle2 size={14}/>:<XCircle size={14}/>} {status(opened)}</span><time dateTime={opened.created_at}>{new Date(opened.created_at).toLocaleString("pt-BR")}</time></div>
         <section className="mo-customer"><span className="mo-avatar"><UserRound size={22}/></span><div><small>Cliente</small><strong>{opened.buyer}</strong>{opened.buyer_phone?<a href={"https://wa.me/"+opened.buyer_phone} target="_blank" rel="noopener noreferrer"><BrandIcon name="whatsapp"/> {opened.buyer_phone}</a>:<small>Telefone não informado</small>}</div></section>
         {!opened.buyer_phone&&<details className="mo-link-contact"><summary>Vincular cliente existente</summary><OrderContact db={db} shop={shop} order={opened.id} contact={opened.customer_id??null} onSaved={refresh}/></details>}
         <h3 className="mo-section-title"><ShoppingBag size={17}/> Itens do pedido <small>{opened.items.reduce((n,item)=>n+item.quantity,0)} un.</small></h3>
         <div className="mo-items">{opened.items.map((item,index)=><div className="mo-item" key={item.variant+index}><span className="mo-item-icon"><Package size={21}/></span><div><strong>{item.name}</strong><small>{item.label!=="Padrão"?item.label+" · ":""}{item.quantity} × {money(item.price_cents)}</small></div><b>{money(item.quantity*item.price_cents)}</b></div>)}</div>
         {opened.catalog_checkout&&<section className="mo-customer"><div><small>Pagamento e recebimento</small><strong>{paymentLabelsCatalog[opened.catalog_checkout.payment]} · {opened.catalog_checkout.fulfillment==="delivery"?"Entrega":"Retirada na loja"}</strong>{opened.catalog_checkout.payment==="cash"&&<span>{opened.catalog_checkout.needs_change?"Troco para "+money(opened.catalog_checkout.tender_cents??0)+" · Estimado: "+money(opened.catalog_checkout.change_cents??0):"Sem troco"}</span>}{opened.catalog_checkout.address&&<span>{addressText(opened.catalog_checkout.address)}</span>}{opened.catalog_checkout.pickup_address&&<span>{opened.catalog_checkout.pickup_address}</span>}</div></section>}
         {opened.catalog_checkout?.fulfillment==="delivery"&&opened.catalog_checkout.delivery_fee_cents!==undefined&&<div className="mo-delivery-summary"><div><span>Subtotal dos produtos</span><strong>{money(opened.total_cents-opened.catalog_checkout.delivery_fee_cents)}</strong></div><div><span>Taxa de entrega</span><strong>{opened.catalog_checkout.delivery_fee_cents?money(opened.catalog_checkout.delivery_fee_cents):"Grátis"}</strong></div></div>}
         <div className="mo-total"><span>Total do pedido</span><strong>{money(opened.total_cents)}</strong></div>
         {error&&<p className="mo-error" role="alert">{error}</p>}
         {opened.channel==="whatsapp"&&opened.status==="requested"&&<div className="mo-actions">
          {confirmation?<div className="mo-confirm"><h3>{confirmation==="confirm"?"Confirmar venda realizada?":"Marcar venda não realizada?"}</h3><p>{confirmation==="confirm"?"Os produtos serão baixados do estoque e o valor será lançado no financeiro.":opened.confirmed_at?"Os itens serão devolvidos ao estoque e a receita será retirada do financeiro.":"O estoque permanecerá disponível e o valor não entrará no financeiro."}</p><div className="mo-buttons"><button type="button" className="vt-secondary" disabled={busy} onClick={()=>setConfirmation(undefined)}><ArrowLeft size={16}/> Voltar</button><RippleButton type="button" className={confirmation==="confirm"?"mo-primary":"mo-cancel"} disabled={busy} onClick={()=>void updateOrder(opened,confirmation)}>{busy?"Salvando…":"Confirmar alteração"}</RippleButton></div></div>:<div className="mo-buttons"><button type="button" className="mo-cancel" onClick={()=>setConfirmation("cancel")}><X size={17}/> Venda não realizada</button>{!opened.confirmed_at&&<button type="button" className="mo-primary" onClick={()=>setConfirmation("confirm")}><Check size={18}/> Venda realizada</button>}</div>}
         </div>}
       </>}
     </div>
   </Dialog>}
 </section>;
}
