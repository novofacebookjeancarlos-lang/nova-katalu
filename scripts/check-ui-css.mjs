import fs from "node:fs";
import path from "node:path";
import {execFileSync} from "node:child_process";
const cssDir="src";
const allowedPx=new Set(["0","4","8","12","16","24","32","44","48"]);
const permittedFunctions=/^(?:var\(|clamp\(|min\(|max\(|calc\(|inherit$|initial$|unset$|auto$|normal$)/;
const watched=/\b(?:margin(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|padding(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?|gap|row-gap|column-gap|font-size|border-radius(?:-(?:top|right|bottom|left)(?:-(?:top|right|bottom|left))?)?)\s*:\s*([^;{}]+)/g;
const failures=[];
const walk=dir=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(dir,e.name)):e.name.endsWith(".css")?[path.join(dir,e.name)]:[]);
const files=walk(cssDir);
const scan=(file,body)=>{const issues=[];let m;while((m=watched.exec(body))){const value=m[1].trim();if(permittedFunctions.test(value))continue;for(const unit of value.matchAll(/(?:\d*\.\d+|\d+)(?:px|rem)\b/g)){const token=unit[0];if(token.endsWith("rem")||!allowedPx.has(token.slice(0,-2)))issues.push(`${m[0].trim()} [${token}]`);}}watched.lastIndex=0;if(/!important/.test(body))issues.push("!important");if(/#[a-f\d]{3,8}\b/i.test(body)&&file!=="src/ui/vitrina/tokens.css")issues.push("hexadecimal fora de tokens.css");for(const match of body.matchAll(/\.(?:ka|kd|kt|km|kl|kat|ss|vs|commercial|merchant|appearance|orders)-[\w-]+/g)){const selector=match[0];let previous="";try{previous=execFileSync("git",["show","origin/main:"+file],{encoding:"utf8",stdio:["ignore","pipe","ignore"]});}catch{}if(!previous.includes(selector))issues.push("novo prefixo legado: "+selector);}return issues;};
const inventory=files.map(f=>({file:f,lines:fs.readFileSync(f,"utf8").split("\n").length,issues:scan(f,fs.readFileSync(f,"utf8"))}));
if(process.argv.includes("--inventory")){process.stdout.write(JSON.stringify(inventory,null,2)+"\n");process.exit(0);}
let diff;
try{const base=execFileSync("git",["rev-parse","origin/main"],{encoding:"utf8"}).trim();const head=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();diff=execFileSync("git",["diff","--unified=0",base===head?"HEAD~1":"origin/main...HEAD","--","src"],{encoding:"utf8"});}catch{try{diff=execFileSync("git",["diff","--unified=0","HEAD~1","HEAD","--","src"],{encoding:"utf8"});}catch{console.error("Não foi possível obter diff para verificar CSS.");process.exit(2);}}
let filename="",additions=[];const check=()=>{if(!filename.endsWith(".css")||!additions.length)return;const text=additions.join("\n");for(const issue of scan(filename,text))failures.push(`${filename}: ${issue}`);additions=[];};
for(const line of diff.split("\n")){if(line.startsWith("+++ b/")){check();filename=line.slice(6);}else if(line.startsWith("+++ /dev/null")){check();filename="";}else if(line.startsWith("+")&&!line.startsWith("+++"))additions.push(line.slice(1));else if(line.startsWith("@@")){check();}}
check();
if(failures.length){console.error("CSS fora da convenção (adições ao diff):\n"+failures.join("\n"));process.exit(1);}
console.log(`Gate CSS: nenhuma violação nova em ${files.length} arquivos rastreados.`);
