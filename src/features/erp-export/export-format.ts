import {zipSync,strToU8} from "fflate";
export type ExportKind="orders"|"items"|"products"|"customers"|"finance";
type Row=Record<string,unknown>;
type Column={key:string;label:string;money?:boolean};
const c=(key:string,label:string,money=false):Column=>({key,label,money});
const columns:Record<ExportKind,Column[]>={
 orders:[c("id","ID"),c("code","Pedido"),c("date","Criado em"),c("channel","Canal"),c("status","Status"),c("confirmed","Confirmado em"),c("paid","Pago em"),c("payment_status","Status pagamento online"),c("payment","Pagamento informado"),c("subtotal","Subtotal (R$)",true),c("shipping","Frete (R$)",true),c("discount","Desconto (R$)",true),c("total","Total (R$)",true),c("buyer","Cliente"),c("phone","Telefone"),c("email","E-mail")],
 items:[c("order_id","ID pedido"),c("code","Pedido"),c("date","Criado em"),c("variant","ID variação"),c("name","Produto"),c("label","Variação"),c("quantity","Quantidade"),c("unit_cents","Unitário (R$)",true),c("total_cents","Total bruto item (R$)",true)],
 products:[c("product_id","ID produto"),c("variant_id","ID variação"),c("name","Produto"),c("category","Categoria"),c("label","Variação"),c("sku","SKU"),c("barcode","Código de barras do produto"),c("stock","Estoque atual"),c("price","Preço atual (R$)",true),c("visible","Publicado")],
 customers:[c("id","ID"),c("name","Nome"),c("phone","Telefone"),c("email","E-mail"),c("date","Cadastro")],
 finance:[c("ref","ID referência"),c("date","Data do registro"),c("kind","Tipo de movimento"),c("amount","Valor (R$)",true)]
};
export function reportTable(kind:ExportKind,rows:Row[],includePeople:boolean){
 const cols=columns[kind].filter(x=>includePeople||!["buyer","phone","email"].includes(x.key));
 return {headers:cols.map(x=>x.label),rows:rows.map(r=>cols.map(col=>{
  const v=r[col.key];if(v==null)return "";
  if(col.money){const n=Number(v);if(!Number.isSafeInteger(n))throw Error("Valor inválido");return n/100;}
  return typeof v==="number"?v:typeof v==="boolean"?(v?"Sim":"Não"):String(v);
 }))};
}
const formula=/^[\s\u0000-\u001f\ufeff]*[=+\-@]|^[\t\r\n]/;
export function csvCell(value:string|number){if(typeof value==="number"){if(!Number.isFinite(value))throw Error("Valor inválido");return String(value).replace(".",",");}return '"'+(formula.test(value)?"'":"")+value.replaceAll('"','""')+'"';}
export function reportCsv(table:ReturnType<typeof reportTable>){return "\ufeff"+[table.headers,...table.rows].map(row=>row.map(csvCell).join(";")).join("\r\n")+"\r\n";}
const xml=(s:string)=>s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,"").replace(/[&<>"']/g,v=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[v]!));
function columnName(index:number){let name="";for(let n=index+1;n;n=Math.floor((n-1)/26))name=String.fromCharCode(65+(n-1)%26)+name;return name;}
/** Open XML inline strings: text remains text, never spreadsheet formulas. */
export function reportXlsx(table:ReturnType<typeof reportTable>){
 const rows=[table.headers,...table.rows].map((row,i)=>"<row r=\""+(i+1)+"\">"+row.map((v,j)=>{
  const ref=columnName(j)+(i+1);
  return typeof v==="number"?'<c r="'+ref+'"><v>'+v+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t xml:space="preserve">'+xml(v)+'</t></is></c>';
 }).join("")+"</row>").join("");
 const files:Record<string,string>={
 "[Content_Types].xml":'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 "_rels/.rels":'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 "xl/workbook.xml":'<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Relatório" sheetId="1" r:id="rId1"/></sheets></workbook>',
 "xl/_rels/workbook.xml.rels":'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 "xl/worksheets/sheet1.xml":'<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'+rows+'</sheetData></worksheet>'
 };
 return zipSync(Object.fromEntries(Object.entries(files).map(([key,value])=>[key,strToU8(value)])),{level:3});
}
