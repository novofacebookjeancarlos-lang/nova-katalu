import {useCallback,useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
type Campaign={enabled:boolean;maxGrants:number;eligibleFrom:string;granted:number;active:number};
export function TrialCampaign({db}:{db:SupabaseClient}){
  const [data,setData]=useState<Campaign|null>(null),[enabled,setEnabled]=useState(false),[limit,setLimit]=useState(30);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const load=useCallback(async()=>{
    const {data,error}=await db.rpc("control_personalized_trial_campaign");
    if(error||!data){setError("Campanha ainda indisponível neste ambiente.");return;}
    const c=data as Campaign;setData(c);setEnabled(c.enabled);setLimit(c.maxGrants||30);
  },[db]);
  useEffect(()=>{void load();},[load]);
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||!data)return;
    const reason=String(new FormData(e.currentTarget).get("reason")??"").trim();
    if(!Number.isSafeInteger(limit)||limit<data.granted||limit>100000||reason.length<3)return;
    setBusy(true);setError("");setNotice("");
    try{
      const {error}=await db.rpc("control_set_personalized_trial_campaign",{enable_campaign:enabled,grant_limit:limit,reason});
      if(error)throw error;
      setNotice("Configuração registrada. Cortesias concedidas não foram alteradas.");await load();
    }catch{setError("Não foi possível alterar a campanha. Confira o ambiente e o total de vagas.");}
    finally{setBusy(false);}
  }
  return <section className="kd-panel control-report-summary" aria-label="Cortesia de lançamento"><h3>Cortesia de lançamento · 30 dias</h3>
    <p>Homologação. Desativar novas adesões não reduz os 30 dias já concedidos.</p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {data?<><dl className="control-detail-list"><div><dt>Vagas usadas</dt><dd>{data.granted}/{data.maxGrants}</dd></div><div><dt>Cortesias vigentes</dt><dd>{data.active}</dd></div></dl>
      <form onSubmit={save}><label><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>setEnabled(e.target.checked)}/> Permitir novas adesões</label>
        <div className="form-grid"><label>Total de vagas<input type="number" required min={data.granted} max={100000} step={1} value={limit} disabled={busy} onChange={e=>setLimit(Number(e.target.value))}/></label><label>Motivo<input name="reason" minLength={3} maxLength={500} required disabled={busy}/></label></div>
        <button className="control-secondary" type="submit" disabled={busy}>{busy?"Salvando…":"Salvar campanha"}</button></form></>:<button type="button" onClick={()=>void load()}>Consultar campanha</button>}
  </section>;
}
