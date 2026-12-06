import {access,type Access} from "./access.server.ts";
import {historyPage,statementPage,state} from "./workspace-read.server.ts";
import {reserveMeteredTurn,finishMeteredTurn} from "./metering.server.ts";
import {actionContext,verifyAction} from "./actions.server";
import {merchantMetrics} from "./metrics.server";
import {publishGeneratedImage} from "./apply-image.server";
import {aiControl} from "./control.server";
import {topupStart,topupStatus} from "./topups.server";
import {mediaStore} from "../../lib/r2.server";
import {requestSchema,uuid} from "./contracts";
import {aiAvailable,askAssistant,generateImage,assistantBudget,type AssistantInput} from "./provider.server";
import {selectCatalogReferences,catalogPhotoKey,type ReferenceProduct} from "./catalog-image";
import {studioMessages} from "./studio-rules";
import {attachmentManifest,attachmentKey,parseAttachments,saveAttachments,MAX_MULTIPART_BYTES,type Attachment,type AttachmentType} from "./attachments.server";
const response=(body:object,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
const errors:Record<string,string>={AI_ACCESS:"Acesso não autorizado.",AI_DISABLED:"A Katálu IA ainda não foi ativada.",AI_BUSY:"Existe uma solicitação em processamento ou conciliação.",AI_CREDITS:"Saldo insuficiente. Faça uma recarga para continuar.",AI_LIMIT:"Limite temporário de utilização atingido.",AI_CONFLICT:"Identificador de solicitação inválido.",AI_WALLET_REVIEW:"Saldo bloqueado para conciliação de uma recarga.",AI_CUSTOMER:"Pagador ainda não vinculado à assinatura.",AI_AMOUNT:"Valor da recarga inválido.",AI_RECONCILE:"Recarga em conciliação. Atualize antes de tentar outra.",AI_BANNER_LIMIT:"Limite de banners atingido. Remova um banner antes de aplicar.",AI_PRODUCT_IMAGE_LIMIT:"Produto indisponível ou limite de fotos atingido.",AI_NOT_FOUND:"Imagem ou destino indisponível.",AI_STORAGE:"Não foi possível armazenar a imagem.",AI_CATEGORY:"A categoria não existe mais. Prepare o cadastro novamente.",AI_STALE:"Os dados mudaram desde a proposta. Solicite uma nova ação antes de confirmar.",AI_TARGET:"O destino da operação não foi encontrado."};
async function readAiPost(request:Request) {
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

  return {body,uploadScope,attachments};
}

type SendInput=Extract<ReturnType<typeof requestSchema.parse>,{op:"send"}>;
/** Reserve, execute and finish one metered turn; never rerun after an uncertain commit. */
async function executeMeteredSend(scope:Access,input:SendInput,attachments:Attachment[]) {
  const {admin,store,actor}=scope;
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
   layoutId:String(draft.layoutId??"classico").slice(0,30),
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
  const {data:claim,error}=await reserveMeteredTurn(admin,store.id,actor,input,budget);
  if(error)return response({message:errors[error.message]??"Não foi possível reservar créditos."},409);
  if(!claim?.reserved)return response(await state(scope));
  let result:{reply:string;proposal:unknown;key:string|null;model:string;usage:object};
  let attachmentTypes:AttachmentType[]=[];
  let providerModel:string|null=null,providerUsage:object={},providerAttempted=false;
  const onUsage=(model:string,usage:object)=>{providerModel=model;providerUsage=usage;};
  try{
   attachmentTypes=await saveAttachments(store.id,input.id,attachments);

   if(input.mode==="studio"){
    providerAttempted=true;
    const generated=await generateImage(store.id,input.id,input.purpose,input.prompt,brand,references,attachments,onUsage);
    result={...generated,proposal:null};
   }else{
    if(!assistantInput)throw Error("AI_DB");
    providerAttempted=true;
    const answer=await askAssistant(assistantInput,attachments,onUsage);
    result={...answer,proposal:await verifyAction(scope.merchantDb,store.id,answer.proposal),key:null};
   }
  }catch(e){
   const {error:failure}=await finishMeteredTurn(admin,store.id,input.id,{ok:false,answer:null,plan:null,object_key:null,model_name:providerModel,model_usage:{...providerUsage,provider_attempted:providerAttempted,katalu_attachment_types:attachmentTypes}});
   if(failure||providerAttempted)return response({message:"Solicitação em conciliação. Não tente gerar novamente; consulte o extrato."},503);
   if(e instanceof Error&&e.message==="AI_TARGET")return response({message:"Não foi possível localizar ou validar o destino. Informe o nome ou código correto. Nenhum crédito foi consumido."},422);
   if(e instanceof Error&&e.message==="AI_REFERENCE_REQUIRED")return response({message:studioMessages.reference},422);
   return response({message:"Não foi possível concluir. A reserva foi liberada."},502);
  }
  // Não estornar se o provedor concluiu mas o resultado da gravação ficou incerto.
  const {error:finishError}=await finishMeteredTurn(admin,store.id,input.id,{ok:true,answer:result.reply,plan:result.proposal,object_key:result.key,model_name:result.model,model_usage:{...result.usage,katalu_attachment_types:attachmentTypes}});
  if(finishError)return response({message:"Resultado em conciliação. Não envie outra solicitação."},503);
  const finalState=await state(scope);
  if(finalState.turns.find(t=>t.id===input.id)?.state!=="complete")return response({message:"Consumo em conciliação. Consulte o extrato antes de repetir."},503);
  return response(finalState);
}

export async function aiPost(request:Request){
 try{
  const decoded=await readAiPost(request);
  if(decoded instanceof Response)return decoded;
  const {body,uploadScope,attachments}=decoded;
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
  return await executeMeteredSend(scope,input,attachments);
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
