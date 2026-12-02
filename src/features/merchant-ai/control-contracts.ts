import {z} from "zod";
import {uuid} from "./contracts.ts";
const integer=(min:number,max:number)=>z.number().int().min(min).max(max);
export const defaultRates={text_input:100,text_cached:10,text_cache_30m:125,text_cache_12h:250,text_output:500,image_text:5000,image_input:8000,image_output:30000} as const;
const rate=integer(1,1000000);
export const rateSchema=z.object({text_input:rate,text_cached:rate,text_cache_30m:rate,text_cache_12h:rate,text_output:rate,image_text:rate,image_input:rate,image_output:rate}).strict();
export const settingsSchema=z.object({
 enabled:z.boolean(),paid_enabled:z.boolean(),topups_enabled:z.boolean(),pilot_only:z.boolean(),
 fx_milli:integer(1000,30000).optional(),markup_milli:integer(1000,20000).optional(),rates:rateSchema.optional(),metered_enabled:z.boolean().optional(),weekly_credits:integer(0,100000).optional(),weekly_images:integer(0,20),weekly_text:integer(0,200),daily_global_limit:integer(1,10000),daily_image_limit:integer(0,1000),
 minimum_topup_cents:integer(990,100000),text_cents:integer(0,10000),image_cents:integer(0,10000)
}).strict().refine(v=>(!v.paid_enabled||v.metered_enabled||v.text_cents>0&&v.image_cents>0)&&(!v.topups_enabled||v.paid_enabled),{message:"Defina preços positivos antes de habilitar recargas."});
export type AISettings=z.infer<typeof settingsSchema>;
export const adminSchema=z.discriminatedUnion("op",[
 z.object({op:z.literal("control_state"),start_on:z.string().date().nullable().optional(),end_on:z.string().date().nullable().optional(),shop:uuid.nullable().optional()}).strict(),
 z.object({op:z.literal("control_save"),settings:settingsSchema}).strict(),
 z.object({op:z.literal("control_pilot"),shop:uuid,action:z.enum(["add","remove"])}).strict(),
 z.object({op:z.literal("control_probe")}).strict()
]);
export type AIMeterSummary={cost_brl_nano?:number;available_credits?:number;reserved_paid_credits?:number;cost_nano_usd:number;paid_credits:number;free_credits:number;unknown_costs:number;review_count:number;input_tokens:number;output_tokens:number;topups_cents:number};
export type AIControlState={summary?:AIMeterSummary;ranking?:{store_id:string;store_name:string;slug:string;completed:number;cost_nano_usd:number;cost_brl_nano?:number;paid_credits:number;free_credits:number}[];settings:AISettings;configured:boolean;worker_enabled:boolean;text_model:string;image_model:string;pilots:{store_id:string}[];turns:{id:string;store_id:string;store_name?:string;slug?:string;purpose?:string;operation?:string;applied?:boolean;paid_credits?:number;free_credits?:number;reserved_credits?:number;cost_nano_usd?:number|null;cost_brl_nano?:number|null;metering_review?:boolean;mode:string;state:string;charge_cents:number;model:string|null;created_at:string}[];topups:{id:string;store_id:string;amount_cents:number;state:string;created_at:string}[]};
