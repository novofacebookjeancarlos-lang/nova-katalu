import type {Access} from "./access.server.ts";
import type {WorkspaceState,HistoryPage,StatementPage,StatementEntry} from "./contracts.ts";
import {aiAvailable} from "./provider.server.ts";
import {attachmentManifest} from "./attachments.server.ts";
export async function historyPage({admin,store}:Pick<Access,"admin"|"store">,before?:{created_at:string;id:string}):Promise<HistoryPage>{
 let query=admin.from("ai_turns").select("id,conversation_id,mode,purpose,prompt,state,reply,proposal,image_key,usage,charge_cents,reserved_credits,free_credits,paid_credits,pricing_version,created_at,applied_at").eq("store_id",store.id).is("bulk_batch_id",null);
 if(before)query=query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
 const {data,error}=await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(101);
 if(error)throw Error("AI_DB");
 const rows=data??[];
 return {history_has_more:rows.length>100,turns:rows.slice(0,100).map(({image_key,usage,free_credits,paid_credits,...turn})=>({...turn,credits_used:turn.state!=="reserved"&&turn.reserved_credits?free_credits+paid_credits:turn.state==="complete"?turn.charge_cents*10:0,free_credits_used:free_credits,paid_credits_used:turn.reserved_credits?paid_credits:turn.state==="complete"?turn.charge_cents*10:0,has_image:!!image_key,attachment_count:attachmentManifest(usage).length})).reverse()};
}
export async function statementPage({admin,store}:Access,offset:number):Promise<StatementPage>{
 const [turns,topups,config]=await Promise.all([
  admin.from("ai_turns").select("id,mode,purpose,proposal,state,charge_cents,reserved_credits,free_credits,paid_credits,pricing_version,created_at").eq("store_id",store.id).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+50),
  admin.from("ai_topups").select("id,amount_cents,state,created_at,credited_at").eq("store_id",store.id).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+50),
  admin.from("ai_config").select("credit_display_started_at").eq("singleton",true).single()
 ]);
 if(turns.error||topups.error||config.error)throw Error("AI_DB");
 const entries:StatementEntry[]=[];
 for(const t of (turns.data??[]).slice(0,50)){
  const label=t.mode==="studio"?({banner:"Criação de banner",category:"Imagem de categoria",product:"Imagem de produto",logo:"Criação de logo"} as Record<string,string>)[t.purpose]??"Imagem":t.proposal?.action==="create_product"?"Cadastro de produto":t.proposal?.action==="create_category"?"Cadastro de categoria":"Conversa ou consulta";
  entries.push({id:t.id,kind:"consumption",label,original_unit:!t.pricing_version?.startsWith("v4-"),created_at:t.created_at,state:t.state,paid_credits:t.state!=="reserved"&&t.reserved_credits?t.paid_credits:t.state==="complete"?t.charge_cents*10:0,free_credits:t.state==="complete"?t.free_credits:0,reserved_credits:t.state==="reserved"?(t.reserved_credits||t.charge_cents*10):0});
 }
 for(const t of (topups.data??[]).slice(0,50))entries.push({id:t.id,kind:"topup",label:"Recarga Pix",original_unit:Date.parse(t.credited_at??t.created_at)<Date.parse(config.data.credit_display_started_at),created_at:t.credited_at??t.created_at,state:t.state,paid_credits:t.state==="received"?t.amount_cents*10:0,free_credits:0,reserved_credits:0});
 return {entries:entries.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id)),has_more:(turns.data?.length??0)>50||(topups.data?.length??0)>50};
}
export async function state({admin,store}:Access):Promise<WorkspaceState>{
 const start=new Date(); // A função SQL controla o limite; esta data calcula somente apresentação.
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(start);
 const read=(type:string)=>Number(parts.find(p=>p.type===type)?.value);
 const local=new Date(Date.UTC(read("year"),read("month")-1,read("day"),3));
 local.setUTCDate(local.getUTCDate()-(local.getUTCDay()+6)%7);
 const [cfg,wallet,turns,images,chat,pilot,pending,products,categories]=await Promise.all([
  admin.from("ai_config").select("enabled,weekly_images,weekly_text,paid_enabled,topups_enabled,pilot_only,minimum_topup_cents,text_cents,image_cents,metered_enabled,weekly_credits,fx_milli,markup_milli,rates").eq("singleton",true).single(),
  admin.from("ai_wallets").select("balance_cents,blocked_at,credit_remainder").eq("store_id",store.id).maybeSingle(),
  historyPage({admin,store}),
  admin.from("ai_turns").select("id",{head:true,count:"exact"}).eq("store_id",store.id).eq("mode","studio").eq("charge_cents",0).neq("state","failed").gte("created_at",local.toISOString()),
  admin.from("ai_turns").select("id",{head:true,count:"exact"}).eq("store_id",store.id).eq("mode","assistant").eq("charge_cents",0).neq("state","failed").gte("created_at",local.toISOString()),
  admin.from("ai_pilot_stores").select("store_id").eq("store_id",store.id).maybeSingle(),
  admin.from("ai_topups").select("id,amount_cents,state").eq("store_id",store.id).in("state",["creating","pending"]).maybeSingle(),
  admin.from("products").select("id,name").eq("store_id",store.id).order("name").limit(100),
  admin.from("categories").select("id,name").eq("store_id",store.id).order("name").limit(100)
 ]);
 if(cfg.error||wallet.error||images.error||chat.error||pilot.error||pending.error||products.error||categories.error)throw new Error("AI_DB");
 const credits=await admin.rpc("ai_credit_state",{shop:store.id});if(credits.error)throw Error("AI_DB");
 const enabled=cfg.data.enabled&&aiAvailable()&&(!cfg.data.pilot_only||!!pilot.data)&&!wallet.data?.blocked_at;
 const rates=cfg.data.rates??{image_text:5000,image_input:8000,image_output:30000};
 const imageScale=(cfg.data.fx_milli??6000)*(cfg.data.markup_milli??4000)/24000000*Math.max(rates.image_text/5000,rates.image_input/8000,rates.image_output/30000);
 return {enabled,image_min_credits:Math.ceil(750*imageScale),image_max_credits:Math.ceil(6000*imageScale),metered_enabled:cfg.data.metered_enabled,paid_enabled:cfg.data.paid_enabled,balance_credits:credits.data.balance_credits,free_credits:credits.data.free_credits,targets:{products:products.data??[],categories:categories.data??[]},topups_enabled:enabled&&cfg.data.paid_enabled&&cfg.data.topups_enabled,minimum_topup_cents:cfg.data.minimum_topup_cents,wallet_blocked:!!wallet.data?.blocked_at,text_cents:cfg.data.text_cents,image_cents:cfg.data.image_cents,pending_topup:pending.data,balance_cents:wallet.data?.balance_cents??0,images_left:Math.max(0,cfg.data.weekly_images-(images.count??0)),text_left:Math.max(0,cfg.data.weekly_text-(chat.count??0)),...turns};
}
