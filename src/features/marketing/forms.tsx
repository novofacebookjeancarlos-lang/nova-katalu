import { type FormEvent } from "react";
import { Button as ActionButton, Field, InlineNotice as InlineStatus, Input as TextInput, Textarea as TextArea, Select as SelectInput, Dialog, Choice } from "../../ui";

import { numberOrBlank,numberFromDraft } from "../../lib/numeric-input";
import type {Campaign,Coupon} from "./types";
type FormProps<T>={draft:Partial<T>;onChange:(next:Partial<T>)=>void;onSave:(e:FormEvent<HTMLFormElement>)=>void;onClose:()=>void;busy:boolean;error:string};
function dateField(value:string|null|undefined){return value?new Date(new Date(value).getTime()-new Date(value).getTimezoneOffset()*60000).toISOString().slice(0,16):"";}
function Dates({draft,update}:{draft:{starts_at?:string;ends_at?:string|null};update:(value:{starts_at?:string;ends_at?:string|null})=>void}){
 return <div className="pt-form-grid">
  <Field label="Início" hint="Em branco: inicia ao salvar."><TextInput type="datetime-local" value={dateField(draft.starts_at)} onChange={e=>update({starts_at:e.target.value?new Date(e.target.value).toISOString():undefined})}/></Field>
  <Field label="Fim" hint="Em branco: sem data final."><TextInput type="datetime-local" value={dateField(draft.ends_at)} onChange={e=>update({ends_at:e.target.value?new Date(e.target.value).toISOString():null})}/></Field>
 </div>;
}
function Footer({busy,onClose,label}:{busy:boolean;onClose:()=>void;label:string}){
 return <footer className="pt-workspace-actions"><ActionButton type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancelar</ActionButton><ActionButton variant="primary" type="submit" busy={busy} feedback={{busyLabel:"Salvando…"}}>{label}</ActionButton></footer>;
}
export function CampaignForm({draft:c,onChange,onSave,onClose,busy,error}:FormProps<Campaign>){
 const update=(patch:Partial<Campaign>)=>onChange({...c,...patch});
 return <Dialog open title={c.id?"Editar campanha":"Nova campanha"} description="Organize a oferta e a mensagem de divulgação." busy={busy} onClose={onClose}>
  <form className="pt-workspace-form" onSubmit={onSave}>
   {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   <fieldset className="pt-form-fieldset" disabled={busy}><legend className="ui-card-title">Informações da campanha</legend>
    <Field label="Nome da campanha"><TextInput required minLength={2} maxLength={120} value={c.name??""} onChange={e=>update({name:e.target.value})}/></Field>
    <Field label="Mensagem" hint="Texto enviado junto com o link da loja."><TextArea rows={4} maxLength={1500} value={c.message??""} onChange={e=>update({message:e.target.value})}/></Field>
   </fieldset>
   <fieldset className="pt-form-fieldset" disabled={busy}><legend className="ui-card-title">Vigência e status</legend><Dates draft={c} update={update}/><label className="pt-picker-option"><input className="ui-choice-input" type="checkbox" checked={c.active??false} onChange={e=>update({active:e.target.checked})}/><span>Ativar campanha<small>Define se a campanha está ativa.</small></span></label></fieldset>
   <Footer busy={busy} onClose={onClose} label="Salvar campanha"/>
  </form>
 </Dialog>;
}
export function CouponForm({draft:c,onChange,onSave,onClose,busy,error,campaigns}:FormProps<Coupon>&{campaigns:Campaign[]}){
 const update=(patch:Partial<Coupon>)=>onChange({...c,...patch});
 const fixed=c.kind==="fixed";
 return <Dialog open title={c.id?"Editar cupom":"Novo cupom"} description="Configure o desconto, as condições e a validade." busy={busy} onClose={onClose}>
  <form className="pt-workspace-form" onSubmit={onSave}>
   {error&&<InlineStatus tone="danger">{error}</InlineStatus>}
   <fieldset className="pt-form-fieldset" disabled={busy}><legend className="ui-card-title">Identificação e desconto</legend>
    <Field label="Código" hint="De 3 a 32 caracteres: letras, números, hífen ou sublinhado."><TextInput required pattern="[A-Za-z0-9_\-]{3,32}" maxLength={32} value={c.code??""} onChange={e=>update({code:e.target.value.toUpperCase()})}/></Field>
    <div className="pt-form-grid">
     <Field label="Tipo"><SelectInput value={c.kind??"percent"} onChange={e=>update({kind:e.target.value==="fixed"?"fixed":"percent",value:undefined})}><option value="percent">Percentual</option><option value="fixed">Valor fixo</option></SelectInput></Field>
     <Field label={fixed?"Valor do desconto (R$)":"Desconto (%)"}><TextInput type="number" required min={fixed?0.01:1} max={fixed?1000000:100} step={fixed?"0.01":"1"} placeholder={fixed?"0,00":"10"} value={numberOrBlank(c.value===undefined?undefined:c.value/(fixed?100:1))} onChange={e=>update({value:e.target.value===""?undefined:numberFromDraft(e.target.value,fixed?100:1)})}/></Field>
    </div>
   </fieldset>
   <fieldset className="pt-form-fieldset" disabled={busy}><legend className="ui-card-title">Condições de uso</legend>
    <div className="pt-form-grid">
     <Field label="Compra mínima (R$)"><TextInput type="number" min={0} step="0.01" placeholder="0,00" value={numberOrBlank(c.minimum_cents===undefined?undefined:c.minimum_cents/100)} onChange={e=>update({minimum_cents:e.target.value===""?undefined:numberFromDraft(e.target.value,100)})}/></Field>
     <Field label="Limite total de usos" hint="Em branco: sem limite."><TextInput type="number" min={1} max={1000000} value={c.max_uses??""} onChange={e=>update({max_uses:e.target.value?Number(e.target.value):null})}/></Field>
    </div>
    <Field label="Campanha"><SelectInput value={c.campaign_id??""} onChange={e=>update({campaign_id:e.target.value||null})}><option value="">Sem campanha</option>{campaigns.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</SelectInput></Field>
    <label className="pt-picker-option"><input className="ui-choice-input" type="checkbox" checked={c.first_purchase_only??false} onChange={e=>update({first_purchase_only:e.target.checked})}/><span>Exclusivo para primeira compra<small>Identificação pelo e-mail do comprador.</small></span></label>
   </fieldset>
   <fieldset className="pt-form-fieldset" disabled={busy}><legend className="ui-card-title">Vigência e status</legend><Dates draft={c} update={update}/><label className="pt-picker-option"><input className="ui-choice-input" type="checkbox" checked={c.active??true} onChange={e=>update({active:e.target.checked})}/><span>Cupom ativo<small>Habilita o cupom para uso conforme as condições.</small></span></label></fieldset>
   <Footer busy={busy} onClose={onClose} label="Salvar cupom"/>
  </form>
 </Dialog>;
}
