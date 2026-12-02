import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Sparkles,ShieldCheck,RefreshCw,Wallet,Activity,Server,AlertCircle} from "lucide-react";
import {aiRequest} from "./client";
import {settingsSchema,type AISettings,type AIControlState} from "./control-contracts";
import {centsBRL} from "./contracts";
import type {Store} from "../control/repository";
import "./control.css";
const numbers=[{key:"weekly_images",label:"Imagens gratuitas por semana",min:0,max:20},{key:"weekly_text",label:"Mensagens gratuitas por semana",min:0,max:200},{key:"daily_global_limit",label:"Limite global de chamadas por dia",min:1,max:10000},{key:"daily_image_limit",label:"Limite global de imagens por dia",min:0,max:1000},{key:"minimum_topup_cents",label:"Recarga mínima (centavos)",min:990,max:100000},{key:"text_cents",label:"Preço por tarefa (centavos)",min:0,max:10000},{key:"image_cents",label:"Preço por imagem (centavos)",min:0,max:10000}] as const;
const switches=[{key:"enabled",label:"Ativar inteligência artificial"},{key:"pilot_only",label:"Restringir a lojas piloto"},{key:"paid_enabled",label:"Habilitar consumo de saldo comprado"},{key:"topups_enabled",label:"Habilitar recargas Pix"}] as const;
type Probe={model:string;available:boolean;status:number};
export function AIControl({db,stores}:{db:SupabaseClient;stores:Store[]}){
 const [data,setData]=useState<AIControlState>(),[settings,setSettings]=useState<AISettings>(),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[shop,setShop]=useState(""),[probe,setProbe]=useState<Probe[]>();
 const lock=useRef(false);
 const update=(result:AIControlState)=>{setData(result);setSettings(result.settings);};
 const load=useCallback(async()=>{try{update(await aiRequest<AIControlState>(db,{op:"control_state"}));setError("");}catch(e){setError(e instanceof Error?e.message:"Gestão de IA indisponível.");}},[db]);
 useEffect(()=>{void load();},[load]);
 async function run(body:object,message:string){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");setNotice("");
  try{update(await aiRequest<AIControlState>(db,body));setNotice(message);}catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar.");}
  finally{lock.current=false;setBusy(false);}
 }
 async function checkModels(){
  if(lock.current)return;lock.current=true;setBusy(true);setError("");
  try{const result=await aiRequest<{models:Probe[]}>(db,{op:"control_probe"});setProbe(result.models);}catch(e){setError(e instanceof Error?e.message:"Não foi possível verificar os modelos.");}
  finally{lock.current=false;setBusy(false);}
 }
 function save(event:FormEvent){
  event.preventDefault();const parsed=settingsSchema.safeParse(settings);
  if(!parsed.success){setError("Confira os limites e configure preços positivos antes de ativar recargas.");return;}
  void run({op:"control_save",settings:parsed.data},"Configurações salvas e auditadas.");
 }
 const label=(id:string)=>stores.find(s=>s.id===id)?.slug??id;
 return <div className="ai-control">
  {error&&<p role="alert" className="aic-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data||!settings?<section className="kd-panel"><p>Configurações da IA {error?"indisponíveis.":"carregando…"}</p><button type="button" onClick={()=>void load()}>Tentar novamente</button></section>:<>
   <section className="aic-status"><article className="kd-panel"><Server size={20}/><small>Chave OpenAI</small><strong>{data.configured?"Configurada":"Ausente"}</strong></article><article className="kd-panel"><Sparkles size={20}/><small>Execução no Worker</small><strong>{data.worker_enabled?"Habilitada":"Desativada"}</strong></article><article className="kd-panel"><Activity size={20}/><small>IA no banco</small><strong>{data.settings.enabled?"Ativa":"Desativada"}</strong></article><article className="kd-panel"><Wallet size={20}/><small>Recargas Pix</small><strong>{data.settings.topups_enabled?"Ativas":"Desativadas"}</strong></article></section>
   <section className="kd-panel aic-panel"><h2>Modelos e disponibilidade</h2><p>Assistente: <strong>{data.text_model}</strong></p><p>Imagens: <strong>{data.image_model}</strong></p><button type="button" disabled={busy||!data.configured} onClick={()=>void checkModels()}><RefreshCw size={16}/> Verificar acesso aos modelos</button>{probe&&<ul>{probe.map(p=><li key={p.model}>{p.model}: {p.available?"acesso confirmado":"indisponível (HTTP "+p.status+")"}</li>)}</ul>}<small>Consulta de metadados, sem gerar conteúdo. A geração real ainda requer teste.</small>{!data.worker_enabled&&<p className="aic-note"><AlertCircle size={18}/> A variável KATALU_AI_ENABLED está desativada no Worker. Nenhuma geração será executada enquanto permanecer false.</p>}</section>
   <form className="kd-panel aic-panel" onSubmit={save}><h2>Ativação, limites e preços</h2><p>Comece pelo piloto. Preços em centavos de real; 990 = R$ 9,90.</p><div className="aic-switches">{switches.map(({key,label})=><label key={key}><input type="checkbox" checked={settings[key]} onChange={e=>setSettings({...settings,[key]:e.target.checked})}/>{label}</label>)}</div><div className="aic-fields">{numbers.map(({key,label,min,max})=><label key={key}>{label}<input type="number" required min={min} max={max} step={1} value={Number.isFinite(settings[key])?settings[key]:""} onChange={e=>setSettings({...settings,[key]:e.target.value===""?NaN:Number(e.target.value)})}/></label>)}</div><button type="submit" disabled={busy}>Salvar configurações</button><small>As cotas globais limitam a quantidade de solicitações, não substituem o orçamento do projeto OpenAI.</small></form>
   <section className="kd-panel aic-panel"><h2>Lojas piloto</h2><p>Somente lojas selecionadas podem usar a IA quando a restrição estiver ativa.</p><div className="aic-pilot"><label>Adicionar loja<select value={shop} onChange={e=>setShop(e.target.value)}><option value="">Selecione uma loja</option>{stores.filter(s=>!data.pilots.some(p=>p.store_id===s.id)).map(s=><option key={s.id} value={s.id}>{s.slug}</option>)}</select></label><button type="button" disabled={busy||!shop} onClick={()=>{void run({op:"control_pilot",shop,action:"add"},"Loja adicionada ao piloto.");setShop("");}}>Adicionar ao piloto</button></div>{data.pilots.length?<ul className="aic-list">{data.pilots.map(p=><li key={p.store_id}><span>{label(p.store_id)}</span><button type="button" disabled={busy} onClick={()=>void run({op:"control_pilot",shop:p.store_id,action:"remove"},"Loja removida do piloto.")}>Remover</button></li>)}</ul>:<p>Nenhuma loja piloto selecionada.</p>}</section>
   <section className="kd-panel aic-panel"><h2>Últimas recargas</h2><p>Até 100 registros recentes. Recargas em revisão exigem conciliação antes de liberar o saldo.</p>{data.topups.length?<div className="aic-table"><table><thead><tr><th>Loja</th><th>Valor</th><th>Situação</th></tr></thead><tbody>{data.topups.map(t=><tr key={t.id}><td>{label(t.store_id)}</td><td>{centsBRL(t.amount_cents)}</td><td>{{creating:"Em criação",pending:"Pendente",received:"Recebida",review:"Em revisão",canceled:"Cancelada"}[t.state]??t.state}</td></tr>)}</tbody></table></div>:<p>Nenhuma recarga registrada.</p>}</section>
   <section className="kd-panel aic-panel"><h2>Consumo recente</h2><p>Últimas 100 solicitações, sem acesso ao conteúdo privado das conversas.</p>{data.turns.length?<div className="aic-table"><table><thead><tr><th>Loja</th><th>Modo</th><th>Estado</th><th>Crédito reservado</th></tr></thead><tbody>{data.turns.map(t=><tr key={t.id}><td>{label(t.store_id)}</td><td>{t.mode==="studio"?"Imagem":"Assistente"}</td><td>{{reserved:"Reservado",complete:"Concluído",failed:"Falhou"}[t.state]??t.state}</td><td>{centsBRL(t.charge_cents)}</td></tr>)}</tbody></table></div>:<p>Nenhum consumo registrado.</p>}</section>
   <p className="aic-note"><ShieldCheck size={18}/> Todas as mudanças de configuração são registradas com o administrador responsável.</p>
  </>}
 </div>;
}
