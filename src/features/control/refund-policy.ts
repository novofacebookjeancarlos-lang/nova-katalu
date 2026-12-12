import {centsFromAsaas} from "../platform-subscription/asaas-snapshot.ts";
/** Do not submit a partial/split/ambiguous refund. The backend repeats every check. */
export function fullPixRefundEligible(payment:{status:string;billingType?:string;value:number;split?:unknown},amount:number,history:unknown){
 if(payment.billingType!=="PIX"||payment.status!=="RECEIVED"||!Number.isSafeInteger(amount)||amount<=0||!exactAmount(payment.value,amount))return false;
 if(payment.split!=null&&(!Array.isArray(payment.split)||payment.split.length>0))return false;
 if(!history||typeof history!=="object")return false;
 const page=history as {data?:unknown;hasMore?:unknown;totalCount?:unknown};
 return Array.isArray(page.data)&&page.data.length===0&&page.hasMore===false&&(page.totalCount===undefined||page.totalCount===0);
}

function exactAmount(value:number,amount:number){try{return centsFromAsaas(value)===amount;}catch{return false;}}
