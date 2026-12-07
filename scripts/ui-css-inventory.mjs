import fs from "node:fs";
import path from "node:path";

const root=process.cwd();
const walk=(p)=>fs.readdirSync(p,{withFileTypes:true}).flatMap(e=>{
 const next=path.join(p,e.name);
 if(e.isDirectory())return /^(node_modules|\.git|\.output|artifacts|dist)$/.test(e.name)?[]:walk(next);
 return [next];
});
const all=walk("src");
const css=all.filter(x=>x.endsWith(".css"));
const ts=all.filter(x=>/\.(?:tsx?|html)$/.test(x));
const read=p=>fs.readFileSync(p,"utf8");
const selectorMap=new Map(),declarationMap=new Map(),valueMap=new Map(),important=[];
const inventory=[];
for(const file of css){
 const text=read(file),lines=text.split("\n");
 const imports=all.filter(src=>src!==file&&/\.(?:tsx?|css)$/.test(src)&&read(src).includes(path.basename(file)));
 const localSelectors=[...text.matchAll(/\.([a-zA-Z_][a-zA-Z0-9_-]*)(?=[\s,:#.{>\[])/g)].map(m=>m[1]);
 const prefixes=[...new Set(localSelectors.map(x=>x.split("-")[0]))];
 for(const selector of localSelectors){if(!selectorMap.has(selector))selectorMap.set(selector,new Set());selectorMap.get(selector).add(file);}
 const matched=[...text.matchAll(/\b(margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|gap|row-gap|column-gap|font-size|border-radius(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g)];
 for(const m of matched){for(const unit of m[2].matchAll(/(?:\d*\.\d+|\d+)(?:px|rem)\b/g)){let v=unit[0];if(!valueMap.has(v))valueMap.set(v,new Map());const byFile=valueMap.get(v);byFile.set(file,(byFile.get(file)||0)+1);}}
 lines.forEach((line,i)=>{if(line.includes("!important"))important.push({file,line:i+1,text:line.trim().slice(0,140)});});
 inventory.push({file,lines:lines.length,imports,prefixes});
}
const usage=ts.map(file=>({file,body:read(file)}));
const unused=[...selectorMap].filter(([name])=>!usage.some(x=>x.body.includes(name))).map(([name,files])=>({name,files:[...files]}));
const duplicates=[...selectorMap].filter(([,files])=>files.size>1).map(([name,files])=>({name,files:[...files]}));
const suspect=[...valueMap].filter(([value])=>!new Set(["0px","4px","8px","12px","16px","24px","32px","44px","48px"]).has(value)).sort((a,b)=>[...b[1].values()].reduce((x,y)=>x+y,0)-[...a[1].values()].reduce((x,y)=>x+y,0));
if(process.argv.includes("--summary")){
 const total=arr=>arr.reduce((a,v)=>a+v,0);
 const formats=[...new Set(inventory.flatMap(x=>x.prefixes))].sort();
 const violations=total(suspect.map(([,byFile])=>total([...byFile.values()])));
 process.stdout.write(JSON.stringify({css:css.length,lines:total(inventory.map(x=>x.lines)),outOfScaleOccurrences:violations,important:important.length,prefixes:formats.length,duplicateClassNames:duplicates.length,unusedClassNameCandidates:unused.length})+"\\n");
 process.exit(0);
}
const out=[];
out.push("# Inventário automático CSS (não substitui revisão de classes dinâmicas)");
out.push("Gerado do checkout Git "+process.env.GITHUB_SHA?.slice(0,12)+" em "+new Date().toISOString());
out.push("Arquivos CSS sob src/: "+css.length+"; linhas: "+inventory.reduce((n,x)=>n+x.lines,0));
out.push("## Arquivos, imports aproximados, prefixos");
for(const i of inventory)out.push("- "+i.file+" — "+i.lines+" linhas; imports com mesmo basename: "+(i.imports.join(", ")||"nenhum encontrado")+"; prefixos: "+i.prefixes.join(", "));
out.push("## Valores absolutos fora da escala: valor, quantidade, arquivos");
for(const [v,byFile] of suspect)out.push("- "+v+": "+[...byFile.values()].reduce((x,y)=>x+y,0)+"x — "+[...byFile].map(([f,n])=>f+" ("+n+")").join(", "));
out.push("## !important ("+important.length+" linhas)");
for(const v of important)out.push("- "+v.file+":"+v.line+": "+v.text.replaceAll("|","\\|"));
out.push("## Classes em múltiplos arquivos ("+duplicates.length+")");
for(const v of duplicates)out.push("- "+v.name+": "+v.files.join(", "));
out.push("## Classes sem ocorrência textual em arquivos TS/TSX/HTML ("+unused.length+" suspeitas)");
out.push("**Não deletar automaticamente**: pode haver classes dinâmicas, biblioteca, estilos aplicados por JS ou HTML gerado.");
for(const v of unused)out.push("- "+v.name+": "+v.files.join(", "));
process.stdout.write(out.join("\n")+"\n");
