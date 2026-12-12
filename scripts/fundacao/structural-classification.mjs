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
const reviews=JSON.parse(fs.readFileSync('docs/fundacao/eva/architecture-reviews.json','utf8'));
const hashes=new Map(report.files.map(f=>[f.file,f.sha256]));
const policy=JSON.parse(fs.readFileSync('docs/fundacao/eva/architecture-release-policy.json','utf8'));
if(policy.version!==1||policy.metricDisposition!=='maintenance_recommendation')throw Error('Structural disposition policy missing');
function metricReason(x){
 if(x.file.startsWith('tests/'))return {priority:'normal',reason:'Harness/fixture or assertion sequence; size and branches measure test setup and coverage, not runtime authority. Preserve scenario isolation and assertions; extract only demonstrated shared setup.'};
 if(x.file.startsWith('scripts/'))return {priority:'high',reason:'Build/verification tooling; metric identifies maintenance pressure, not a demonstrated bypass. Review error handling and artifact provenance; mandatory release and security gates remain authoritative.'};
 if(x.file.endsWith('.tsx'))return {priority:'normal',reason:'Presentation or interaction orchestration; branches may reflect rendering states, validation messages and conditional controls. Metric does not prove a security or business defect. Preserve approved responsive journeys; review cohesive components when maintained.'};
 if(/\.server\.[cm]?tsx?$|billing|commercial|payment|stock|auth|security|checkout|entitlement|oauth|host-routing|catalog-import/.test(x.file))return {priority:'high',reason:'Authority/validation/integration path: prioritize semantic maintenance review, preserve transaction and identity boundaries. Size/CC alone do not establish unsafe behavior; independent PostgreSQL, regression, Auth, Semgrep and recovery gates remain mandatory; any proven defect blocks release.'};
 return {priority:'normal',reason:'Shared helper or domain transform; metric flags branching/length, not a demonstrated duplicate or fault. Review cohesion, consumers and invariants before extracting.'};
}
function debt(x){const d=metricReason(x);return {disposition:'maintenance_recommendation',priority:d.priority,review:'metric triage; semantic review not claimed',reason:d.reason,ticket:policy.ticket,reviewBy:policy.reviewBy,evidenceSource:policy.evidence, fileSha256:hashes.get(x.file)}}

const exactReview=(kind,x)=>reviews.find(r=>r.kind===kind&&r.file===x.file&&r.sha256===hashes.get(x.file)&&r.reviewer&&r.reason&&r.ticket&&r.evidence&&r.expiresOn>=new Date().toISOString().slice(0,10)&&(kind!=='complexity'||(r.functionSha256===x.functionSha256&&r.line===x.line&&r.name===x.name)));
function add(kind,file,line,category,evidence,action,additional={}){rows.push({kind,file,line,owner:owner(file),category,evidence,action,review:'pending independent review',...additional})}
for(const x of report.oversized){
 const r=exactReview('size',x);
 add('size',x.file,1,r?'Construção legítima revisada':'Dívida técnica — tamanho',x.lines+' physical lines; '+x.sha256,r?r.reason:metricReason(x).reason,r?{review:r.reviewer,reviewEvidence:r.evidence}:debt(x));
}
for(const x of report.functions){
 const r=exactReview('complexity',x);
 add('function',x.file,x.line,r?'Construção legítima revisada':'Dívida técnica — complexidade',x.name+' lines='+x.lines+' CC='+x.complexity,r?r.reason:metricReason(x).reason,{functionSha256:x.functionSha256,fileSha256:hashes.get(x.file),...(r?{review:r.reviewer,reviewEvidence:r.evidence}:debt(x))});
}
for(const x of report.routeEffects)add('route',x.file,x.line,'Efeito em rota: candidato a revisão',x.call,'Review route handler and move domain decision to owning service. Transport-only call may be reclassified after inspection.',{provisional:true});
for(const x of report.crossFeatureInternalImports)add('import',x.from,x.line,'Dependência cruzada: candidato a revisão',x.to+'; type-only='+x.typeOnly,'Review public contract, avoid server imports in browser. Type-only contracts may be intentional.',{provisional:true});
for(const x of report.tokenCloneCandidates){const [a,b]=x;const fixture=a.file.startsWith('tests/')&&b.file.startsWith('tests/');add('clone',a.file,a.line,fixture?'Duplicidade de fixture: candidato a revisão':'Duplicidade: candidato a revisão',b.file+':'+b.line+' exact token window','Compare full context and side effects; extract shared fixture only if isolation and assertions stay intact.',{otherOwner:owner(b.file),provisional:true});}
for(const x of report.cssDuplicateCandidates){const a=x[0];add('css',a.file,a.line,'CSS: candidato a revisão',x.map(y=>y.file+':'+y.line+' '+y.selector).join(' | '),'Compare cascade/specificity/media contexts. Consolidate via shared tokens or retain with individual evidence.',{provisional:true});}
for(const file of report.unreachableCandidates)add('unreachable',file,1,'Alcance estático: candidato a revisão','Not reachable in static graph','Check dynamic/framework references, type imports, old layouts and rollback before deletion.',{provisional:true});
for(const file of report.unreferencedCandidates)add('unreferenced',file,1,'Referência estática: candidato a revisão','No incoming static edge','Check dynamic callers, generated routes and compatibility before deletion.',{provisional:true});
for(const files of report.cycles)add('cycle',files[0],1,'Dependência inadequada',files.join(' -> '),'Break runtime cycle by public contracts, preserve initialization order.');
for(const x of policy.criticalDefects)if(x.status!=='fixed'||!x.evidence)add('defect',x.file,x.line,'Defeito crítico bloqueador',x.reason,'Correct and revalidate before release.',{disposition:'blocking_defect',ticket:policy.ticket});
const out={tree:report.tree,policy:policy.decision,notes:['Only exact, current review records label reviewed legitimate findings; all provisional rows require inspection, not assumed defects.','Every semantic approval remains exact-hash. Unreviewed size/CC are explicitly maintenance recommendations, not semantic approvals. Any demonstrated critical defect blocks independent of size/CC.','No code removed by scanner. Do not optimize line count at expense of readability. Route, import, clone, CSS and reachability candidates remain diagnostic; metrics cannot establish semantic equivalence or dead code.'],rows,counts:rows.reduce((a,r)=>(a[r.category]=(a[r.category]||0)+1,a),{})};
fs.writeFileSync(process.argv[3]||'eva-classification.json',JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify({tree:out.tree,findings:rows.length,counts:out.counts,owners:rows.reduce((a,r)=>(a[r.owner]=(a[r.owner]||0)+1,a),{})}));
