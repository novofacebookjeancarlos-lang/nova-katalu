/** Reads only a previously server-verified Supabase access token.
 * The signature/user must be verified via auth.getUser BEFORE this helper.
 * Session existence and account suspension are checked separately in Postgres. */
export function verifiedTokenSessionId(token:string,verifiedUserId:string):string|null{
  const chunks=token.split(".");
  if(chunks.length!==3||chunks.some(x=>!x||x.length>8192))return null;
  try{
    const claims=JSON.parse(Buffer.from(chunks[1],"base64url").toString("utf8")) as Record<string,unknown>;
    if(claims.sub!==verifiedUserId||typeof claims.session_id!=="string"||
       !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(claims.session_id)||
       !Number.isSafeInteger(claims.exp)||Number(claims.exp)*1000<=Date.now())return null;
    return claims.session_id;
  }catch{return null;}
}
