export type Manifest={revision:number;generatedAt:string;observedAt:string;validUntil:string;active:boolean;host:string;xml?:string;tsv?:string;count?:number};
export function mayReplaceManifest(previous:Manifest|null,next:Manifest){
 if(!previous)return true;
 if(previous.revision!==next.revision)return previous.revision<next.revision;
 return Date.parse(previous.observedAt)<=Date.parse(next.observedAt);
}
