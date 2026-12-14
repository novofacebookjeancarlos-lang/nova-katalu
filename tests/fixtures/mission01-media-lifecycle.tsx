import {useState} from "react";
import {createRoot} from "react-dom/client";
import type {SupabaseClient} from "@supabase/supabase-js";
import {PrivatePreviewProvider,PreviewImage} from "../../src/features/security-foundation/private-preview";
const shops=["94000000-0000-4000-8000-000000000001","94000000-0000-4000-8000-000000000002"];
type Listener=(event:string,session:{access_token:string}|null)=>void;
function mockDb(token:string){
 let listener:Listener|undefined;
 const db={auth:{
  getSession:async()=>({data:{session:{access_token:token}}}),
  onAuthStateChange:(cb:Listener)=>{listener=cb;return {data:{subscription:{unsubscribe:()=>{listener=undefined;}}}};},
 }} as unknown as SupabaseClient;
 return {db,logout:()=>listener?.("SIGNED_OUT",null)};
}
const accounts=[mockDb("fixture-token-a"),mockDb("fixture-token-b")];
const imagePath=(shop:string,n:number)=>"/api/media?"+new URLSearchParams({key:"vitrina-media/"+shop+"/product/94000000-0000-4000-8000-"+String(n).padStart(12,"0")+".webp"});
function Harness(){
 const [index,setIndex]=useState(0);
 const [queue,setQueue]=useState(false);
 const shop=shops[index]!,account=accounts[index]!;
 return <main>
  <button onClick={()=>{setQueue(false);setIndex(i=>1-i);}}>Trocar conta e loja</button>
  <button onClick={()=>{setQueue(false);account.logout();}}>Sair</button>
  <button onClick={()=>setQueue(true)}>Carregar fila</button>
  <button onClick={()=>setQueue(false)}>Cancelar fila</button>
  <PrivatePreviewProvider db={account.db} shop={shop}>
   <section style={{display:"flex",flexWrap:"wrap",gap:12,minHeight:100}}>
    <div style={{width:120,height:80}}><PreviewImage width={120} height={80} alt="Foto principal" src={imagePath(shop,10)}/></div>
    <div style={{width:120,height:80}}><PreviewImage width={120} height={80} alt="Foto repetida" src={imagePath(shop,10)}/></div>
    <div style={{width:120,height:80}}><PreviewImage width={120} height={80} alt="Foto indisponível" src={imagePath(shop,99)}/></div>
   </section>
   {queue&&<section>{Array.from({length:12},(_,i)=><PreviewImage key={i} src={imagePath(shop,100+i)} alt={"Fila "+i}/>)}</section>}
  </PrivatePreviewProvider>
 </main>;
}
createRoot(document.getElementById("root")!).render(<Harness/>);
