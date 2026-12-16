import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {isFoundationPath} from "./visual-foundation-scope.mjs";

/** Verifica acréscimos reais por arquivo, inclusive declarações em linhas reformatadas.
 * Histórico anterior entra no baseline: não é permissão para introduzir nova dívida.
 * O arquivo novo não tem baseline e deve nascer 100% aderente. */
const root="src";
const walk=(dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>
 e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith(".css")?[path.join(dir,e.name)]:[]);
const files=walk(root).filter(p=>!isFoundationPath(p));
const rules=/\b(margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|gap|row-gap|column-gap|font-size|border-radius(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g;
const scale=new Set(["0","4","8","12","16","24","32","48"]);
const typeScale=new Set(["12","14","16","20","24"]);
const radiusScale=new Set(["0","7","10","12","16"]);
const legacyPrefix=/\.(?:ka|kd|kt|km|kl|kat|ss|vs|first|commercial|merchant|appearance|orders)-[a-z][\w-]*/g;
function increment(map,key){map.set(key,(map.get(key)||0)+1);}
function inspect(file,css){
 const errors=new Map();
 for(const m of css.matchAll(rules)){
  const prop=m[1],value=m[2].trim();
  if(value.startsWith("var(")||/^(?:inherit|initial|unset|revert|auto|normal|0)$/.test(value))continue;
  const found=[...value.matchAll(/(?<![\w-])(\d*\.?\d+)(px|rem)\b/g)];
  for(const n of found){
   const num=n[1],unit=n[2];
   const allowed=unit==="px" && (prop.startsWith("font-size")?typeScale:prop.startsWith("border-radius")?radiusScale:scale).has(num);
   if(!allowed)increment(errors,prop+"="+num+unit);
  }
 }
 for(const _ of css.matchAll(/!important\b/g))increment(errors,"!important");
 if(file!=="src/ui/vitrina/tokens.css")for(const m of css.matchAll(/#[\da-fA-F]{3,8}\b/g))increment(errors,"hex="+m[0].toLowerCase());
 for(const m of css.matchAll(legacyPrefix))increment(errors,"legacy-class="+m[0]);
 return errors;
}
const report=files.map(file=>({file,lines:fs.readFileSync(file,"utf8").split("\n").length,issues:[...inspect(file,fs.readFileSync(file,"utf8"))]}));
if(process.argv.includes("--inventory")){
 process.stdout.write(JSON.stringify({files:files.length,report},null,2)+"\n");
 process.exit(0);
}
function git(...args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();}
let base;
try{
 const main=git("rev-parse","origin/main"),head=git("rev-parse","HEAD");
 base=main===head?git("rev-parse","HEAD^"):git("merge-base","origin/main","HEAD");
}catch(error){console.error("Falha ao determinar baseline Git do CSS: "+error.message);process.exit(2);}
let changed=[];
try{changed=git("diff","--name-only","--diff-filter=ACMR",base,"HEAD","--","src").split("\n").filter(x=>x.endsWith(".css")&&!isFoundationPath(x));}
catch(error){console.error("Falha ao ler diff do CSS: "+error.message);process.exit(2);}
const failures=[];
for(const file of changed){
 const current=inspect(file,fs.readFileSync(file,"utf8"));
 let oldText="";
 try{oldText=git("show",base+":"+file);}catch{}
 const old=inspect(file,oldText);
 for(const [key,count] of current){
  const introduced=count-(old.get(key)||0);
  if(introduced>0)failures.push(file+": "+key+" ("+introduced+" ocorrência(s) nova(s))");
 }
}
if(failures.length){
 console.error("Regressão CSS: alterações introduziram regras fora da autoridade:\n"+failures.join("\n"));
 process.exit(1);
}
console.log("CSS: nenhuma regressão nova em "+changed.length+" arquivo(s); inventário "+files.length+" folhas CSS.");
