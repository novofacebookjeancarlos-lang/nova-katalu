import {Save,Trash2,X} from "lucide-react";
import {ActionButton} from "../../ui/vitrina/primitives";

/** The editor toolbar delegates all button states and visuals to the shared primitive. */
export function ProductEditorActions({formId,busy,uploads,changed,onClose,onDiscard}:{formId:string;busy:boolean;uploads:number;changed:boolean;onClose:()=>void;onDiscard:()=>void}){
 return <div className="vt-actions vt-editor-actions">
  <ActionButton type="button" variant="secondary" onClick={onClose} disabled={busy||uploads>0}><X size={16} aria-hidden="true"/> Sair do editor</ActionButton>
  {changed&&<ActionButton type="button" variant="danger" disabled={busy||uploads>0} onClick={()=>{if(window.confirm("Descartar as alterações deste rascunho?"))onDiscard();}}><Trash2 size={16} aria-hidden="true"/> Descartar rascunho</ActionButton>}
  <ActionButton type="submit" variant="primary" form={formId} busy={busy} feedback={{busyLabel:"Salvando…"}} disabled={uploads>0}><Save size={16} aria-hidden="true"/>{uploads?"Enviando fotos…":"Salvar produto"}</ActionButton>
 </div>;
}
