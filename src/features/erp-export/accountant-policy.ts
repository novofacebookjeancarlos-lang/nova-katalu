import {createHmac,timingSafeEqual} from "node:crypto";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export function accountantSignature(id:string,secret:string){
 if(!uuid.test(id)||secret.length<32)throw Error("ERP_LINK");
 return createHmac("sha256",secret).update("katalu-accountant-v1:"+id).digest("base64url");
}
export function validAccountantLink(id:string,signature:string,secret:string){
 if(!uuid.test(id)||! /^[A-Za-z0-9_-]{43}$/.test(signature)||secret.length<32)return false;
 return timingSafeEqual(Buffer.from(signature),Buffer.from(accountantSignature(id,secret)));
}
export function monthlySummary(rows:{kind:string;amount:number}[]){
 let sales=0,refunds=0,expenses=0;
 for(const row of rows){if(!Number.isSafeInteger(row.amount))throw Error("ERP_VALUE");
  if(row.kind==="venda_online"||row.kind==="venda_whatsapp")sales+=row.amount;
  else if(row.kind==="estorno_online")refunds-=row.amount;
  else if(row.kind==="despesa_paga")expenses-=row.amount;
 }
 return {sales,refunds,expenses,net:sales-refunds-expenses};
}
