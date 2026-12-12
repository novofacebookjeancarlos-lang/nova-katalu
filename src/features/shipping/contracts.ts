import { z } from "zod";
const line=(min:number,max:number)=>z.string().trim().min(min).max(max);
export const senderSchema=z.object({
 name:line(2,120),email:z.email().max(254),phone:z.string().regex(/^[0-9]{10,13}$/),company_document:z.string().regex(/^[0-9]{14,14}$/),
 state_register:line(2,24),address:line(3,160),number:line(1,20),district:line(2,100),
 city:line(2,100),postal_code:z.string().regex(/^[0-9]{8,8}$/),state_abbr:z.string().regex(/^[A-Z]{2}$/),
 complement:z.string().trim().max(120).optional(),
}).strict();
export const shipmentRequest=z.discriminatedUnion("action",[
 z.object({action:z.literal("status"),shop:z.string().uuid(),orderId:z.string().uuid()}).strict(),
 z.object({action:z.literal("create"),shop:z.string().uuid(),orderId:z.string().uuid(),sender:senderSchema,recipientDocument:z.string().regex(/^[0-9]{11,14}$/).refine(x=>x.length===11||x.length===14),invoiceKey:z.string().regex(/^[0-9]{44,44}$/)}).strict(),
 z.object({action:z.literal("buy"),shop:z.string().uuid(),orderId:z.string().uuid(),expectedPriceCents:z.number().int().min(1).max(100000000)}).strict(),
 z.object({action:z.literal("generate"),shop:z.string().uuid(),orderId:z.string().uuid()}).strict(),
 z.object({action:z.literal("print"),shop:z.string().uuid(),orderId:z.string().uuid()}).strict(),
 z.object({action:z.literal("sync"),shop:z.string().uuid(),orderId:z.string().uuid()}).strict(),
 z.object({action:z.literal("cancel"),shop:z.string().uuid(),orderId:z.string().uuid(),reason:line(5,240)}).strict(),
]);
export type ShipmentInput=z.infer<typeof shipmentRequest>;
export type ShipmentStatus="creating"|"cart"|"paid"|"generated"|"posted"|"delivered"|"cancelled"|"review";
export function providerShipmentState(data:{status?:unknown;paid_at?:unknown;generated_at?:unknown}):ShipmentStatus{
 const status=String(data.status??"").toLowerCase();
 if(["cancelled","canceled"].includes(status))return "cancelled";
 if(status==="delivered")return "delivered";
 if(status==="posted")return "posted";
 if(["undelivered","suspended","expired"].includes(status))return "review";
 if(data.generated_at||status==="generated")return "generated";
 if(data.paid_at||["released","paid"].includes(status))return "paid";
 if(status==="pending")return "cart";
 return "review";
}
export function confirmedAction(action:string|null,status:ShipmentStatus){
 return action===null || (action==="buy"&&["paid","generated","posted","delivered"].includes(status))
  ||(action==="generate"&&["generated","posted","delivered"].includes(status))
  ||(action==="cancel"&&status==="cancelled");
}
export function privatePrintUrl(value:unknown){
 if(typeof value!=="string")throw new Error("Link de etiqueta indisponível.");
 const url=new URL(value);
 if(url.protocol!=="https:"||url.username||url.password||url.port||!["melhorenvio.com.br","www.melhorenvio.com.br","sandbox.melhorenvio.com.br"].includes(url.hostname))throw new Error("Link de etiqueta inválido.");
 return url.href;
}
