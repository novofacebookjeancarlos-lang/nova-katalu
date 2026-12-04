/** Cloudflare runtimes without fetch_redirect_error reject redirect:"error" before I/O.
 * Manual mode never forwards the merchant's bearer token to another host.
 * Never retry a write, including after a redirect or ambiguous network failure.
 */
export async function mercadoPagoFetch(path:string,token:string,init?:RequestInit):Promise<Response>{
  if(!path.startsWith("/")||path.startsWith("//"))throw new Error("Caminho Mercado Pago inválido.");
  const url=new URL(path,"https://api.mercadopago.com");
  if(url.origin!=="https://api.mercadopago.com")throw new Error("Destino Mercado Pago inválido.");
  const headers=new Headers(init?.headers);
  headers.set("Authorization","Bearer "+token);
  headers.set("Accept","application/json");
  if(init?.body!=null)headers.set("Content-Type","application/json");
  return fetch(url.toString(),{...init,headers,redirect:"manual",signal:AbortSignal.timeout(15000)});
}
