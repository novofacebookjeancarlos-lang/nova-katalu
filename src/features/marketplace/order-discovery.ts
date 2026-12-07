import {decimalId,integer,invalid,record,textField} from "./provider-protocol.server.ts";
export type OrderDiscovery=Readonly<{orderId:string;status:string;updatedAt?:number}>;
export type OrderPage=Readonly<{orders:readonly OrderDiscovery[];nextCursor:string|null}>;
/** Internal conservative window, not a provider maximum. */
export function discoveryWindow(from:number,to:number){
 integer(from,1,9999999999);integer(to,1,9999999999);
 if(from>=to||to-from>7*86400)throw invalid();
 return {from,to};
}
export function cursorValue(value:unknown){
 if(value==null||value==="")return null;
 return textField(value,2048);
}
export function checkPage(rows:OrderDiscovery[],next:unknown,previous:string|null):OrderPage{
 const nextCursor=cursorValue(next);
 if(rows.length>100||new Set(rows.map(row=>row.orderId)).size!==rows.length||nextCursor!==null&&nextCursor===previous)throw invalid();
 return {orders:rows,nextCursor};
}
export function tikTokOrderDiscovery(value:unknown):OrderDiscovery{
 const row=record(value);
 return {orderId:decimalId(row.id),status:textField(row.status,80),updatedAt:integer(row.update_time,1,9999999999)};
}
export function shopeeOrderDiscovery(value:unknown):OrderDiscovery{
 const row=record(value),orderId=textField(row.order_sn,100);
 if(!/^[A-Za-z0-9_-]+$/.test(orderId))throw invalid();
 return {orderId,status:textField(row.order_status,80)};
}
