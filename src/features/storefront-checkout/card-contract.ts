import {z} from "zod";
import {pixPaymentPayload,type PixPurchase} from "./pix-contract.ts";
export const cardDataSchema=z.object({
 token:z.string().regex(/^[A-Za-z0-9_-]{10,300}$/),
 paymentMethodId:z.string().regex(/^[a-z0-9_-]{1,40}$/).refine(v=>!["pix","account_money","bolbradesco","pec","debcard"].includes(v)),
 installments:z.number().int().min(1).max(24),
 issuerId:z.string().regex(/^\d{1,20}$/).optional(),
 document:z.discriminatedUnion("type",[
  z.object({type:z.literal("CPF"),number:z.string().regex(/^\d{11}$/)}).strict(),
  z.object({type:z.literal("CNPJ"),number:z.string().regex(/^\d{14}$/)}).strict(),
 ]),
}).strict();
export type CardData=z.infer<typeof cardDataSchema>;
export function cardPaymentPayload(order:PixPurchase & {maxInstallments?:number},raw:CardData,base:string){
 const card=cardDataSchema.parse(raw);
 if(card.installments>(order.maxInstallments??1))throw Error("Parcelamento não permitido.");
 const {payment_method_id:_,...validated}=pixPaymentPayload(order,card.document,base);
 return {...validated,token:card.token,payment_method_id:card.paymentMethodId,
  installments:card.installments,...(card.issuerId?{issuer_id:card.issuerId}:{}),
  three_d_secure_mode:"optional" as const};
}
export function cardChallenge(payment:{id:number|string;status:string;status_detail?:string;three_ds_info?:{external_resource_url?:string;creq?:string}}){
 if(payment.status!=="pending"||payment.status_detail!=="pending_challenge")return undefined;
 const data=payment.three_ds_info;
 if(!data?.external_resource_url||!data.creq||data.creq.length>12000||!/^[-_A-Za-z0-9]+=*$/.test(data.creq))throw Error("Desafio inválido.");
 const url=new URL(data.external_resource_url);
 if(url.protocol!=="https:"||url.username||url.password||url.port||url.href.length>3000)throw Error("Desafio inválido.");
 const paymentId=String(payment.id);
 if(!/^\d{1,24}$/.test(paymentId))throw Error("Pagamento inválido.");
 return {paymentId,externalResourceURL:url.href,creq:data.creq};
}
