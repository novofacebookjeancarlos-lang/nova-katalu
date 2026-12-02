import {CheckCircle2,ListChecks} from "lucide-react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
import type {PreparedAction} from "./actions";
const names={edit_product:"Editar produto",rename_category:"Renomear categoria",adjust_stock:"Movimentar estoque",confirm_order:"Confirmar pedido WhatsApp",cancel_order:"Cancelar pedido WhatsApp"};
export function ActionCard({proposal,applied,busy,onConfirm}:{proposal:PreparedAction;applied:boolean;busy:boolean;onConfirm:()=>void}){
 return <section className="ai-proposal" aria-label="Proposta de alteração"><header><span className="ai-proposal-icon"><ListChecks size={21}/></span><div><small>{names[proposal.action]}</small><h3>{proposal.target_name}</h3></div></header>
 <dl className="ai-action-details">{proposal.details.map(d=><div key={d.label}><dt>{d.label}</dt><dd><span>Antes: {d.before}</span><strong>Depois: {d.after}</strong></dd></div>)}</dl>
 {applied?<p className="ai-success"><CheckCircle2 size={17}/> Alteração concluída.</p>:<><p>Revise a alteração. A operação será realizada somente após sua confirmação.</p><RippleButton type="button" disabled={busy} onClick={onConfirm}>Confirmar {names[proposal.action].toLocaleLowerCase("pt-BR")}</RippleButton></>}
 </section>;
}
