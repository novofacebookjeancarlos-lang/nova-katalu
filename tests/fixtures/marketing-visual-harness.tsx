import {createRoot} from "react-dom/client";
import type {SupabaseClient} from "@supabase/supabase-js";
import {Marketing} from "../../src/features/marketing";
import "../../src/styles.css";
import "../../src/components/merchant/workspace.css";
type Row=Record<string,unknown>;
const tables:Record<string,Row[]>={merchant_campaigns:[{id:"campaign-1",store_id:"test",name:"Natal especial",message:"Confira as ofertas",active:true,starts_at:"2026-12-01T12:00:00Z",ends_at:null}],merchant_coupons:Array.from({length:12},(_,i)=>({id:"coupon-"+i,store_id:"test",code:"OFERTA"+i,kind:"percent",value:10,minimum_cents:1000,max_uses:20,first_purchase_only:i===0,active:i%2===0,starts_at:"2026-12-01T12:00:00Z",ends_at:null,campaign_id:"campaign-1"}))};
let serial=0;
function from(table:string){
 let operation="select",payload:Row={},filters:Record<string,unknown>={};
 const chain={select(){return chain},eq(key:string,value:unknown){filters[key]=value;return chain},order(){return chain},limit(){return chain},insert(value:Row){operation="insert";payload=value;return chain},update(value:Row){operation="update";payload=value;return chain},then(resolve:(value:{data:Row[];error:null})=>unknown){
 const rows=tables[table];
 if(operation==="insert")rows.unshift({id:"created-"+(++serial),...payload});
 if(operation==="update")for(const row of rows)if(Object.entries(filters).every(([k,v])=>row[k]===v))Object.assign(row,payload);
 return Promise.resolve(resolve({data:rows.filter(row=>Object.entries(filters).every(([k,v])=>row[k]===v)),error:null}));
 }};
 return chain;
}
const db={from} as unknown as SupabaseClient;
export function mount(){createRoot(document.getElementById("root")!).render(<main data-admin-appearance="tailadmin" style={{padding:16,maxWidth:"100%",marginLeft:window.innerWidth>=1024?240:0}}><Marketing db={db} shop="test" storefrontHref="/loja/test"/></main>);}
