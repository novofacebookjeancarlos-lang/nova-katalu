/** Each database call remains atomic and within the proven 100-item SQL
 * bound. A complete ZIP can contain 1000 products. Stable per-chunk digests
 * permit retrying without duplicating completed chunks. */
export const catalogImportBatchSize = 100;

export type CatalogImportBatch<T> = { digest:string; products:T[]; index:number };

export async function planCatalogImportBatches<T>(
 products:readonly T[], fileDigest:string
):Promise<CatalogImportBatch<T>[]>{
 if(!/^[a-f0-9]{64}$/.test(fileDigest))throw Error("Invalid import digest");
 if(products.length<1||products.length>1000)throw Error("Invalid product count");
 const total=Math.ceil(products.length/catalogImportBatchSize);
 const batches:CatalogImportBatch<T>[]=[];
 for(let i=0;i<total;i++){
  const part=products.slice(i*catalogImportBatchSize,(i+1)*catalogImportBatchSize);
  let digest=fileDigest;
  if(total>1){
   const source=new TextEncoder().encode(fileDigest+":batch:"+i);
   const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",source));
   digest=Array.from(hash,byte=>byte.toString(16).padStart(2,"0")).join("");
  }
  batches.push({digest,products:part,index:i});
 }
 return batches;
}
