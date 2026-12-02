import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Sparkles,ShieldCheck,RefreshCw,Wallet,Activity,Server,AlertCircle} from "lucide-react";
import {aiRequest} from "./client";
import {settingsSchema,type AISettings,type AIControlState} from "./control-contracts";
import {centsBRL,formatCredits} from "./contracts";
import type {Store} from "../control/repository";
import "./control.css";
const numbers=[{key:"weekly_images",label:"Imagens gratuitas por semana",min:0,max:20},{key:"weekly_text",label:"Mensagens gratuitas por semana",min:0,max:200},{key:"daily_global_limit",label:"Limite global de chamadas por dia",min:1,max:10000},{key:"daily_image_limit",label:"Limite global de imagens por dia",min:0,max:1000},{key:"minimum_topup_cents",label:"Recarga mínima (centavos)",min:990,max:100000},{key:"text_cents",label:"Preço por tarefa (centavos)",min:0,max:10000},{key:"image_cents",label:"Preço por imagem (centavos)",min:0,max:10000}] as const;
const brl=(value:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL",minimumFractionDigits:2,maximumFractionDigits:4}).format(value);
const operations:Record<string,string>={chat:"Conversa / consulta",create_product:"Cadastro de produto",create_category:"Cadastro de categoria",banner:"Criação de banner",category:"Imagem de categoria",product:"Imagem de produto"};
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
   {data.summary&&<section className="kd-panel aic-panel"><h2>Financeiro da inteligência artificial</h2><p>Acumulado do histórico registrado · dólar comercial R$ 6,00 · multiplicador 4x. Receita de consumo exclui créditos promocionais e não se confunde com as recargas recebidas.</p><div className="aic-financial-grid">{[
   ["Custo OpenAI medido",brl(data.summary.cost_nano_usd*6/1e9)],
   ["Receita de consumo pago",brl(data.summary.paid_credits/1000)],
   ["Resultado bruto da IA",brl(data.summary.paid_credits/1000-data.summary.cost_nano_usd*6/1e9)],
   ["Recargas confirmadas",centsBRL(data.summary.topups_cents)],
   ["Créditos pagos utilizados",formatCredits(data.summary.paid_credits)],
   ["Créditos promocionais usados",formatCredits(data.summary.free_credits)],
   ["Tokens de entrada",Number(data.summary.input_tokens).toLocaleString("pt-BR")],
   ["Tokens de saída (inclui raciocínio)",Number(data.summary.output_tokens).toLocaleString("pt-BR")]
   ].map(([title,value])=><article key={title}><small>{title}</small><strong>{value}</strong></article>)}</div><p>Margem bruta: {data.summary.paid_credits>0?((1-data.summary.cost_nano_usd*6/1e9/(data.summary.paid_credits/1000))*100).toFixed(1)+"%":"—"}. Não inclui taxas, tributos ou infraestrutura.</p><small>Histórico anterior estimado pelas tarifas de referência quando há tokens registrados. {data.summary.unknown_costs} operações com custo não mensurado; {data.summary.review_count} em revisão. Valores não conciliados com a fatura da OpenAI.</small></section>}
   <section className="kd-panel aic-panel"><h2>Modelos e disponibilidade</h2><p>Assistente: <strong>{data.text_model}</strong></p><p>Imagens: <strong>{data.image_model}</strong></p><button type="button" disabled={busy||!data.configured} onClick={()=>void checkModels()}><RefreshCw size={16}/> Verificar acesso aos modelos</button>{probe&&<ul>{probe.map(p=><li key={p.model}>{p.model}: {p.available?"acesso confirmado":"indisponível (HTTP "+p.status+")"}</li>)}</ul>}<small>Consulta de metadados, sem gerar conteúdo. A geração real ainda requer teste.</small>{!data.worker_enabled&&<p className="aic-note"><AlertCircle size={18}/> A variável KATALU_AI_ENABLED está desativada no Worker. Nenhuma geração será executada enquanto permanecer false.</p>}</section>
   <form className="kd-panel aic-panel" onSubmit={save}><h2>Ativação, limites e preços</h2><p>{settings.metered_enabled?"Tarifa real por token × R$ 6 × 4. 10 créditos por centavo. Sem taxa adicional.":"Modo legado enquanto a nova cobrança não estiver ativa."}</p><div className="aic-switches">{switches.map(({key,label})=><label key={key}><input type="checkbox" checked={settings[key]} onChange={e=>setSettings({...settings,[key]:e.target.checked})}/>{label}</label>)}</div><div className="aic-fields">{settings.metered_enabled&&<label>Créditos gratuitos por semana<input type="number" min={0} max={100000} step={1} required value={settings.weekly_credits??750} onChange={e=>setSettings({...settings,weekly_credits:Number(e.target.value)})}/></label>}{numbers.filter(({key})=>!settings.metered_enabled||!["weekly_images","weekly_text","text_cents","image_cents"].includes(key)).map(({key,label,min,max})=><label key={key}>{label}<input type="number" required min={min} max={max} step={1} value={Number.isFinite(settings[key])?settings[key]:""} onChange={e=>setSettings({...settings,[key]:e.target.value===""?NaN:Number(e.target.value)})}/></label>)}</div><button type="submit" disabled={busy}>Salvar configurações</button><small>As cotas globais limitam a quantidade de solicitações, não substituem o orçamento do projeto OpenAI.</small></form>
   <section className="kd-panel aic-panel"><h2>Lojas piloto</h2><p>Somente lojas selecionadas podem usar a IA quando a restrição estiver ativa.</p><div className="aic-pilot"><label>Adicionar loja<select value={shop} onChange={e=>setShop(e.target.value)}><option value="">Selecione uma loja</option>{stores.filter(s=>!data.pilots.some(p=>p.store_id===s.id)).map(s=><option key={s.id} value={s.id}>{s.slug}</option>)}</select></label><button type="button" disabled={busy||!shop} onClick={()=>{void run({op:"control_pilot",shop,action:"add"},"Loja adicionada ao piloto.");setShop("");}}>Adicionar ao piloto</button></div>{data.pilots.length?<ul className="aic-list">{data.pilots.map(p=><li key={p.store_id}><span>{label(p.store_id)}</span><button type="button" disabled={busy} onClick={()=>void run({op:"control_pilot",shop:p.store_id,action:"remove"},"Loja removida do piloto.")}>Remover</button></li>)}</ul>:<p>Nenhuma loja piloto selecionada.</p>}</section>
   <section className="kd-panel aic-panel"><h2>Últimas recargas</h2><p>Até 100 registros recentes. Recargas em revisão exigem conciliação antes de liberar o saldo.</p>{data.topups.length?<div className="aic-table"><table><thead><tr><th>Loja</th><th>Valor</th><th>Situação</th></tr></thead><tbody>{data.topups.map(t=><tr key={t.id}><td>{label(t.store_id)}</td><td>{centsBRL(t.amount_cents)}</td><td>{{creating:"Em criação",pending:"Pendente",received:"Recebida",review:"Em revisão",canceled:"Cancelada"}[t.state]??t.state}</td></tr>)}</tbody></table></div>:<p>Nenhuma recarga registrada.</p>}</section>
   <section className="kd-panel aic-panel"><h2>Últimas operações da IA</h2><p>Últimas 100 solicitações, com identificação da loja, tipo de tarefa, custo e consumo. O conteúdo privado do chat não é exibido.</p><button type="button" onClick={()=>void load()} disabled={busy}><RefreshCw size={16}/> Atualizar dados</button>{data.turns.length?<div className="aic-table"><table><thead><tr><th>Loja / ID</th><th>Operação</th><th>Data / estado</th><th>Créditos</th><th>Custo OpenAI</th><th>Receita paga</th><th>Resultado bruto</th></tr></thead><tbody>{data.turns.map(t=>{const paid=t.paid_credits??(t.state==="complete"?t.charge_cents*10:0);const free=t.free_credits??0;const cost=t.cost_nano_usd==null?null:t.cost_nano_usd*6/1e9;return <tr key={t.id}><td><strong>{t.store_name??label(t.store_id)}</strong><small className="aic-store-id">{t.store_id}</small></td><td>{operations[t.operation??t.purpose??""]??(t.mode==="studio"?"Imagem":"Assistente")}{t.operation?.startsWith("create_")&&<small className="aic-store-id">{t.applied?"Cadastro confirmado":"Proposta"}</small>}</td><td>{new Date(t.created_at).toLocaleString("pt-BR")}<small className="aic-store-id">{t.metering_review?"Em revisão":({reserved:"Reservado",complete:"Concluído",failed:"Falhou"}[t.state]??t.state)}</small></td><td>{t.state==="reserved"?formatCredits(t.reserved_credits??t.charge_cents*10)+" reservados":formatCredits(paid+free)}{free>0&&<small className="aic-store-id">{formatCredits(free)} promocionais</small>}</td><td>{cost===null?"Não medido":brl(cost)}</td><td>{brl(paid/1000)}</td><td>{cost===null?"—":brl(paid/1000-cost)}</td></tr>})}</tbody></table></div>:<p>Nenhum consumo registrado.</p>}</section>
   <p className="aic-note"><ShieldCheck size={18}/> Todas as mudanças de configuração são registradas com o administrador responsável.</p>
  </>}
 </div>;
}
