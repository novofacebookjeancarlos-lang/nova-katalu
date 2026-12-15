import {useId,useState,type ReactNode} from "react";
import {Eye,EyeOff,ShieldCheck,LockKeyhole,ArrowLeft} from "lucide-react";
import {motion,useReducedMotion} from "motion/react";
import {BrandLink} from "../../components/brand-link";
import {publicStoreDomain} from "../../lib/host-routing";
import "./control-access.css";
const site="https://"+publicStoreDomain+"/";

export function ControlAccessShell({title,description,step,children}:{title:string;description:string;step:"credentials"|"code"|"restricted";children:ReactNode}){
 const reduce=useReducedMotion();
 return <main className="ca-access" data-admin-appearance="tailadmin">
  <aside className="ca-aside"><BrandLink href={site}/><div className="ca-aside-copy"><span className="ca-emblem"><ShieldCheck size={32}/></span><small>Katálu · Administração</small><h2>Controle da plataforma, em um só lugar.</h2><p>Um ambiente reservado à operação administrativa, com acesso separado da área dos lojistas.</p><div className="ca-security"><LockKeyhole size={18}/> Acesso restrito</div></div><small>Ambiente administrativo</small></aside>
  <div className="ca-main"><div className="ca-mobile-brand"><BrandLink href={site}/></div><motion.section className="ca-card" initial={reduce?false:{y:18}} animate={{y:0}} transition={{type:"spring",bounce:.08,duration:reduce?0:.5}} aria-labelledby="ca-title">
   <div className="ca-steps" aria-label="Etapa de autenticação"><span data-current={step==="credentials"}><span>1</span> Identificação</span><i aria-hidden="true"/><span data-current={step==="code"}><span>2</span> Verificação</span></div>
   <span className="ca-symbol"><ShieldCheck size={23}/></span><h1 id="ca-title">{title}</h1><p className="ca-description">{description}</p>{children}
   <a href={site} className="ca-back"><ArrowLeft size={15}/> Voltar ao site</a>
  </motion.section><footer>Katálu Control · Uso administrativo</footer></div>
 </main>;
}
export function SecretField({label,name,autoComplete,maxLength,disabled}:{label:string;name:string;autoComplete:string;maxLength?:number;disabled?:boolean}){
 const [show,setShow]=useState(false);
 const id=useId();
 return <div className="ca-field"><label htmlFor={id}>{label}</label><span className="ca-secret"><input id={id} type={show?"text":"password"} name={name} autoComplete={autoComplete} maxLength={maxLength} required disabled={disabled}/><button type="button" aria-label={show?"Ocultar "+label.toLowerCase():"Mostrar "+label.toLowerCase()} aria-pressed={show} disabled={disabled} onClick={()=>setShow(!show)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></div>;
}
