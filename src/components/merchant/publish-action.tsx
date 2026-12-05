import { useActionNotification } from "../../ui/vitrina/action-feedback";
import {useRef,useState} from "react";
import {Check,LoaderCircle,Send} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
export function PublishAction({publish,label,revision,disabled=false}:{publish:()=>Promise<boolean>;label:string;revision:string;disabled?:boolean}){
  const notify=useActionNotification();
  const [state,setState]=useState<"idle"|"busy"|"saved"|"error">("idle");
  const reduce=useReducedMotion();
  const running=useRef(false);
  const [savedRevision,setSavedRevision]=useState<string>();
  return <div className="ms-save">
    <RippleButton type="button" className="ms-save-button" disabled={disabled||state==="busy"} onClick={async()=>{
      if(running.current)return;
      running.current=true;setState("busy");
      try{const ok=await publish();if(ok)setSavedRevision(revision);setState(ok?"saved":"error");notify(ok?"success":"error",ok?"Alterações publicadas com sucesso.":"Não foi possível publicar. Confira o aviso na página e tente novamente.");}catch{setState("error");notify("error","Não foi possível publicar. Confira sua conexão e tente novamente.");}finally{running.current=false;}
    }}>
      {state==="busy"?<><LoaderCircle className="ms-spin" size={17} aria-hidden="true"/> Salvando…</>:<><Send size={17} aria-hidden="true"/>{label}</>}
    </RippleButton>
    <span className="ms-save-feedback" role="status">
      {state==="saved"&&savedRevision===revision&&<motion.span initial={reduce?false:{opacity:0,y:5}} animate={{opacity:1,y:0}}><Check size={14}/> Publicado com sucesso</motion.span>}
      {state==="error"&&<span className="ms-save-error">Não publicado. Confira o aviso.</span>}
    </span>
  </div>;
}
