import {useState} from "react";
import {Globe2,Sparkles,FileSpreadsheet} from "lucide-react";
import type {UpgradeKind} from "./upgrade-policy";
// Google brand asset already shipped in the storefront. Bling uses its own official partner-site asset.
// If the remote provider is unavailable, use a neutral descriptive icon, not an invented brand mark.
export function UpgradeMark({kind}:{kind:UpgradeKind}){
 const [failed,setFailed]=useState(false);
 return <span className="upgrade-mark" data-kind={kind} aria-hidden="true">
 {kind==="domain"?<Globe2 size={30}/>:kind==="bulk_ai"?<Sparkles size={30}/>:kind==="google_feed"?<img src="/storefront-brands/google.svg" alt="" width={32} height={32}/>:failed?<FileSpreadsheet size={30}/>:<img src="https://parceiro.bling.com.br/site/assets/images/bling.svg" alt="" width={66} height={32} referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>}
 </span>;
}
