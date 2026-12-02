import {useState} from "react";
import {Check,LoaderCircle} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {RippleButton} from "../../ui/vitrina/motion/ripple-button";
export function PublishAction({publish,label,disabled=false}:{publish:()=>Promise<boolean>;label:string;disabled?:boolean}){
  const [state,setState]=useState<"idle"|"busy"|"saved"|"error">("idle");
  const reduce=useReducedMotion();
  return <div className="ms-save">
    <RippleButton type="button" className="ms-save-button" disabled={disabled||state==="busy"} onClick={async()=>{
      setState("busy");try{setState(await publish()?"saved":"error");}catch{setState("error");}
    }}>
      {state==="busy"?<><LoaderCircle className="ms-spin" size={17}/> Salvando…</>:label}
    </RippleButton>
    <span className="ms-save-feedback" role="status">
      {state==="saved"&&<motion.span initial={reduce?false:{opacity:0,y:5}} animate={{opacity:1,y:0}}><Check size={14}/> Publicado com sucesso</motion.span>}
      {state==="error"&&<span className="ms-save-error">Não publicado. Confira o aviso.</span>}
    </span>
  </div>;
}
