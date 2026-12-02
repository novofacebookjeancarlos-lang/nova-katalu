import {z} from "zod";
import {uuid} from "./contracts.ts";
const integer=(min:number,max:number)=>z.number().int().min(min).max(max);
export const settingsSchema=z.object({
 enabled:z.boolean(),paid_enabled:z.boolean(),topups_enabled:z.boolean(),pilot_only:z.boolean(),
 weekly_images:integer(0,20),weekly_text:integer(0,200),daily_global_limit:integer(1,10000),daily_image_limit:integer(0,1000),
 minimum_topup_cents:integer(990,100000),text_cents:integer(0,10000),image_cents:integer(0,10000)
}).strict().refine(v=>(!v.paid_enabled||v.text_cents>0&&v.image_cents>0)&&(!v.topups_enabled||v.paid_enabled),{message:"Defina preços positivos antes de habilitar recargas."});
export type AISettings=z.infer<typeof settingsSchema>;
export const adminSchema=z.discriminatedUnion("op",[
 z.object({op:z.literal("control_state")}).strict(),
 z.object({op:z.literal("control_save"),settings:settingsSchema}).strict(),
 z.object({op:z.literal("control_pilot"),shop:uuid,action:z.enum(["add","remove"])}).strict(),
 z.object({op:z.literal("control_probe")}).strict()
]);
export type AIControlState={settings:AISettings;configured:boolean;worker_enabled:boolean;text_model:string;image_model:string;pilots:{store_id:string}[];turns:{id:string;store_id:string;mode:string;state:string;charge_cents:number;model:string|null;created_at:string}[];topups:{id:string;store_id:string;amount_cents:number;state:string;created_at:string}[]};
