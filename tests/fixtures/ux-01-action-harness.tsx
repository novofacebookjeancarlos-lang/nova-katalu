import {createRoot} from "react-dom/client";
import {createPortal} from "react-dom";
import {RippleButton} from "../../src/ui/vitrina/motion/ripple-button";
import {useRef,useState,type FormEvent} from "react";
import {ActionButton,useActionLock,useActionRevision} from "../../src/ui/vitrina/primitives";
import {ActionFeedbackProvider} from "../../src/ui/vitrina/action-feedback";
import {PublishAction} from "../../src/components/merchant/publish-action";
import {UiIsland} from "../../src/ui";
import "../../src/ui/vitrina/tokens.css";
import "../../src/ui/vitrina/primitives.css";
function Harness(){
 const {revision,markEdited}=useActionRevision();
 const [draft,setDraft]=useState({name:"Loja",settings:{}}),[calls,setCalls]=useState(0),[busy,setBusy]=useState(false),[formCalls,setFormCalls]=useState(0);
 const resolve=useRef<(result:boolean)=>void>(()=>{}),resolveForm=useRef<()=>void>(()=>{});
 const lock=useActionLock();
 function publish(){setCalls(n=>n+1);return new Promise<boolean>(done=>{resolve.current=done;});}
 async function submit(event:FormEvent){event.preventDefault();if(!lock.acquire())return;setBusy(true);setFormCalls(n=>n+1);try{await new Promise<void>(done=>{resolveForm.current=done;});}finally{lock.release();setBusy(false);}}
 return <main><h1>Provas UX-01</h1><section aria-label="Controles antigos"><button type="button">Botão nativo</button><RippleButton type="button">Botão legado</RippleButton>{createPortal(<div role="region" aria-label="Portal de teste"><button type="button">Botão no portal</button></div>,document.body)}</section><ActionFeedbackProvider><section aria-label="Lojista"><UiIsland><PublishAction label="Salvar configurações" revision={revision} publish={publish}/></UiIsland><output aria-label="Solicitações de publicação">{calls}</output><button onClick={()=>{setDraft({settings:{normalized:true},name:"Loja"});resolve.current(true);}}>Confirmar retorno</button><output aria-label="Rascunho normalizado">{JSON.stringify(draft)}</output><button onClick={()=>resolve.current(false)}>Recusar retorno</button><button onClick={()=>{markEdited();setDraft({name:"Editada",settings:{}});}}>Editar revisão</button></section><section aria-label="Control"><form onSubmit={submit}><ActionButton type="submit" busy={busy} feedback={{busyLabel:"Salvando…"}}>Salvar dados</ActionButton></form><output aria-label="Solicitações do formulário">{formCalls}</output><button onClick={()=>resolveForm.current()}>Encerrar retorno</button></section></ActionFeedbackProvider></main>;
}
export function mount(){createRoot(document.getElementById("root")!).render(<Harness/>);}
