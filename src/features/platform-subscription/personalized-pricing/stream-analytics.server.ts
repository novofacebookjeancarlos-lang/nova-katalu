import {adminDb} from "../../../lib/asaas.server.ts";
import {streamConfig} from "./stream-config.server.ts";
type Observation={uid:string;seconds:number};
const pageSize=100;
export async function readStreamDelivery(accountId:string,token:string,creator:string,start:string,end:string,request:typeof fetch=fetch):Promise<Observation[]>{
  const observations:Observation[]=[];let after="";
  for(let page=0;page<=10;page++){
    const cursor=after?", uid_gt: $after":"";
    const query="query Delivery($accountTag: string!, $creator: string!, $start: string!, $end: string!"+(after?", $after: string!":"")+") { viewer { accounts(filter:{accountTag:$accountTag}) { streamMinutesViewedAdaptiveGroups(limit:100, orderBy:[uid_ASC], filter:{creator:$creator, mediaType:playback, datetime_geq:$start, datetime_lt:$end"+cursor+"}) { dimensions { uid } sum { minutesViewed } } } } }";
    const res=await request("https://api.cloudflare.com/client/v4/graphql",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({query,variables:{accountTag:accountId,creator,start,end,...(after?{after}:{})}}),signal:AbortSignal.timeout(15000)});
    if(!res.ok)throw Error("Métricas indisponíveis");
    const result=await res.json();
    const accounts=result.data?.viewer?.accounts,rows=accounts?.[0]?.streamMinutesViewedAdaptiveGroups;
    if(result.errors?.length||accounts?.length!==1||!Array.isArray(rows)||rows.length>pageSize)throw Error("Resposta de métricas incompleta");
    for(const row of rows){
      const uid=row.dimensions?.uid,minutes=row.sum?.minutesViewed;
      if(typeof uid!=="string"||!/^[a-f0-9]{32}$/i.test(uid)||uid<=after||typeof minutes!=="number"||!Number.isFinite(minutes)||minutes<0||!Number.isSafeInteger(Math.ceil(minutes*60)))throw Error("Métrica inválida ou duplicada");
      observations.push({uid,seconds:Math.ceil(minutes*60)});after=uid;
      if(observations.length>1000)throw Error("Limite de paginação de métricas");
    }
    if(rows.length<pageSize)return observations;
  }
  throw Error("Paginação incompleta");
}
export async function reconcileStreamAnalytics(db:ReturnType<typeof adminDb>,now=new Date()){
  const config=streamConfig();
  const token=process.env.PERSONALIZED_STREAM_ANALYTICS_TOKEN||config.token;
  const cutoff=new Date(now.getTime()-60*60*1000).toISOString();
  const {data,error}=await db.from("personalized_video_cycles").select("id,store_id,period_start,period_end,official_synced_at").gte("period_end",new Date(now.getTime()-2*86400000).toISOString().slice(0,10)).or("official_synced_at.is.null,official_synced_at.lt."+cutoff).order("official_synced_at",{ascending:true,nullsFirst:true}).limit(20);
  if(error)throw error;
  let failures=0;
  for(const cycle of data??[]){
    try{
      const start=Date.parse(cycle.period_start+"T00:00:00-03:00"),end=Date.parse(cycle.period_end+"T00:00:00-03:00")+86400000;
      const until=Math.min(end,now.getTime()-15*60000);
      if(until<=start||until<=Date.parse(cycle.official_synced_at??""))continue;
      const watermark=new Date(until).toISOString();
      const observations=await readStreamDelivery(config.accountId,token,cycle.store_id,new Date(start).toISOString(),watermark);
      const {error:save}=await db.rpc("reconcile_personalized_video_usage",{shop:cycle.store_id,cycle:cycle.id,through_at:watermark,observations});
      if(save)throw save;
    }catch{failures++;}
  }
  return failures;
}
