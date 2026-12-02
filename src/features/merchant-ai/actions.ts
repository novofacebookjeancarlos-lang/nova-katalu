import {z} from "zod";
const uuid=z.string().uuid();
export const extraActions=["edit_product","rename_category","adjust_stock","confirm_order","cancel_order"] as const;
export const extraActionSchema=z.enum(extraActions);
export type ExtraAction=typeof extraActions[number];
const price=z.number().int().min(0).max(100000000);
export const actionInput=z.discriminatedUnion("action",[
 z.object({action:z.literal("edit_product"),target_id:uuid,patch:z.object({name:z.string().trim().min(1).max(120).optional(),description:z.string().max(3000).optional(),price_cents:price.optional(),visible:z.boolean().optional()}).strict().refine(v=>Object.keys(v).length>0)}).strict(),
 z.object({action:z.literal("rename_category"),target_id:uuid,name:z.string().trim().min(1).max(100)}).strict(),
 z.object({action:z.literal("adjust_stock"),target_id:uuid,delta:z.number().int().min(-1000000).max(1000000).refine(v=>v!==0),reason:z.string().trim().min(1).max(160)}).strict(),
 z.object({action:z.literal("confirm_order"),target_id:uuid}).strict(),
 z.object({action:z.literal("cancel_order"),target_id:uuid}).strict()
]);
export type ActionInput=z.infer<typeof actionInput>;
export type PreparedAction=ActionInput&{target_name:string;expected:Record<string,string|number|boolean|null>;details:{label:string;before:string;after:string}[]};
export function parseExtraAction(raw:{action:string;target_id?:string|null;name?:string|null;description?:string|null;price_cents?:number|null;visible?:boolean|null;stock_delta?:number|null;reason?:string|null}):ActionInput{
 const action=raw.action,target_id=raw.target_id;
 if(action==="edit_product"){
  const patch={...(raw.name!=null?{name:raw.name}:{}),...(raw.description!=null?{description:raw.description}:{}),...(raw.price_cents!=null?{price_cents:raw.price_cents}:{}),...(raw.visible!=null?{visible:raw.visible}:{})};
  return actionInput.parse({action,target_id,patch});
 }
 if(action==="rename_category")return actionInput.parse({action,target_id,name:raw.name});
 if(action==="adjust_stock")return actionInput.parse({action,target_id,delta:raw.stock_delta,reason:raw.reason});
 return actionInput.parse({action,target_id});
}
