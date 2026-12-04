// Classify every reported finding; no classification grants an exception.
import fs from 'node:fs';
const report=JSON.parse(fs.readFileSync(process.argv[2]||'eva-structure.json','utf8'));
const owner=f=>{
 if(/(?:control|security-foundation|admin-shell|workspace-drawer|api\\.media|vitrina\/dashboard|scripts\/fundacao|tests\/eva-|tests\/ui-control)/.test(f))return 'EVA';
 if(/(?:platform-subscription|merchant-ai|bulk-ai|asaas|billing|upgrade-cancellation)/.test(f))return 'Roberto';
 if(/(?:commercial-core|commercial-|personalized-pricing|personalized-|upgrade-marketplace)/.test(f))return 'Adão';
 if(/(?:storefront|shipping|commerce|merchant\/|variant-editor|api\.media|erp-export|stock|ui-orders)/.test(f))return 'Felipe';
 return 'EVA (núcleo compartilhado; revisão com responsável do domínio)';
};
const rows=[];
function add(kind,file,line,category,evidence,action,additional={}){rows.push({kind,file,line,owner:owner(file),category,evidence,action,review:'pending independent review',...additional})}
for(const x of report.oversized)add('size',x.file,1,'Refatoração obrigatória',x.lines+' physical lines; '+x.sha256,'Review responsibilities and extract cohesive module; retain tests and transaction boundaries');
for(const x of report.functions)add('function',x.file,x.line,'Refatoração obrigatória',x.name+' lines='+x.lines+' CC='+x.complexity,'Review per function; split only if distinct responsibilities. Otherwise justify this exact function individually.');
for(const x of report.routeEffects)add('route',x.file,x.line,'Defeito estrutural confirmado',x.call,'Review route handler and move domain decision to owning service. Transport-only call may be reclassified after inspection.',{provisional:true});
for(const x of report.crossFeatureInternalImports)add('import',x.from,x.line,'Dependência inadequada',x.to+'; type-only='+x.typeOnly,'Review public contract, avoid server imports in browser. Type-only contracts may be intentional.',{provisional:true});
for(const x of report.tokenCloneCandidates){const [a,b]=x;const fixture=a.file.startsWith('tests/')&&b.file.startsWith('tests/');add('clone',a.file,a.line,fixture?'Duplicidade necessária':'Defeito estrutural confirmado',b.file+':'+b.line+' exact token window','Compare full context and side effects; extract shared fixture only if isolation and assertions stay intact.',{otherOwner:owner(b.file),provisional:true});}
for(const x of report.cssDuplicateCandidates){const a=x[0];add('css',a.file,a.line,'Defeito estrutural confirmado',x.map(y=>y.file+':'+y.line+' '+y.selector).join(' | '),'Compare cascade/specificity/media contexts. Consolidate via shared tokens or retain with individual evidence.',{provisional:true});}
for(const file of report.unreachableCandidates)add('unreachable',file,1,'Código obsoleto','Not reachable in static graph','Check dynamic/framework references, type imports, old layouts and rollback before deletion.',{provisional:true});
for(const file of report.unreferencedCandidates)add('unreferenced',file,1,'Código obsoleto','No incoming static edge','Check dynamic callers, generated routes and compatibility before deletion.',{provisional:true});
for(const files of report.cycles)add('cycle',files[0],1,'Dependência inadequada',files.join(' -> '),'Break runtime cycle by public contracts, preserve initialization order.');
const out={tree:report.tree,notes:['Categories are triage proposals, not verified exploit/defect verdicts. Provisional rows require inspection.','Every exception requires an individual owner, reviewer, evidence and matching content hash; this file does not approve exceptions.','No code removed by scanner. Do not optimize line count at expense of readability.'],rows,counts:rows.reduce((a,r)=>(a[r.category]=(a[r.category]||0)+1,a),{})};
fs.writeFileSync(process.argv[3]||'eva-classification.json',JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({tree:out.tree,findings:rows.length,counts:out.counts,owners:rows.reduce((a,r)=>(a[r.owner]=(a[r.owner]||0)+1,a),{})}));
