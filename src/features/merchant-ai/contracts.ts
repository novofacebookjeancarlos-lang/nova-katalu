import { z } from "zod";
export const uuid=z.string().uuid();
export const modeSchema=z.enum(["assistant","studio"]);
export const purposeSchema=z.enum(["chat","banner","category","product"]);
export type Mode=z.infer<typeof modeSchema>;
export type Purpose=z.infer<typeof purposeSchema>;
const money=z.number().int().min(0).max(100000000);
const name=z.string().trim().min(1).max(120);
const variant=z.object({label:name,stock:z.number().int().min(0).max(1000000),price_cents:money.nullable(),color:z.string().max(40).nullable(),size:z.string().max(40).nullable()}).strict();
export const appearanceSchema=z.object({name:name.nullable(),headline:z.string().max(180).nullable(),accent:z.string().regex(/^#[0-9a-f]{6}$/i).nullable(),font:z.enum(["moderno","editorial","classico"]).nullable(),radius:z.enum(["sm","md","lg"]).nullable(),buttonStyle:z.enum(["solid","outline"]).nullable(),layoutId:z.enum(["geral","colecoes","fitness","sneakers","rituais"]).nullable()}).strict();
export type AppearancePatch=Partial<{[K in keyof z.infer<typeof appearanceSchema>]:NonNullable<z.infer<typeof appearanceSchema>[K]>}>;
export const modelReply=z.object({
 reply:z.string().min(1).max(10000),
 action:z.enum(["none","create_category","create_product","update_product","adjust_stock","confirm_order","cancel_order","update_category","update_variant","update_appearance"]),
 appearance:appearanceSchema.nullable().optional(),inherit_price:z.boolean().nullable().optional(),
 target_id:uuid.nullable().optional(),stock_delta:z.number().int().min(-1000000).max(1000000).nullable().optional(),visible:z.boolean().nullable().optional(),reason:z.string().trim().min(1).max(160).nullable().optional(),
 name:name.nullable(),description:z.string().max(3000).nullable(),price_cents:money.nullable(),
 category:z.string().max(100).nullable(),variants:z.array(variant).max(30)
}).strict();
export type Proposal=(
 | {action:"update_appearance";patch:AppearancePatch}
 | {action:"update_category";target_id:string;name:string}
 | {action:"update_variant";target_id:string;name:string|null;price_cents:number|null;inherit_price:boolean}
 | {action:"update_product";target_id:string;name:string|null;description:string|null;price_cents:number|null;visible:boolean|null}
 | {action:"adjust_stock";target_id:string;stock_delta:number;reason:string}
 | {action:"confirm_order"|"cancel_order";target_id:string}
 | {action:"create_category";name:string}
 | {action:"create_product";name:string;description:string;category:string|null;price_cents:number;variants:{label:string;stock:number;price_cents:number|null;attributes:Record<string,string>}[]}) & {target_label?:string;expected?:Record<string,unknown>};
export function parseProposal(raw:unknown):{reply:string;proposal:Proposal|null} {
 const r=modelReply.parse(raw);
 if(r.action==="none")return {reply:r.reply,proposal:null};
 if(r.action==="update_appearance"){
  const patch=Object.fromEntries(Object.entries(r.appearance??{}).filter(([,value])=>value!==null)) as AppearancePatch;
  if(!Object.keys(patch).length)throw Error("Invalid appearance");
  return {reply:r.reply,proposal:{action:r.action,patch}};
 }
 if(r.action==="update_category"){
  if(!r.target_id||!r.name||r.name.length>100)throw Error("Invalid category");
  return {reply:r.reply,proposal:{action:r.action,target_id:r.target_id,name:r.name}};
 }
 if(r.action==="update_variant"){
  if(!r.target_id||(!r.name&&r.price_cents===null&&!r.inherit_price)||(r.inherit_price&&r.price_cents!==null))throw Error("Invalid variant");
  return {reply:r.reply,proposal:{action:r.action,target_id:r.target_id,name:r.name,price_cents:r.price_cents,inherit_price:r.inherit_price===true}};
 }
 if(r.action==="update_product"){
  if(!r.target_id||[r.name,r.description,r.price_cents,r.visible??null].every(v=>v===null))throw Error("Invalid update");
  return {reply:r.reply,proposal:{action:r.action,target_id:r.target_id,name:r.name,description:r.description,price_cents:r.price_cents,visible:r.visible??null}};
 }
 if(r.action==="adjust_stock"){
  if(!r.target_id||!r.stock_delta||!r.reason)throw Error("Invalid stock adjustment");
  return {reply:r.reply,proposal:{action:r.action,target_id:r.target_id,stock_delta:r.stock_delta,reason:r.reason}};
 }
 if(r.action==="confirm_order"||r.action==="cancel_order"){
  if(!r.target_id)throw Error("Invalid order");
  return {reply:r.reply,proposal:{action:r.action,target_id:r.target_id}};
 }
 if(!r.name)throw new Error("Invalid proposal");
 if(r.action==="create_category"){
   if(r.name.length>100)throw new Error("Invalid category");
   return {reply:r.reply,proposal:{action:r.action,name:r.name}};
 }
 if(r.price_cents===null||r.variants.length===0)throw new Error("Incomplete product");
 if(new Set(r.variants.map(v=>v.label.toLocaleLowerCase("pt-BR"))).size!==r.variants.length)throw new Error("Duplicate variants");
 return {reply:r.reply,proposal:{action:r.action,name:r.name,description:r.description??"",category:r.category,price_cents:r.price_cents,
 variants:r.variants.map(({color,size,...v})=>{const attributes:Record<string,string>={};if(color)attributes.Cor=color;if(size)attributes.Tamanho=size;return {...v,attributes};})}};
}
export const requestSchema=z.discriminatedUnion("op",[
 z.object({op:z.literal("state"),shop:uuid}).strict(),
 z.object({op:z.literal("statement"),shop:uuid,offset:z.number().int().min(0).max(100000)}).strict(),
 z.object({op:z.literal("history"),shop:uuid,before:z.object({created_at:z.string().datetime({offset:true}),id:uuid}).strict()}).strict(),
 z.object({op:z.literal("send"),shop:uuid,id:uuid,conversation:uuid,mode:modeSchema,purpose:purposeSchema,prompt:z.string().trim().min(1).max(3000)}).strict(),
 z.object({op:z.literal("confirm"),shop:uuid,id:uuid}).strict(),
 z.object({op:z.literal("topup_start"),shop:uuid,cents:z.number().int().min(990).max(100000)}).strict(),
 z.object({op:z.literal("topup_status"),shop:uuid,id:uuid}).strict(),
 z.object({op:z.literal("apply_image"),shop:uuid,id:uuid,target:uuid}).strict()
]);
export type Turn={credits_used?:number;free_credits_used?:number;paid_credits_used?:number;reserved_credits?:number;attachment_count?:number;id:string;conversation_id:string;mode:Mode;purpose:Purpose;prompt:string;state:"reserved"|"complete"|"failed";reply:string|null;proposal:Proposal|null;has_image:boolean;charge_cents:number;created_at:string;applied_at:string|null};
export type StatementEntry={id:string;kind:"consumption"|"topup";label:string;created_at:string;state:string;paid_credits:number;free_credits:number;reserved_credits:number};
export type StatementPage={entries:StatementEntry[];has_more:boolean};
export type HistoryPage={turns:Turn[];history_has_more:boolean};
export type WorkspaceState={image_min_credits?:number;image_max_credits?:number;history_has_more?:boolean;metered_enabled?:boolean;balance_credits?:number;free_credits?:number;paid_enabled?:boolean;enabled:boolean;balance_cents:number;images_left:number;text_left:number;turns:Turn[];topups_enabled?:boolean;minimum_topup_cents?:number;wallet_blocked?:boolean;text_cents?:number;image_cents?:number;targets?:{products:{id:string;name:string}[];categories:{id:string;name:string}[]};pending_topup?:{id:string;amount_cents:number;state:string}|null};
export const centsBRL=(cents:number)=>new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(cents/100);

export const formatCredits=(credits:number)=>new Intl.NumberFormat("pt-BR",{maximumFractionDigits:0}).format(credits)+" créditos";
export const maxTurnCredits=(mode:Mode)=>mode==="studio"?6000:300;
