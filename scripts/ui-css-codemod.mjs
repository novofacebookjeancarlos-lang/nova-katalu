import fs from "node:fs";
import path from "node:path";
import {pathToFileURL} from "node:url";

const GROUPS={
  panel:[/^src\/components\/merchant\/.*\.css$/, /^src\/ui\/vitrina\/(?!tokens|primitives|select|motion\/).*\.css$/, /^src\/features\/(orders|customers|merchant-ai|commerce|billing-reports)\/.*\.css$/],
  account:[/^src\/features\/(auth|store-setup|platform-subscription)\/.*\.css$/, /^src\/styles\/settings-forms\.css$/],
  control:[/^src\/features\/control\/.*\.css$/],
  landing:[/^src\/features\/landing\/.*\.css$/],
  storefront:[/^src\/features\/storefront\/.*\.css$/, /^src\/features\/storefront-checkout\/.*\.css$/],
};
const spaceSteps=[[4,1],[8,2],[12,3],[16,4],[24,6],[32,8],[48,12]];
const fonts=[[12,"xs"],[14,"sm"],[16,"base"],[20,"lg"],[24,"title"],[32,"display"],[40,"hero"]];
const radii=[[7,"sm"],[10,"md"],[12,"base"],[16,"xl"]];
const patt=/\b((?:margin|padding)(?:-[\w-]+)?|gap|row-gap|column-gap|font-size|border-radius(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g;
function best(px,options,preferHigher=true){let entries=[...options].sort((a,b)=>Math.abs(a[0]-px)-Math.abs(b[0]-px)|| (preferHigher?b[0]-a[0]:a[0]-b[0]));return entries[0];}
function token(property,value){
 const px=value.endsWith("rem")?Number.parseFloat(value)*16:Number.parseFloat(value);
 if(!Number.isFinite(px)||px===0)return value;
 if(property==="font-size"){let t=best(px,fonts);return "var(--vt-text-"+t[1]+")";}
 if(property.startsWith("border-radius")){if(px>=100)return "var(--vt-radius-pill)";let t=best(px,radii);return t[1]==="base"?"var(--vt-radius)":"var(--vt-radius-"+t[1]+")";}
 const t=best(px,spaceSteps);return "var(--vt-space-"+t[1]+")";
}
export function convertCss(source,file,group,exceptions=[]){
 if(!GROUPS[group])throw Error("Grupo desconhecido: "+group);
 if(!GROUPS[group].some(r=>r.test(file)))throw Error("CSS fora do grupo: "+file);
 let changes=[];
 const output=source.replace(patt,(all,prop,value,offset)=>{
   if(group==="storefront"&&(prop==="font-size"||prop.startsWith("border-radius")))return all;
   const next=value.replace(/(?<![\w-])(?:\d*\.?\d+)(?:px|rem)\b/g,(unit)=>{
     const exemption=exceptions.find(e=>e.file===file&&e.property===prop&&e.value===unit);
     if(exemption){if(typeof exemption.reason!=="string"||exemption.reason.length<20)throw Error("Exceção sem justificativa: "+file+" "+unit);return unit;}
     return token(prop,unit);
   });
   if(next!==value)changes.push({line:source.slice(0,offset).split("\n").length,property:prop,before:value.trim(),after:next.trim()});
   return all.replace(value,next);
 });
 return {output,changes};
}
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith(".css")?[path.join(dir,e.name)]:[]);}
function unifiedPatch(file,original,updated){
 const sourceLines=original.endsWith("\n")?original.slice(0,-1).split("\n"):original.split("\n");
 const nextLines=updated.endsWith("\n")?updated.slice(0,-1).split("\n"):updated.split("\n");
 const parts=["--- a/"+file,"+++ b/"+file,"@@ -1,"+sourceLines.length+" +1,"+nextLines.length+" @@"];
 for(const line of sourceLines)parts.push("-"+line);
 if(!original.endsWith("\n"))parts.push("\\ No newline at end of file");
 for(const line of nextLines)parts.push("+"+line);
 if(!updated.endsWith("\n"))parts.push("\\ No newline at end of file");
 return parts.join("\n")+"\n";
}
function run(){
 const group=process.argv.find((x,i)=>process.argv[i-1]==="--group");
 if(!GROUPS[group])throw Error("Informe --group panel|account|control|landing|storefront");
 if(process.argv.includes("--write")||process.argv.includes("--report"))throw Error("Aplicação implícita bloqueada: use --patch e revise com git apply --check; a saída é somente leitura.");
 const emitPatch=process.argv.includes("--patch");
 const exceptionPath="config/ui-css-codemod-exceptions.json";
 const exceptions=JSON.parse(fs.readFileSync(exceptionPath,"utf8")).exceptions;
 const items=walk("src").filter(p=>GROUPS[group].some(m=>m.test(p)));
 const report={group,mode:"read-only",files:items.length,changes:0,detail:[]},patches=[];
 for(const file of items){
   const original=fs.readFileSync(file,"utf8"),result=convertCss(original,file,group,exceptions);
   if(!result.changes.length)continue;
   report.changes+=result.changes.length;
   report.detail.push({file,changes:result.changes});
   if(emitPatch)patches.push(unifiedPatch(file,original,result.output));
 }
 process.stdout.write(emitPatch?patches.join(""):JSON.stringify(report,null,2)+"\n");
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)run();
