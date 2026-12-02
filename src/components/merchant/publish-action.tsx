import {useRef,useState} from "react";
import {Check,LoaderCircle} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
export function PublishAction({publish,label,revision,disabled=false}:{publish:()=>Promise<boolean>;label:string;revision:string;disabled?:boolean}){
  const [state,setState]=useState<"idle"|"busy"|"saved"|"error">("idle");
  const reduce=useReducedMotion();
  const running=useRef(false);
  const [savedRevision,setSavedRevision]=useState<string>();
  return <div className="ms-save">
    <RippleButton type="button" className="ms-save-button" disabled={disabled||state==="busy"} onClick={async()=>{
      if(running.current)return;
      running.current=true;setState("busy");
      try{const ok=await publish();if(ok)setSavedRevision(revision);setState(ok?"saved":"error");}catch{setState("error");}finally{running.current=false;}
    }}>
      {state==="busy"?<><LoaderCircle className="ms-spin" size={17}/> Salvando…</>:label}
    </RippleButton>
    <span className="ms-save-feedback" role="status">
      {state==="saved"&&savedRevision===revision&&<motion.span initial={reduce?false:{opacity:0,y:5}} animate={{opacity:1,y:0}}><Check size={14}/> Publicado com sucesso</motion.span>}
      {state==="error"&&<span className="ms-save-error">Não publicado. Confira o aviso.</span>}
    </span>
  </div>;
}
