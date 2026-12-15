import {useState} from "react";
import {createRoot} from "react-dom/client";
import type {SupabaseClient} from "@supabase/supabase-js";
import {PrivatePreviewProvider,PreviewImage} from "../../src/features/security-foundation/private-preview";
const shop="94000000-0000-4000-8000-000000000001";
const key="vitrina-media/"+shop+"/product/94000000-0000-4000-8000-000000000010.webp";
const raw="/api/media?"+new URLSearchParams({key});
const distant="/api/media?"+new URLSearchParams({key:key.replace("000000000010.webp","000000000011.webp")});
let listener:((event:string,session:{access_token:string}|null)=>void)|undefined;
const fixtureDb={auth:{
 getSession:async()=>({data:{session:{access_token:"synthetic-preview-token"}}}),
 onAuthStateChange:(cb:typeof listener)=>{listener=cb;return {data:{subscription:{unsubscribe:()=>{listener=undefined;}}}};},
}} as unknown as SupabaseClient;
function Harness(){
 const [privateMode,setPrivateMode]=useState(true);
 return <><button onClick={()=>listener?.("SIGNED_OUT",null)}>Sair</button>
 <button onClick={()=>setPrivateMode(false)}>Vitrine pública</button>
 {privateMode?<PrivatePreviewProvider db={fixtureDb} shop={shop}>
 <PreviewImage alt="Imagem privada" src={"https://external.invalid"+raw}/>
 <PreviewImage alt="Imagem duplicada" src={"https://external.invalid"+raw}/>
 <div aria-hidden="true" style={{height:2400}}/>
 <div id="distant-image" style={{height:80,width:80}}><PreviewImage alt="Imagem distante" src={distant} loading="lazy"/></div>
 </PrivatePreviewProvider>:<PreviewImage alt="Imagem pública" src={"https://img.kataluu.com.br/"+key}/>}</>;
}
createRoot(document.getElementById("root")!).render(<Harness/>);
