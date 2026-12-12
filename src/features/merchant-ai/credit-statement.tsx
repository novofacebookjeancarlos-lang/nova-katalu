import {useCallback,useEffect,useRef,useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import {aiRequest} from "./client";
import {formatCredits,type StatementEntry,type StatementPage} from "./contracts";
const statuses:Record<string,string>={complete:"Concluído",failed:"Falhou / reserva liberada",reserved:"Em processamento",creating:"Em criação",pending:"Pendente",received:"Recebida",review:"Em revisão",canceled:"Cancelada"};
export function CreditStatement({db,shop}:{db:SupabaseClient;shop:string}){
 const [rows,setRows]=useState<StatementEntry[]>([]),[more,setMore]=useState(false),[offset,setOffset]=useState(0),[error,setError]=useState(""),[busy,setBusy]=useState(true);
 const active=useRef(0);
 const load=useCallback(async(next:number)=>{
  const request=++active.current;setBusy(true);setError("");
  try{
   const data=await aiRequest<StatementPage>(db,{op:"statement",shop,offset:next});
   if(request!==active.current)return;
   setRows(prev=>{const map=new Map((next===0?[]:prev).map(e=>[e.kind+e.id,e]));for(const e of data.entries)map.set(e.kind+e.id,e);return [...map.values()].sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id));});setMore(data.has_more);setOffset(next);
  }catch{if(request===active.current)setError("Não foi possível consultar o extrato. Tente novamente.");}
  finally{if(request===active.current)setBusy(false);}
 },[db,shop]);
 useEffect(()=>{void load(0);return()=>{active.current++;};},[load]);
 return <section className="ai-statement"><header><div><h2>Extrato de créditos</h2><p>Recargas, consumo promocional e pago, e solicitações em revisão.</p></div><button type="button" disabled={busy} onClick={()=>void load(0)}>Atualizar extrato</button></header>
 {error&&<p role="alert">{error}</p>}
 {busy&&!rows.length?<p role="status">Carregando extrato…</p>:!rows.length?<p>Nenhuma movimentação registrada.</p>:<ul>{rows.map(row=><li key={row.kind+row.id}><div><strong>{row.label}</strong><small>{new Date(row.created_at).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"})} · {statuses[row.state]??row.state}</small></div><div className="ai-statement-value"><strong>{row.state==="reserved"?formatCredits(row.reserved_credits,row.original_unit)+" reservados":(row.kind==="topup"&&row.paid_credits>0?"+":row.paid_credits+row.free_credits>0?"−":"")+formatCredits(row.paid_credits+row.free_credits,row.original_unit)}</strong>{row.free_credits>0&&<small>{formatCredits(row.free_credits,row.original_unit)} promocionais</small>}{row.kind==="consumption"&&row.paid_credits>0&&<small>{formatCredits(row.paid_credits,row.original_unit)} comprados</small>}</div></li>)}</ul>}
 {more&&<button type="button" disabled={busy} onClick={()=>void load(offset+50)}>{busy?"Carregando…":"Carregar mais movimentações"}</button>}
 </section>;
}