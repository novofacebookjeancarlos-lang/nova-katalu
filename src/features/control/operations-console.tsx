import {useState} from "react";
import type {SupabaseClient} from "@supabase/supabase-js";
import type {Store} from "./repository";
import {AnimatedBackground} from "../../ui/vitrina/motion/animated-background";
import {SupportConsole} from "./support-console";
import {PlatformMonitor} from "./platform-monitor";
import {ReconciliationQueue} from "./reconciliation-queue";
import {StorageInventoryView} from "./storage-inventory";
const sections={support:"Suporte",monitor:"Monitoramento",reconciliation:"Conciliação",storage:"Armazenamento",backup:"Backup e exportação"};
export function OperationsConsole({db,stores}:{db:SupabaseClient;stores:Store[]}){
 const [section,setSection]=useState<keyof typeof sections>("support");
 return <div className="control-report"><nav className="ctrl-report-segments vitrina-segments" aria-label="Áreas operacionais"><AnimatedBackground activeId={section}>{Object.entries(sections).map(([key,label])=><button type="button" key={key} data-id={key} aria-pressed={section===key} onClick={()=>setSection(key as keyof typeof sections)}>{label}</button>)}</AnimatedBackground></nav>{section==="support"?<SupportConsole db={db} stores={stores}/>:section==="monitor"?<PlatformMonitor db={db}/>:section==="reconciliation"?<ReconciliationQueue db={db}/>:section==="storage"?<StorageInventoryView db={db}/>:<PlatformMonitor db={db} key="backup" backup/>}</div>;
}
