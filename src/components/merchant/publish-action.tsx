import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {useRef,useState} from "react";
import {Send} from "lucide-react";
import {ActionButton} from "../../ui/vitrina/primitives";
export function PublishAction({publish,label,revision,disabled=false}:{publish:()=>Promise<boolean>;label:string;revision:string;disabled?:boolean}){
  const notify=useActionNotification();
  const [state,setState]=useState<"idle"|"busy"|"saved"|"error">("idle");
  const running=useRef(false);
  const [savedRevision,setSavedRevision]=useState<string>();
  return <div className="ms-save">
    <ActionButton type="button" variant="primary" className="ms-save-button" busy={state==="busy"} feedback={{busyLabel:label.startsWith("Salvar")?"Salvando…":"Publicando…",successLabel:label.startsWith("Salvar")?"Salvo":"Publicado",confirmed:state==="saved"&&savedRevision===revision,errorLabel:"Tentar novamente",failed:state==="error"}} disabled={disabled} onClick={async()=>{
      if(running.current)return;
      running.current=true;setState("busy");
      try{const ok=await publish();if(ok)setSavedRevision(revision);setState(ok?"saved":"error");/* The shared editor owns save/publish notifications. */}catch{setState("error");notify("error","Não foi possível publicar. Confira sua conexão e tente novamente.");}finally{running.current=false;}
    }}>
      <Send size={17} aria-hidden="true"/>{label}
    </ActionButton>
    <span className="sr-only" role="status">
      {state==="saved"&&savedRevision===revision?(label.startsWith("Salvar")?"Salvo com sucesso":"Publicado com sucesso"):state==="error"?"Não foi possível concluir. Confira o aviso.":""}
    </span>
  </div>;
}
