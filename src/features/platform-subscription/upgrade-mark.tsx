import {Globe2,Sparkles} from "lucide-react";
import type {UpgradeKind} from "./upgrade-policy";
// Brand marks bundled locally; no third-party request from the merchant panel.
export function UpgradeMark({kind}:{kind:UpgradeKind}){
 return <span className="upgrade-mark" data-kind={kind} aria-hidden="true">
 {kind==="domain"?<Globe2 size={30}/>:kind==="bulk_ai"?<Sparkles size={30}/>:kind==="google_feed"?<img src="/upgrade-brands/google.svg" alt="" width={32} height={32}/>:<img src="/upgrade-brands/bling.svg" alt="" width={66} height={26}/>}
 </span>;
}
