// ARQ-01..10: report whole tracked application, scripts, tests, CSS and SQL.
import ts from 'typescript';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const git=(...a)=>execFileSync('git',a,{encoding:'utf8',maxBuffer:16*1024*1024});
const files=git('ls-files','-z').split('\0').filter(f=>/\.(tsx?|[cm]?jsx?|css|sql)$/.test(f)&&!f.startsWith('.agents/')&&!f.endsWith('.min.js'));
const generated=f=>f==='src/routeTree.gen.ts';
const sql=f=>f.endsWith('.sql');
const code=f=>/\.(tsx?|[cm]?jsx?)$/.test(f);
const records=[],functions=[],edges=new Map(),typeEdges=[],imports=[],cross=[],routeEffects=[],clones=new Map(),css=new Map(),exportCandidates=[];
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const config=ts.findConfigFile('.',ts.sys.fileExists,'tsconfig.json');
const opts=config?ts.parseJsonConfigFileContent(ts.readConfigFile(config,ts.sys.readFile).config,ts.sys,'.').options:{};
const tracked=new Set(files.map(f=>path.resolve(f)));
const read=f=>fs.readFileSync(f,'utf8');
for(const f of files){
 const s=read(f),lines=s.split(/\r?\n/).length-(s.endsWith('\n')?1:0);
 const rec={file:f,lines,bytes:Buffer.byteLength(s),sha256:sha(s),exception:generated(f)?'generated TanStack route registry':sql(f)?'transactional SQL; separate review':null};
 records.push(rec);
 if(generated(f))continue;
 if(f.endsWith('.css')){
   // Exact normalized declaration blocks, not a CSS semantic equivalence proof.
   for(const m of s.matchAll(/([^{}]+)\{([^{}]+)\}/g)){
     const body=m[2].replace(/\/\*[\s\S]*?\*\//g,'').trim().replace(/\s+/g,' ').replace(/\s*([:;])\s*/g,'$1');
     if(body.split(';').filter(Boolean).length<4)continue;
     const a=css.get(body)||[];a.push({file:f,line:s.slice(0,m.index).split('\n').length,selector:m[1].trim().slice(-160)});css.set(body,a);
   }
 }
 if(!code(f))continue;
 const ast=ts.createSourceFile(f,s,ts.ScriptTarget.Latest,true,f.endsWith('tsx')?ts.ScriptKind.TSX:undefined);
 const dest=new Set();edges.set(f,dest);
 const line=n=>ast.getLineAndCharacterOfPosition(n.getStart(ast)).line+1;
 function addImport(n,spec,typeOnly=false){
   if(!spec||!ts.isStringLiteralLike(spec))return;
   const resolved=ts.resolveModuleName(spec.text,f,opts,ts.sys).resolvedModule?.resolvedFileName;
   if(!resolved||!tracked.has(path.resolve(resolved)))return;
   const to=path.relative(process.cwd(),path.resolve(resolved)).replaceAll('\\','/');
   (typeOnly?typeEdges:imports).push({from:f,to,line:line(n)});if(!typeOnly)dest.add(to);
   const a=f.match(/^src\/features\/([^/]+)/)?.[1],b=to.match(/^src\/features\/([^/]+)/)?.[1];
   if(a&&b&&a!==b&&!/\/index\.[cm]?tsx?$/.test(to))cross.push({from:f,to,line:line(n),typeOnly});
 }
 function complexity(n){
  let c=1;
  function visit(x){if(x!==n&&ts.isFunctionLike(x))return;
   if(ts.isIfStatement(x)||ts.isConditionalExpression(x)||ts.isForStatement(x)||ts.isForOfStatement(x)||ts.isForInStatement(x)||ts.isWhileStatement(x)||ts.isDoStatement(x)||ts.isCatchClause(x)||ts.isCaseClause(x))c++;
   if(ts.isBinaryExpression(x)&&[ts.SyntaxKind.AmpersandAmpersandToken,ts.SyntaxKind.BarBarToken,ts.SyntaxKind.QuestionQuestionToken].includes(x.operatorToken.kind))c++;
   ts.forEachChild(x,visit);
  }visit(n);return c;
 }
 function visit(n){
  if(ts.isImportDeclaration(n)||ts.isExportDeclaration(n))addImport(n,n.moduleSpecifier,!!(n.isTypeOnly||n.importClause?.isTypeOnly));
  if(ts.isCallExpression(n)){
   if(n.expression.kind===ts.SyntaxKind.ImportKeyword||n.expression.getText(ast)==='require')addImport(n,n.arguments[0]);
   if(f.startsWith('src/routes/')&&/\b(?:adminDb|asaas|settle|fetch|rpc|insert|update|delete|createClient)\b/.test(n.expression.getText(ast)))routeEffects.push({file:f,line:line(n),call:n.expression.getText(ast).slice(0,120)});
  }
  if(ts.isFunctionLike(n)&&n.body){
   const start=line(n),end=ast.getLineAndCharacterOfPosition(n.end).line+1;
   const name=n.name?.getText(ast)|| (ts.isVariableDeclaration(n.parent)?n.parent.name.getText(ast):'<anonymous>');
   const cc=complexity(n);if(end-start+1>50||cc>15)functions.push({file:f,line:start,name,lines:end-start+1,complexity:cc,functionSha256:sha(n.getText(ast))});
  }
  ts.forEachChild(n,visit);
 }visit(ast);
 // Token clone detector: exact spelling, excludes whitespace/comments; blocks
 // overlapping by design. Report one exemplar per file pair, not clone count.
 const scanner=ts.createScanner(ts.ScriptTarget.Latest,true,ts.LanguageVariant.Standard,s),tokens=[];
 for(let k=scanner.scan();k!==ts.SyntaxKind.EndOfFileToken;k=scanner.scan())tokens.push({v:scanner.getTokenText(),p:scanner.getTokenPos()});
 for(let i=0;i+80<=tokens.length;i+=20){
  const key=sha(tokens.slice(i,i+80).map(x=>x.v).join('\0'));
  const hits=clones.get(key)||[];if(hits.length<12)hits.push({file:f,line:ast.getLineAndCharacterOfPosition(tokens[i].p).line+1});clones.set(key,hits);
 }
}
const indegree=new Map([...edges.keys()].map(f=>[f,0]));
for(const to of edges.values())for(const f of to)indegree.set(f,(indegree.get(f)||0)+1);
const roots=[...edges.keys()].filter(f=>f.startsWith('src/routes/')||/^src\/(?:router|client|server|entry|start)\./.test(f)||!f.startsWith('src/'));
const reachable=new Set();function reach(f){if(reachable.has(f))return;reachable.add(f);for(const t of edges.get(f)||[])reach(t)}roots.forEach(reach);
let index=0;const ids=new Map(),low=new Map(),stack=[],on=new Set(),cycles=[];
function tarjan(v){ids.set(v,index);low.set(v,index++);stack.push(v);on.add(v);
 for(const w of edges.get(v)||[]){if(!edges.has(w))continue;if(!ids.has(w)){tarjan(w);low.set(v,Math.min(low.get(v),low.get(w)))}else if(on.has(w))low.set(v,Math.min(low.get(v),ids.get(w)))}
 if(low.get(v)===ids.get(v)){const group=[];let w;do{w=stack.pop();on.delete(w);group.push(w)}while(w!==v);if(group.length>1||edges.get(v)?.has(v))cycles.push(group.sort())}
}
for(const v of edges.keys())if(!ids.has(v))tarjan(v);
const pairs=new Map();for(const hits of clones.values())for(let i=0;i<hits.length;i++)for(let j=i+1;j<hits.length;j++){const a=hits[i],b=hits[j];if(a.file===b.file)continue;const k=[a.file,b.file].sort().join('|');if(!pairs.has(k))pairs.set(k,[a,b])}
const oversized=records.filter(r=>!r.exception&&r.lines>300).sort((a,b)=>b.lines-a.lines);
const report={tree:git('rev-parse','HEAD^{tree}').trim(),files:records,oversized,functions:functions.sort((a,b)=>b.complexity-a.complexity),cycles,routeEffects,crossFeatureInternalImports:cross,unreachableCandidates:[...edges.keys()].filter(f=>f.startsWith('src/')&&!reachable.has(f)),unreferencedCandidates:[...indegree].filter(([f,n])=>f.startsWith('src/')&&n===0&&!roots.includes(f)).map(([f])=>f),tokenCloneCandidates:[...pairs.values()],cssDuplicateCandidates:[...css.values()].filter(x=>x.length>1),typeOnlyImports:typeEdges,limitations:['static literal imports only; dynamic/glob/framework entries can be missed','exact token windows sampled every 20 tokens; not exhaustive semantic duplication','CSS declaration candidates ignore cascade/context; manual review required','SQL inventoried; transactional files require independent semantic review']};
const out=process.argv[2]||'eva-structure.json';fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n');
const reviewPath='docs/fundacao/eva/architecture-reviews.json';
const reviews=fs.existsSync(reviewPath)?JSON.parse(read(reviewPath)):[];
const approved=(file,hash,kind,finding)=>reviews.some(r=>r.file===file&&r.sha256===hash&&r.kind===kind&&r.reviewer&&r.reason&&r.ticket&&r.evidence&&r.expiresOn>=new Date().toISOString().slice(0,10)&& (kind!=='complexity'||(r.functionSha256===finding.functionSha256&&r.line===finding.line&&r.name===finding.name)));
const blocked=oversized.filter(r=>!approved(r.file,r.sha256,'size'));
const complex=report.functions.filter(r=>(r.lines>50||r.complexity>15)&&!approved(r.file,records.find(x=>x.file===r.file)?.sha256,'complexity',r));
const summary={tree:report.tree,files:records.length,oversized:oversized.length,unreviewedOversized:blocked.length,longOrComplexFunctions:functions.length,unreviewedFunctionFindings:complex.length,cycles:cycles.length,clonePairs:pairs.size,cssDuplicateGroups:report.cssDuplicateCandidates.length,unreachableCandidates:report.unreachableCandidates.length,routeEffects:routeEffects.length,crossFeatureImports:cross.length,largest:oversized.slice(0,20),complexity:functions.slice(0,20),cycleExamples:cycles.slice(0,10)};
console.log(JSON.stringify(summary,null,2));
// Owner decision 2026-12-04: size/CC alone are advisory, not security or behavioral proof.
// Retain exact metrics and unreviewed counts; do not mint approvals for recommendations.
const policy=JSON.parse(read('docs/fundacao/eva/architecture-release-policy.json'));
if(policy.version!==1||policy.metricDisposition!=='maintenance_recommendation'||!policy.ticket||!policy.evidence?.integratedRun||!Array.isArray(policy.criticalDefects))throw Error('Missing objective structural release policy');
const openCritical=policy.criticalDefects.filter(d=>d.status!=='fixed'||!d.evidence||!d.file||!d.reason);
console.log(JSON.stringify({structuralPolicy:policy.decision,maintenanceSize:blocked.length,maintenanceFunctions:complex.length,criticalDefects:openCritical,cycles:cycles.length,securityAndBehavior:'Independent mandatory gates; no exemption from scanner, ACL, RLS, financial or functional validation'}));
if(openCritical.length||cycles.length)process.exitCode=1;
