import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
import {isFoundationPath} from "./visual-foundation-scope.mjs";

const budgetPath="docs/ui-css-budget.json";
const allowedSpacing=new Set(["0px","4px","8px","12px","16px","24px","32px","44px","48px"]);
const declaration=/\b(margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|gap|row-gap|column-gap|font-size|border-radius(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g;
const selector=/\.([a-zA-Z_][a-zA-Z0-9_-]*)(?=[\s,:#.{>\[])/g;
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith(".css")?[path.join(dir,e.name)]:[]);}
function git(...args){return execFileSync("git",args,{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();}
function stats(file,contents){
 const css=contents||"";
 let offscale=0;
 for(const m of css.matchAll(declaration))for(const n of m[2].matchAll(/(?:\d*\.?\d+)(?:px|rem)\b/g))
  if(!allowedSpacing.has(n[0]))offscale++;
 const classNames=[...css.matchAll(selector)].map(m=>m[1]);
 const occurrences=new Map();for(const name of classNames)occurrences.set(name,(occurrences.get(name)||0)+1);
 const localDuplicates=[...occurrences.values()].reduce((count,n)=>count+Math.max(0,n-1),0);
 return {offscale,important:(css.match(/!important\b/g)||[]).length,selectors:new Set(classNames),localDuplicates};
}
function snapshot(files,load){
 const per={};const owners=new Map();let offscale=0,important=0;
 for(const file of files){
  const s=stats(file,load(file));per[file]=s;offscale+=s.offscale;important+=s.important;
  for(const name of s.selectors){if(!owners.has(name))owners.set(name,new Set());owners.get(name).add(file);}
 }
 const duplicateNames=new Set([...owners].filter(([,f])=>f.size>1).map(([n])=>n));
 return {prefixes:new Set([...owners.keys()].map(name=>name.includes("-")?name.slice(0,name.indexOf("-")):name)),totals:{offscale,important,duplicateClasses:duplicateNames.size,cssFiles:files.length},
  per:Object.fromEntries(Object.entries(per).map(([f,s])=>[f,{offscale:s.offscale,important:s.important,localDuplicates:s.localDuplicates,duplicated:[...s.selectors].filter(n=>duplicateNames.has(n)).length}]))};
}
const currentFiles=walk("src").filter(p=>!isFoundationPath(p));
const current=snapshot(currentFiles,p=>fs.readFileSync(p,"utf8"));
let baseSha;
try{baseSha=git("merge-base","origin/main","HEAD");}catch(e){console.error("Não há origin/main; não é seguro aferir regressão.");process.exit(2);}
const originalFiles=git("ls-tree","-r","--name-only",baseSha,"src").split("\n").filter(p=>p.endsWith(".css")&&!isFoundationPath(p));
const baseline=snapshot(originalFiles,p=>{try{return git("show",baseSha+":"+p);}catch{return "";}});
const keys=["offscale","important","duplicateClasses"];
const problems=[];
for(const prefix of current.prefixes)if(!baseline.prefixes.has(prefix))problems.push("Novo prefixo de classe CSS proibido: "+prefix);
for(const key of keys)if(current.totals[key]>baseline.totals[key])problems.push(key+" geral aumentou: "+baseline.totals[key]+" -> "+current.totals[key]);
for(const [file,metric] of Object.entries(current.per)){
 const original=baseline.per[file]||{offscale:0,important:0,duplicated:0,localDuplicates:0};
 for(const key of ["offscale","important","duplicated","localDuplicates"])if(metric[key]>original[key])
  problems.push(file+": "+key+" aumentou: "+original[key]+" -> "+metric[key]);
}
if(problems.length){console.error("CSS RATCHET BLOQUEADO:\n"+problems.join("\n"));process.exit(1);}
const expected={version:1,source:"src/**/*.css",totals:current.totals};
if(process.argv.includes("--print-budget")){
 process.stdout.write(JSON.stringify(expected,null,2)+"\n");
 process.exit(0);
}
let stored;
try{stored=JSON.parse(fs.readFileSync(budgetPath,"utf8"));}catch{console.error("Budget ausente/inválido; execute --write no PR.");process.exit(2);}
for(const key of [...keys,"cssFiles"])if(stored.totals?.[key]!==current.totals[key])
 problems.push("Budget "+key+" deve refletir exatamente o código: "+stored.totals?.[key]+" vs "+current.totals[key]);
if(problems.length){console.error("CSS BUDGET DESATUALIZADO:\n"+problems.join("\n"));process.exit(1);}
console.log("CSS ratchet verde; limite main => PR",JSON.stringify({main:baseline.totals,pr:current.totals}));
