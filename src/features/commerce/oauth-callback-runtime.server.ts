/** A mobile OAuth provider may repeat or abandon a navigation after the code
 * is consumed. Retain the original invocation until its guarded write completes.
 * Still await the real response: never report success before the database write. */
export async function retainOAuthCallback<T>(run:()=>Promise<T>,register?:(task:Promise<unknown>)=>void):Promise<T>{
  let keepAlive=register;
  if(!keepAlive){
    try{keepAlive=(await import("cloudflare:workers")).waitUntil;}
    catch{ /* local Node test/preview runtime does not have Worker builtins */ }
  }
  const task=run();
  if(keepAlive)keepAlive(task.then(()=>undefined,()=>undefined));
  return task;
}
