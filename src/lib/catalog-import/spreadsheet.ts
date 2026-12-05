import {UserError} from "../user-errors.ts";
import type {readBackup} from "./archive.ts";

type Backup=Awaited<ReturnType<typeof readBackup>>;
const maxCsvBytes=2*1024*1024;
const fail=(message:string):never=>{throw new UserError(message);};

function csvRows(raw:string):string[][] {
 const delimiter=raw.replace(/^\uFEFF/,"").split(/\r?\n/,1)[0].includes(";")?";":",";
 const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
 const source=raw.replace(/^\uFEFF/,"");
 for(let i=0;i<source.length;i++){
  const char=source[i];
  if(char==='"'){
   if(quoted&&source[i+1]==='"'){cell+='"';i++;continue;}
   if(!quoted&&cell.length>0)fail("Aspas inválidas na planilha.");
   quoted=!quoted;continue;
  }
  if(!quoted&&(char===delimiter||char==="\n"||char==="\r")){
   if(char==="\r"&&source[i+1]==="\n")i++;
   row.push(cell.trim());cell="";
   if(char!==delimiter){if(row.some(Boolean))rows.push(row);row=[];}
   if(rows.length>101)fail("A planilha permite até 100 produtos.");
  }else cell+=char;
 }
 if(quoted)fail("A planilha contém aspas não fechadas.");
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length>101)fail("A planilha permite até 100 produtos.");
 return rows;
}
function fieldMoney(raw:string,label:string):number{
 if(!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(raw))fail(`Valor inválido em ${label}.`);
 const [units,decimals=""]=raw.replace(",",".").split(".");
 const cents=Number(units)*100+Number(decimals.padEnd(2,"0"));
 if(cents>2147483647)fail(`Valor acima do máximo em ${label}.`);
 return cents;
}
function fieldStock(raw:string):number{
 if(!/^\d{1,10}$/.test(raw)||Number(raw)>2147483647)fail("Estoque inválido na planilha.");
 return Number(raw);
}
const header=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"")
 .toLowerCase().trim().replace(/\s+/g,"_");

export function parseCatalogSpreadsheet(raw:string){
 const rows=csvRows(raw);
 if(rows.length<2)fail("A planilha precisa ter cabeçalho e pelo menos um produto.");
 const names=rows[0].map(header),required=["nome","preco"];
 if(names.some((name,i)=>!name||names.indexOf(name)!==i)||required.some(name=>!names.includes(name)))
  fail("Informe colunas únicas nome e preco na planilha.");
 const allowed=new Set(["nome","preco","categoria","descricao","estoque","promocao","sku","codigo_barras"]);
 if(names.some(name=>!allowed.has(name)))fail("A planilha contém uma coluna desconhecida.");
 const categories=new Set<string>();
 const products=rows.slice(1).map((row,index)=>{
  if(row.length!==names.length)fail(`Colunas incompletas no produto ${index+1}.`);
  const values=Object.fromEntries(names.map((key,i)=>[key,row[i]]));
  if(Object.values(values).some(value=>/^[=+@]/.test(value)))fail("Fórmula de planilha não é permitida como dado do produto.");
  const name=values.nome.trim(),category=values.categoria??"";
  if(!name||name.length>120||category.length>100||values.sku?.length>120||values.codigo_barras?.length>120)
   fail(`Confira os dados do produto ${index+1}.`);
  if(category)categories.add(category);
  const price=fieldMoney(values.preco,"preço");
  const promotional=values.promocao?fieldMoney(values.promocao,"promoção"):null;
  if(promotional!==null&&promotional>=price)fail(`A promoção de ${name} deve ser inferior ao preço.`);
  const stock=fieldStock(values.estoque??"0");
  return {
   name,category:category||undefined,description:values.descricao??"",
   sku:values.sku??"",barcode:values.codigo_barras??"",visible:true,
   price_cents:price,sale_price_cents:promotional,photos:[],
   variants:[{label:"Padrão",stock,sku:values.sku??"",photo:"",attributes:{},price_cents:null}],
  };
 });
 if(categories.size>100)fail("A planilha possui mais de 100 categorias.");
 return {categories:[...categories],categoryPhotos:[],products};
}

/** CSV is a spreadsheet import with no remote media dereferencing or URLs. */
export async function readCsvCatalog(file:File):Promise<Backup>{
 if(!/\.csv$/i.test(file.name)||!file.size||file.size>maxCsvBytes)fail("Use um CSV de até 2 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 const parsed=parseCatalogSpreadsheet(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 const digest=[...hash].map(x=>x.toString(16).padStart(2,"0")).join("");
 return {...parsed,photos:new Map<string,File>(),digest};
}
