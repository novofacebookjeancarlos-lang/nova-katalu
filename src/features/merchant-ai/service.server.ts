import {actionContext,verifyAction} from "./actions.server";
import {merchantMetrics} from "./metrics.server";
import {publishGeneratedImage} from "./apply-image.server";
import {aiControl} from "./control.server";
import {topupStart,topupStatus} from "./topups.server";
import {adminDb} from "../../lib/asaas.server";
import {publicDb} from "../../lib/supabase";
import {mediaStore} from "../../lib/r2.server";
import {requestSchema,uuid, type WorkspaceState,type HistoryPage,type StatementPage,type StatementEntry} from "./contracts";
import {aiAvailable,askAssistant,generateImage,assistantBudget,type AssistantInput} from "./provider.server";
import {selectCatalogReferences,catalogPhotoKey,type ReferenceProduct} from "./catalog-image";
import {studioMessages} from "./studio-rules";
import {attachmentManifest,attachmentKey,parseAttachments,saveAttachments,MAX_MULTIPART_BYTES,type Attachment,type AttachmentType} from "./attachments.server";
const response=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const errors:Record<string,string>={AI_ACCESS:"Acesso não autorizado.",AI_DISABLED:"A Katálu IA ainda não foi ativada.",AI_BUSY:"Existe uma solicitação em processamento ou conciliação.",AI_CREDITS:"Saldo insuficiente. Use seus créditos de degustação disponíveis ou faça uma recarga.",AI_LIMIT:"Limite temporário de utilização atingido.",AI_CONFLICT:"Identificador de solicitação inválido.",AI_WALLET_REVIEW:"Saldo bloqueado para conciliação de uma recarga.",AI_CUSTOMER:"Pagador ainda não vinculado à assinatura.",AI_AMOUNT:"Valor da recarga inválido.",AI_RECONCILE:"Recarga em conciliação. Atualize antes de tentar outra.",AI_BANNER_LIMIT:"Limite de banners atingido. Remova um banner antes de aplicar.",AI_PRODUCT_IMAGE_LIMIT:"Produto indisponível ou limite de fotos atingido.",AI_NOT_FOUND:"Imagem ou destino indisponível.",AI_STORAGE:"Não foi possível armazenar a imagem.",AI_CATEGORY:"A categoria não existe mais. Prepare o cadastro novamente.",AI_STALE:"Os dados mudaram desde a proposta. Solicite uma nova ação antes de confirmar.",AI_TARGET:"O destino da operação não foi encontrado."};
async function access(request:Request,shop:string){
 const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];
 if(!token)return;
 const db=publicDb(token);if(!db)return;
 const {data:{user},error}=await db.auth.getUser(token);
 if(error||!user?.email_confirmed_at)return;
 const {data:owns,error:ownerError}=await db.rpc("owns_store",{store:shop});
 if(ownerError||owns!==true)return;
 const {data:paid,error:paidError}=await db.rpc("merchant_paid_access",{shop});
 if(paidError||paid!==true)return;
 const admin=adminDb();
 const {data:store,error:storeError}=await admin.from("stores").select("id,owner_id,slug,draft,suspended_at,onboarding_step").eq("id",shop).eq("owner_id",user.id).maybeSingle();
 if(storeError||!store||store.suspended_at||store.onboarding_step<6)return;
 return {admin,store,actor:user.id,merchantDb:db};
}
type Access=NonNullable<Awaited<ReturnType<typeof access>>>;
async function historyPage({admin,store}:Pick<Access,"admin"|"store">,before?:{created_at:string;id:string}):Promise<HistoryPage>{
 let query=admin.from("ai_turns").select("id,conversation_id,mode,purpose,prompt,state,reply,proposal,image_key,usage,charge_cents,reserved_credits,free_credits,paid_credits,pricing_version,created_at,applied_at").eq("store_id",store.id).is("bulk_batch_id",null);
 if(before)query=query.or(`created_at.lt.${before.created_at},and(created_at.eq.${before.created_at},id.lt.${before.id})`);
 const {data,error}=await query.order("created_at",{ascending:false}).order("id",{ascending:false}).limit(101);
 if(error)throw Error("AI_DB");
 const rows=data??[];
 return {history_has_more:rows.length>100,turns:rows.slice(0,100).map(({image_key,usage,free_credits,paid_credits,...turn})=>({...turn,credits_used:turn.state==="complete"?(turn.reserved_credits?free_credits+paid_credits:turn.charge_cents*10):0,free_credits_used:free_credits,paid_credits_used:turn.reserved_credits?paid_credits:turn.state==="complete"?turn.charge_cents*10:0,has_image:!!image_key,attachment_count:attachmentManifest(usage).length})).reverse()};
}
async function statementPage({admin,store}:Access,offset:number):Promise<StatementPage>{
 const [turns,topups,config]=await Promise.all([
  admin.from("ai_turns").select("id,mode,purpose,proposal,state,charge_cents,reserved_credits,free_credits,paid_credits,pricing_version,created_at").eq("store_id",store.id).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+50),
  admin.from("ai_topups").select("id,amount_cents,state,created_at,credited_at").eq("store_id",store.id).order("created_at",{ascending:false}).order("id",{ascending:false}).range(offset,offset+50),
  admin.from("ai_config").select("credit_display_started_at").eq("singleton",true).single()
 ]);
 if(turns.error||topups.error||config.error)throw Error("AI_DB");
 const entries:StatementEntry[]=[];
 for(const t of (turns.data??[]).slice(0,50)){
  const label=t.mode==="studio"?({banner:"Criação de banner",category:"Imagem de categoria",product:"Imagem de produto",logo:"Criação de logo"} as Record<string,string>)[t.purpose]??"Imagem":t.proposal?.action==="create_product"?"Cadastro de produto":t.proposal?.action==="create_category"?"Cadastro de categoria":"Conversa ou consulta";
  entries.push({id:t.id,kind:"consumption",label,original_unit:!t.pricing_version?.startsWith("v4-"),created_at:t.created_at,state:t.state,paid_credits:t.state==="complete"?(t.reserved_credits?t.paid_credits:t.charge_cents*10):0,free_credits:t.state==="complete"?t.free_credits:0,reserved_credits:t.state==="reserved"?(t.reserved_credits||t.charge_cents*10):0});
 }
 for(const t of (topups.data??[]).slice(0,50))entries.push({id:t.id,kind:"topup",label:"Recarga Pix",original_unit:Date.parse(t.credited_at??t.created_at)<Date.parse(config.data.credit_display_started_at),created_at:t.credited_at??t.created_at,state:t.state,paid_credits:t.state==="received"?t.amount_cents*10:0,free_credits:0,reserved_credits:0});
 return {entries:entries.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.id.localeCompare(a.id)),has_more:(turns.data?.length??0)>50||(topups.data?.length??0)>50};
}
async function state({admin,store}:Access):Promise<WorkspaceState>{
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
export async function aiPost(request:Request){
 try{
  const type=request.headers.get("content-type")??"";
  const multipart=type.startsWith("multipart/form-data;");
  if(!request.body||!multipart&&!type.startsWith("application/json"))return response({message:"Solicitação inválida."},400);
  let uploadScope:Access|undefined;
  let attachments:Attachment[]=[];
  if(multipart){
   const shop=uuid.safeParse(new URL(request.url).searchParams.get("shop"));
   if(!shop.success)return response({message:errors.AI_ACCESS},403);
   uploadScope=await access(request,shop.data);
   if(!uploadScope)return response({message:errors.AI_ACCESS},403);
   if(!aiAvailable())return response({message:errors.AI_DISABLED},503);
  }
  const limit=multipart?MAX_MULTIPART_BYTES:16000;
  if(Number(request.headers.get("content-length"))>limit)return response({message:"Mensagem ou imagens excedem o tamanho permitido."},413);
  const reader=request.body.getReader();let size=0;const chunks:Uint8Array[]=[];
  while(true){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>limit){await reader.cancel();return response({message:"Mensagem ou imagens excedem o tamanho permitido."},413);}chunks.push(next.value);}
  let body:unknown;
  try{
   const bytes=new Uint8Array(Buffer.concat(chunks));
   if(multipart){
    const form=await new Response(bytes,{headers:{"Content-Type":type}}).formData();
    const payload=form.get("payload");
    if(typeof payload!=="string"||payload.length>16000||form.getAll("payload").length!==1)throw Error("AI_ATTACHMENT");
    body=JSON.parse(payload);
    attachments=await parseAttachments(form);
    const parsed=requestSchema.safeParse(body);
    if(!parsed.success||parsed.data.op!=="send"||parsed.data.shop!==uploadScope?.store.id)throw Error("AI_ATTACHMENT");
   }else body=JSON.parse(Buffer.from(bytes).toString("utf8"));
  }catch{return response({message:multipart?"Envie até 4 imagens JPG, PNG ou WEBP de até 5 MB cada.":"Solicitação inválida."},400);}

  if(body&&typeof body==="object"&&"op" in body&&typeof body.op==="string"&&body.op.startsWith("control_"))return await aiControl(request,body);
  const parsed=requestSchema.safeParse(body);
  if(!parsed.success)return response({message:"Solicitação inválida."},400);
  const input=parsed.data;const scope=uploadScope??await access(request,input.shop);
  if(!scope)return response({message:errors.AI_ACCESS},403);
  const {admin,store,actor}=scope;
  // Safe rollout: preview works before the optional migration and provider credentials.
  if(input.op==="state"){
   try{return response(await state(scope));}catch(e){if(!aiAvailable())return response({enabled:false,balance_cents:0,images_left:0,text_left:0,turns:[]});throw e;}
  }
  if(input.op==="history")return response(await historyPage(scope,input.before));
  if(input.op==="statement")return response(await statementPage(scope,input.offset));
  if(input.op!=="topup_status"&&!aiAvailable())return response({message:errors.AI_DISABLED},503);
  if(input.op==="topup_start"||input.op==="topup_status"){
   try{return response(input.op==="topup_start"?await topupStart(admin,store.id,actor,input.cents):await topupStatus(admin,store.id,input.id));}
   catch(e){const message=typeof e==="object"&&e&&"message" in e?String(e.message):"";return response({message:errors[message]??"Recarga indisponível ou em conciliação. Atualize o saldo."},409);}
  }
  if(input.op==="apply_image"){
   try{await publishGeneratedImage(admin,store.id,actor,input.id,input.target);return response(await state(scope));}catch(e){return response({message:e instanceof Error?errors[e.message]??"Não foi possível aplicar a imagem.": "Não foi possível aplicar a imagem."},409);}
  }
  if(input.op==="confirm"){
   const {error}=await admin.rpc("ai_apply_creation",{shop:store.id,actor,req:input.id});
   if(error)return response({message:errors[error.message]??"Não foi possível cadastrar. Confira os dados ou se o nome já existe."},409);
   return response(await state(scope));
  }
  const config=await admin.from("ai_config").select("metered_enabled").eq("singleton",true).single();if(config.error)throw Error("AI_DB");
  const metered=config.data.metered_enabled===true;
  if(!metered)return response({message:studioMessages.metering},409);
  const model=input.mode==="studio"?(process.env.KATALU_AI_IMAGE_MODEL||"gpt-image-2.5-sunburst"):(process.env.KATALU_AI_TEXT_MODEL||"gpt-6-luna");
  if(!(input.mode==="studio"?["gpt-image-2.5-sunburst","gpt-image-2.6-sunburst"].includes(model):model==="gpt-6-luna"))return response({message:"Modelo sem tarifa cadastrada. Procure o suporte."},503);
  const draft=store.draft??{};
  const brand={
   name:String(draft.name||store.slug).trim().slice(0,120),
   segment:(input.brief?.segment||String(draft.segment??"")).trim().slice(0,120),
   accent:(input.brief?.palette||String(draft.accent??"")).trim().slice(0,120),
   layoutId:String(draft.layoutId??"geral").slice(0,30),
  };
  let references:ReferenceProduct[]=[];
  if(input.mode==="studio"){
   if((input.purpose==="logo"||input.purpose==="banner")&&(!brand.segment||!brand.accent))
    return response({message:studioMessages.brief},422);
   if(input.purpose!=="logo"&&!(input.purpose==="product"&&attachments.length)){
    const [products,categories]=await Promise.all([
     admin.from("products").select("id,name,category_id,photos,visible").eq("store_id",store.id).eq("visible",true).order("name").limit(500),
     admin.from("categories").select("id,name").eq("store_id",store.id).order("name").limit(500)
    ]);
    if(products.error||categories.error)throw Error("AI_DB");
    try{references=selectCatalogReferences(products.data??[],categories.data??[],input.prompt,input.purpose,attachments.length>0);}
    catch{return response({message:studioMessages.reference},422);}
    if(!attachments.length&&!references.some(product=>product.photos.some(photo=>catalogPhotoKey(photo,store.id))))
     return response({message:studioMessages.reference},422);
   }
  }
  let assistantInput:AssistantInput|undefined;
  if(input.mode==="assistant"){
    const [categories,products,history,metrics,actions]=await Promise.all([
     admin.from("categories").select("name").eq("store_id",store.id).order("name").limit(50),
     admin.from("products").select("name,price_cents,visible").eq("store_id",store.id).order("name").limit(30),
     admin.from("ai_turns").select("prompt,reply").eq("store_id",store.id).eq("conversation_id",input.conversation).eq("state","complete").order("created_at",{ascending:false}).limit(4),
     merchantMetrics(scope.merchantDb,store.id,input.prompt),actionContext(scope.merchantDb,store.id,input.prompt)
    ]);
    if(categories.error||products.error||history.error)throw new Error("AI_DB");

    assistantInput={prompt:input.prompt,context:{brand,categories:categories.data,products:products.data,metrics,actions},history:(history.data??[]).reverse().map(x=>({prompt:x.prompt.slice(0,1000),reply:x.reply?.slice(0,1500)??null}))};
  }
  const budget=assistantInput?assistantBudget(assistantInput,attachments.length):{input_budget:null,output_budget:null};
  const finishRpc="ai_finish_metered";
  const {data:claim,error}=await admin.rpc("ai_reserve_metered_v2",{shop:store.id,actor,req:input.id,convo:input.conversation,channel:input.mode,goal:input.purpose,content:input.prompt,...budget});
  if(error)return response({message:errors[error.message]??"Não foi possível reservar créditos."},409);
  if(!claim?.reserved)return response(await state(scope));
  let result:{reply:string;proposal:unknown;key:string|null;model:string;usage:object};
  let attachmentTypes:AttachmentType[]=[];
  let providerModel:string|null=null,providerUsage:object={};
  const onUsage=(model:string,usage:object)=>{providerModel=model;providerUsage=usage;};
  try{
   attachmentTypes=await saveAttachments(store.id,input.id,attachments);

   if(input.mode==="studio"){
    const generated=await generateImage(store.id,input.id,input.purpose,input.prompt,brand,references,attachments,onUsage);
    result={...generated,proposal:null};
   }else{
    if(!assistantInput)throw Error("AI_DB");
    const answer=await askAssistant(assistantInput,attachments,onUsage);
    result={...answer,proposal:await verifyAction(scope.merchantDb,store.id,answer.proposal),key:null};
   }
  }catch(e){
   const {error:failure}=await admin.rpc(finishRpc,{shop:store.id,req:input.id,ok:false,answer:null,plan:null,object_key:null,model_name:providerModel,model_usage:{...providerUsage,katalu_attachment_types:attachmentTypes}});
   if(failure)return response({message:"Solicitação em conciliação. Não tente gerar novamente."},503);
   if(e instanceof Error&&e.message==="AI_TARGET")return response({message:"Não foi possível localizar ou validar o destino. Informe o nome ou código correto. Nenhum crédito foi consumido."},422);
   if(e instanceof Error&&e.message==="AI_REFERENCE_REQUIRED")return response({message:studioMessages.reference},422);
   return response({message:"Não foi possível concluir. A reserva foi liberada."},502);
  }
  // Não estornar se o provedor concluiu mas o resultado da gravação ficou incerto.
  const {error:finishError}=await admin.rpc(finishRpc,{shop:store.id,req:input.id,ok:true,answer:result.reply,plan:result.proposal,object_key:result.key,model_name:result.model,model_usage:{...result.usage,katalu_attachment_types:attachmentTypes}});
  if(finishError)return response({message:"Resultado em conciliação. Não envie outra solicitação."},503);
  const finalState=await state(scope);
  if(finalState.turns.find(t=>t.id===input.id)?.state==="failed")return response({message:"Consumo sem medição confirmada. Créditos liberados; solicitação em revisão."},502);
  return response(finalState);
 }catch{return response({message:"Katálu IA temporariamente indisponível."},503);}
}
export async function aiGet(request:Request){
 try{
  const url=new URL(request.url);const shop=uuid.safeParse(url.searchParams.get("shop")),id=uuid.safeParse(url.searchParams.get("image"));
  if(!shop.success||!id.success)return response({message:"Imagem indisponível."},404);
  const scope=await access(request,shop.data);if(!scope)return response({message:errors.AI_ACCESS},403);
  const attachment=url.searchParams.get("attachment");
  if(attachment!==null){
   if(!/^[0-3]$/.test(attachment))return response({message:"Imagem indisponível."},404);
   const {data,error}=await scope.admin.from("ai_turns").select("usage").eq("store_id",shop.data).eq("id",id.data).in("state",["complete","failed"]).maybeSingle();
   const index=Number(attachment),type=attachmentManifest(data?.usage)[index];
   if(error||!type)return response({message:"Imagem indisponível."},404);
   const storage=mediaStore();if(!storage)return response({message:"Armazenamento indisponível."},503);
   const photo=await storage(attachmentKey(shop.data,id.data,index,type));
   if(!photo.ok||photo.headers.get("content-type")!==type)return response({message:"Imagem indisponível."},404);
   return new Response(photo.body,{headers:{"Content-Type":type,"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }
  const {data,error}=await scope.admin.from("ai_turns").select("image_key").eq("store_id",shop.data).eq("id",id.data).eq("state","complete").maybeSingle();
  const expected="vitrina-ai/"+shop.data+"/"+id.data+".webp";
  if(error||data?.image_key!==expected)return response({message:"Imagem indisponível."},404);
  const storage=mediaStore();if(!storage)return response({message:"Armazenamento indisponível."},503);
  const image=await storage(expected);
  if(!image.ok||image.headers.get("content-type")!=="image/webp")return response({message:"Imagem indisponível."},404);
  return new Response(image.body,{headers:{"Content-Type":"image/webp","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return response({message:"Imagem indisponível."},503);}
}
