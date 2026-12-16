import {Save,Trash2,X} from "lucide-react";
import {Button} from "../../ui";

/** The editor toolbar delegates all button states and visuals to the shared primitive. */
export function ProductEditorActions({formId,busy,uploads,changed,onClose,onDiscard}:{formId:string;busy:boolean;uploads:number;changed:boolean;onClose:()=>void;onDiscard:()=>void}){
 return <div className="pt-workspace-actions" data-product-editor-actions>
  <Button type="button" variant="secondary" onClick={onClose} disabled={busy||uploads>0}><X size={16} aria-hidden="true"/> Sair do editor</Button>
  {changed&&<Button type="button" variant="danger" disabled={busy||uploads>0} onClick={()=>{if(window.confirm("Descartar as alterações deste rascunho?"))onDiscard();}}><Trash2 size={16} aria-hidden="true"/> Descartar rascunho</Button>}
  <Button type="submit" variant="primary" form={formId} busy={busy} feedback={{busyLabel:"Salvando…"}} disabled={uploads>0}><Save size={16} aria-hidden="true"/>{uploads?"Enviando fotos…":"Salvar produto"}</Button>
 </div>;
}
