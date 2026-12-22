import {UserError} from "../user-errors.ts";
import type {PremiumImportFields} from "./premium-fields.ts";
import type {readBackup} from "./archive.ts";

type Backup=Awaited<ReturnType<typeof readBackup>>;
const maxCsvBytes=2*1024*1024;
const maxProducts=100;
const maxVariants=200;
const fail=(message:string):never=>{throw new UserError(message);};

function csvRows(raw:string):string[][]{
 if(raw.length>maxCsvBytes)fail("A planilha ultrapassa o limite de 2 MB.");
 const source=raw.replace(/^\uFEFF/,"");
 const delimiter=source.split(/\r?\n/,1)[0].includes(";")?";":",";
 const rows:string[][]=[];let row:string[]=[],cell="",quoted=false;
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
   if(rows.length>maxProducts*maxVariants+1)fail("A planilha contém linhas demais.");
  }else cell+=char;
 }
 if(quoted)fail("A planilha contém aspas não fechadas.");
 row.push(cell.trim());if(row.some(Boolean))rows.push(row);
 if(rows.length>maxProducts*maxVariants+1)fail("A planilha contém linhas demais.");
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
type Variant={
 label:string;stock:number;sku:string;photo:string;attributes:Record<string,string>;
 price_cents:number|null;
};
type Item=PremiumImportFields & {
 name:string;category:string|undefined;description:string;sku:string;barcode:string;
 visible:boolean;price_cents:number;sale_price_cents:number|null;
 photos:string[];variants:Variant[];
};
const allowed=new Set([
 "produto_id","nome","preco","categoria","descricao","estoque","promocao",
 "sku","codigo_barras","cor","tamanho","variacao","sku_variacao","preco_variacao",
]);

/** Repeated produto_id rows represent variants of ONE product, not more quota.
 * Monetary values use only exact integer cents; never Number(...)*100 floats.
 * CSV does not fetch remote media URLs or create external provider identities. */
export function parseCatalogSpreadsheet(raw:string){
 const rows=csvRows(raw);
 if(rows.length<2)fail("A planilha precisa ter cabeçalho e pelo menos um produto.");
 const names=rows[0].map(header);
 if(names.some((name,i)=>!name||names.indexOf(name)!==i)||!names.includes("nome")||!names.includes("preco"))
  fail("Informe colunas únicas nome e preco na planilha.");
 if(names.some(name=>!allowed.has(name)))fail("A planilha contém uma coluna desconhecida.");
 const categories=new Set<string>(),products:Item[]=[];
 const grouped=new Map<string,Item>();
 rows.slice(1).forEach((row,index)=>{
  if(row.length!==names.length)fail(`Colunas incompletas na linha ${index+2}.`);
  const data=Object.fromEntries(names.map((key,i)=>[key,row[i]]));
  if(Object.values(data).some(value=>/^[=+@]/.test(value)))
   fail("Fórmula de planilha não é permitida como dado do produto.");
  const name=data.nome.trim(),category=data.categoria??"",externalId=data.produto_id??"";
  const sku=data.sku??"",barcode=data.codigo_barras??"";
  if(!name||name.length>120||category.length>100||externalId.length>120||
     sku.length>120||barcode.length>120||(data.descricao??"").length>3000)
   fail(`Confira os dados do produto na linha ${index+2}.`);
  const price=fieldMoney(data.preco,"preço");
  const promotional=data.promocao?fieldMoney(data.promocao,"promoção"):null;
  if(promotional!==null&&promotional>=price)
   fail(`A promoção de ${name} deve ser inferior ao preço.`);
  const key=externalId?"id:"+externalId:"row:"+index;
  let product=grouped.get(key);
  if(product){
   if(product.name!==name||product.category!==(category||undefined)||
      product.price_cents!==price||product.sale_price_cents!==promotional||
      product.description!==(data.descricao??"")||product.sku!==sku||product.barcode!==barcode)
    fail(`O identificador ${externalId} possui dados divergentes nas linhas da planilha.`);
  }else{
   if(products.length>=maxProducts)fail("A planilha permite até 100 produtos.");
   product={name,category:category||undefined,description:data.descricao??"",
    sku,barcode,visible:true,price_cents:price,sale_price_cents:promotional,
    photos:[],variants:[]};
   products.push(product);grouped.set(key,product);
  }
  if(category)categories.add(category);
  if(categories.size>100)fail("A planilha possui mais de 100 categorias.");
  const attributes:Record<string,string>={};
  if(data.cor){if(data.cor.length>80)fail("Cor inválida.");attributes.Cor=data.cor;}
  if(data.tamanho){if(data.tamanho.length>80)fail("Tamanho inválido.");attributes.Tamanho=data.tamanho;}
  const label=data.variacao||Object.values(attributes).join(" / ")||"Padrão";
  if(label.length>120||(data.sku_variacao??"").length>120)
   fail("Variação inválida na planilha.");
  const variant:Variant={
   label,stock:fieldStock(data.estoque??"0"),
   sku:data.sku_variacao??(externalId?"":sku),photo:"",attributes,
   price_cents:data.preco_variacao?fieldMoney(data.preco_variacao,"preço por variação"):null,
  };
  if(product.variants.length>=maxVariants)fail("Um produto possui mais de 200 variações.");
  if(product.variants.some(v=>v.label===label&&
      JSON.stringify(v.attributes)===JSON.stringify(attributes)))
   fail(`A variação ${label} foi repetida no produto ${name}.`);
  product.variants.push(variant);
 });
 return {categories:[...categories],categoryPhotos:[],products};
}

export async function readCsvCatalog(file:File):Promise<Backup>{
 if(!/\.csv$/i.test(file.name)||!file.size||file.size>maxCsvBytes)
  fail("Use um CSV de até 2 MB.");
 const bytes=new Uint8Array(await file.arrayBuffer());
 const parsed=parseCatalogSpreadsheet(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
 const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
 const digest=[...hash].map(x=>x.toString(16).padStart(2,"0")).join("");
 return {...parsed,photos:new Map<string,File>(),digest};
}

