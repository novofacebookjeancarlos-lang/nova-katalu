/**
 * Upload photos in a small bounded pool, rather than keeping one huge ZIP
 * running sequentially beyond a normal Supabase access-token lifetime.
 * Each resolved URL is recorded immediately so retries can skip that photo.
 */
export async function uploadMissingImportPhotos(
 photos:ReadonlyMap<string,File>,
 required:ReadonlySet<string>,
 urls:Map<string,string>,
 upload:(file:File)=>Promise<string>,
 onUploaded:(path:string,url:string)=>void,
 concurrency=4,
):Promise<void>{
 const pending=[...photos].filter(([path])=>required.has(path)&&!urls.has(path));
 if(!pending.length)return;
 let next=0;
 let firstFailure:unknown;
 const worker=async()=>{
  while(next<pending.length&&firstFailure===undefined){
   const [path,photo]=pending[next++];
   try{
    const url=await upload(photo);
    if(!url)throw new Error("A foto foi enviada sem URL definitiva.");
    urls.set(path,url);
    onUploaded(path,url);
   }catch(error){firstFailure??=error;}
  }
 };
 // Wait for ALL in-flight uploads to settle before a batch can fail or
 // run cleanup. A failed operation never starts more image uploads.
 await Promise.all(Array.from(
  {length:Math.min(Math.max(1,Math.floor(concurrency)),pending.length)},
  ()=>worker(),
 ));
 if(firstFailure!==undefined)throw firstFailure;
}
