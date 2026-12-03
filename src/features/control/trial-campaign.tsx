import {useCallback,useEffect,useState,type FormEvent} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
type Campaign={enabled:boolean;eligibleFrom:string;granted:number;active:number};
export function TrialCampaign({db}:{db:SupabaseClient}){
  const [data,setData]=useState<Campaign|null>(null),[enabled,setEnabled]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
  const load=useCallback(async()=>{
    const {data,error}=await db.rpc("control_personalized_trial_campaign");
    if(error||!data){setError("Campanha ainda indisponível neste ambiente.");return;}
    const c=data as Campaign;setData(c);setEnabled(c.enabled);
  },[db]);
  useEffect(()=>{void load();},[load]);
  async function save(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(busy||!data)return;
    const reason=String(new FormData(e.currentTarget).get("reason")??"").trim();
    if(reason.length<3)return;
    setBusy(true);setError("");setNotice("");
    try{
      const {error}=await db.rpc("control_set_personalized_trial_campaign",{enable_campaign:enabled,reason});
      if(error)throw error;
      setNotice("Configuração registrada. Cortesias concedidas não foram alteradas.");await load();
    }catch{setError("Não foi possível alterar a campanha. Confira o ambiente.");}
    finally{setBusy(false);}
  }
  return <section className="kd-panel control-report-summary" aria-label="Cortesia de lançamento"><h3>Cortesia de lançamento · 30 dias</h3>
    <p>Homologação · adesões ilimitadas. Desativar novas adesões não reduz os 30 dias já concedidos.</p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {data?<><dl className="control-detail-list"><div><dt>Cortesias concedidas</dt><dd>{data.granted}</dd></div><div><dt>Cortesias vigentes</dt><dd>{data.active}</dd></div></dl>
      <form onSubmit={save}><label><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>setEnabled(e.target.checked)}/> Permitir novas adesões</label>
        <div className="form-grid"><label>Motivo<input name="reason" minLength={3} maxLength={500} required disabled={busy}/></label></div>
        <button className="control-secondary" type="submit" disabled={busy}>{busy?"Salvando…":"Salvar campanha"}</button></form></>:<button type="button" onClick={()=>void load()}>Consultar campanha</button>}
  </section>;
}
