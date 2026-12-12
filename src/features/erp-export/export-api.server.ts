import {z} from "zod";
import {adminDb} from "../../lib/asaas.server";
import {reportTable,reportCsv,reportXlsx} from "./export-format";
const schema=z.object({kind:z.enum(["orders","items","products","customers","finance"]),from:z.iso.date(),to:z.iso.date(),format:z.enum(["csv","xlsx"]),includePeople:z.boolean()}).strict();
const fail=(status:number,message:string)=>Response.json({message},{status,headers:{"Cache-Control":"private, no-store"}});
export async function erpExport(request:Request){
 if(process.env.KATALU_ERP_EXPORT_ENABLED!=="true")return fail(503,"Exportações ainda em homologação.");
 try{
  const token=request.headers.get("authorization")?.match(/^Bearer (\S+)$/)?.[1];if(!token)return fail(401,"Entre na conta.");
  const db=adminDb();const {data:auth,error}=await db.auth.getUser(token);
  if(error||!auth.user?.email_confirmed_at)return fail(401,"Entre na conta.");
  const {data:shop,error:shopError}=await db.from("stores").select("id").eq("owner_id",auth.user.id).maybeSingle();
  if(shopError||!shop)return fail(403,"Loja indisponível.");
  const reader=request.body?.getReader();if(!reader)return fail(400,"Solicitação inválida.");
  let size=0;const chunks:Uint8Array[]=[];for(;;){const next=await reader.read();if(next.done)break;size+=next.value.length;if(size>4096){await reader.cancel();return fail(413,"Solicitação inválida.");}chunks.push(next.value);}
  const parsed=schema.safeParse(JSON.parse(Buffer.concat(chunks).toString("utf8")));if(!parsed.success)return fail(400,"Confira período e formato.");
  const v=parsed.data;
  const {data,error:exportError}=await db.rpc("erp_export_snapshot",{shop:shop.id,actor:auth.user.id,kind:v.kind,start_on:v.from,end_on:v.to,include_people:v.includePeople});
  if(exportError)return fail(409,({ERP_ACCESS:"Upgrade não autorizado.",ERP_LIMIT:"Reduza o período; limite de registros atingido.",ERP_CONSENT:"Confirme a inclusão de dados pessoais.",ERP_PERIOD:"Período máximo de 366 dias."} as Record<string,string>)[exportError.message]??"Não foi possível exportar.");
  const table=reportTable(v.kind,data.rows,v.includePeople);
  const file=v.format==="csv"?reportCsv(table):new Uint8Array(reportXlsx(table));
  return new Response(file,{headers:{"Content-Type":v.format==="csv"?"text/csv; charset=utf-8":"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","Content-Disposition":'attachment; filename="katalu-'+v.kind+'-'+v.from+'-'+v.to+'.'+v.format+'"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
 }catch{return fail(503,"Exportação indisponível. Tente novamente.");}
}
