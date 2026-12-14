type PreviewReader=(path:string,token:string,signal:AbortSignal)=>Promise<Blob|null>;
type Entry={controller:AbortController;promise:Promise<Blob|null>;users:number};
type Waiter=()=>void;

/** Browser/provider scoped, in-flight requests only. No persistent private
 * cache and no reuse across sessions, tenants, provider instances or logout. */
export class PrivatePreviewPool {
 private active=0;
 private readonly waiting:Waiter[]=[];
 private readonly entries=new Map<string,Entry>();
 private readonly read:PreviewReader;
 private readonly limit:number;
 constructor(read:PreviewReader,limit=6){this.read=read;this.limit=limit;}
 private takeSlot(signal:AbortSignal):Promise<void>{
  if(signal.aborted)return Promise.reject(Error("preview aborted"));
  if(this.active<this.limit){this.active++;return Promise.resolve();}
  return new Promise<void>((resolve,reject)=>{
   const start=()=>{signal.removeEventListener("abort",abort);resolve();};
   const abort=()=>{
    const index=this.waiting.indexOf(start);
    if(index>=0){this.waiting.splice(index,1);reject(Error("preview aborted"));}
   };
   this.waiting.push(start);
   signal.addEventListener("abort",abort,{once:true});
   if(signal.aborted)abort();
  });
 }
 private async schedule(path:string,token:string,signal:AbortSignal){
  await this.takeSlot(signal);
  try{
   if(signal.aborted)throw Error("preview aborted");
   return await this.read(path,token,signal);
  }finally{
   const next=this.waiting.shift();
   if(next)next();else this.active--;
  }
 }
 acquire(path:string,token:string){
  const key=JSON.stringify([path,token]);
  let entry=this.entries.get(key);
  if(!entry){
   const controller=new AbortController();
   const promise=this.schedule(path,token,controller.signal);
   const created={controller,promise,users:0};
   entry=created;
   this.entries.set(key,entry);
   const clear=()=>{if(this.entries.get(key)===created)this.entries.delete(key);};
   void promise.then(clear,clear);
  }
  const selected=entry;
  selected.users++;
  let released=false;
  return {
   promise:selected.promise,
   release:()=>{
    if(released)return;
    released=true;
    if(--selected.users===0&&this.entries.get(key)===selected){
     this.entries.delete(key);
     selected.controller.abort();
    }
   },
  };
 }
 dispose(){
  for(const entry of this.entries.values())entry.controller.abort();
  this.entries.clear();
 }
}
