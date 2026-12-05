import {z} from "zod";
const reason=z.string().trim().min(5).max(300);
const target=z.string().uuid(),shop=z.string().uuid();
const payment=z.string().regex(/^pay_[A-Za-z0-9_]{1,120}$/);
export const advancedOperation=z.discriminatedUnion("op",[
 z.object({op:z.literal("owner_status")}).strict(),
 z.object({op:z.literal("financial_overview")}).strict(),
 z.object({op:z.literal("canonical_invoices"),store:shop.nullable(),limit:z.number().int().min(1).max(100).default(30),offset:z.number().int().min(0).max(100000).default(0)}).strict(),
 z.object({op:z.literal("platform_status")}).strict(),
 z.object({op:z.literal("storage_inventory"),cursor:z.string().min(1).max(4096).optional()}).strict(),
 z.object({op:z.literal("grant_admin"),target,reason}).strict(),
 z.object({op:z.literal("revoke_admin"),target,reason}).strict(),
 z.object({op:z.literal("delete_with_store"),target,shop,email:z.string().email().max(254),reason}).strict(),
 z.object({op:z.literal("schedule_upgrade"),shop,selection:z.string().max(80),expectedTotalCents:z.number().int().positive(),priceVersion:z.string().max(80),confirmed:z.literal(true),reason}).strict(),
 z.object({op:z.literal("refund"),payment,expectedAmountCents:z.number().int().positive(),confirmation:z.string().max(150),reason}).strict(),
 z.object({op:z.literal("refund_status"),payment}).strict(),
]);
export type AdvancedOperation=z.infer<typeof advancedOperation>;
export type DeletePreview={allowed:boolean;store_id:string|null;slug:string|null;blockers:{relation:string;count:number}[]};
export type Courtesy={eligible:boolean;products:number|null;photos:number|null;monthly_cents:number|null;mode:"catalog"|"storefront"|null;valid_until:string|null;active:boolean;reason:string|null;paid_until:string|null;access_state?:string;next_due_on?:string|null;usage?:{products:number;photos:number};trial?:{ends_at:string;first_due_on:string;billing_ready:boolean;revoked:boolean}|null;selection?:{products:number;photos:number;monthly_cents:number;mode:"catalog"|"storefront";effective_on:string;status:string}|null};
