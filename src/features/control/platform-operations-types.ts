export type OpsOverview={generated_at:string;database_bytes:number;accounts:number;stores:number;products:number;orders:number;billing_environment:string;billing_events_24h:number;billing_last_event:string|null;storefront_events_24h:number;storefront_last_event:string|null;payment_overdue:number;email_pending:number;email_retries:number;ai_review:number;domains_pending:number;commerce_connections:number;commerce_expired:number};
export type Checks={checkedAt:string;checks:{name:string;enabled:boolean;configured:boolean|null;verified:boolean|null;detail:string}[]};
export type StorageInventory={checkedAt:string;complete:boolean;pages:number;objects:number;bytes:number;rows:{id:string;slug:string|null;objects:number;bytes:number;productUrls:number|null}[]};
export type SupportDetails={id:string;slug:string;name:string;mode:string;onboarding_step:number;published:boolean;suspended:boolean;account_blocked:boolean;access_allowed:boolean;owner_confirmed:boolean;products:number;orders:number;plan:{status:string;paid_until:string|null;monthly_cents:number;environment:string;has_provider:boolean}|null;payments:{amount_cents:number;status:string;due_on:string;observed_at:string}[];connections:{provider:string;environment:string;connected_at:string;expires_at:string}[];domain:{hostname:string;dns_ready:boolean;ssl_status:string;hostname_status:string;last_checked:string|null}|null;feed:{enabled:boolean;status:string;last_synced_at:string|null;revision:number;published_revision:number|null}|null;notes:{id:string;reason:string;occurred_at:string;actor_email:string}[]};
export function bytesLabel(bytes:number){
 if(!Number.isFinite(bytes)||bytes<0)return "—";
 if(bytes<1024)return bytes+" B";
 const units=["KB","MB","GB","TB"];let value=bytes/1024,index=0;
 while(value>=1024&&index<units.length-1){value/=1024;index++;}
 return value.toLocaleString("pt-BR",{maximumFractionDigits:2})+" "+units[index];
}
export const timeLabel=(value:string|null)=>value?new Date(value).toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"}):"Não registrado";
