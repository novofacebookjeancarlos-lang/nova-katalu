import fs from 'node:fs';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
const dir=process.argv[2]||'eva-semgrep';
const reports=fs.readdirSync(dir).filter(x=>/^(local|owasp|javascript|typescript|nodejs|secrets)\.json$/.test(x));
if(reports.length!==6)throw Error('incomplete scanner evidence');
const rows=[],errors=[];
for(const file of reports){
 const r=JSON.parse(fs.readFileSync(dir+'/'+file,'utf8')),ruleset=file.replace('.json','');
 for(const f of r.findings){
  const source=fs.readFileSync(f.path,'utf8'),lines=source.split('\n'),line=lines[f.line-1]||'';
  const before=lines.slice(0,f.line).join('\n');
  let status='review required',reason='Review full call chain and boundary; no exception approved',owner='EVA/coordinator';
  if(f.rule==='eva.sql-security-definer-review'){
   const declarations=[...before.matchAll(/(?:create\s+(?:or\s+replace\s+)?function)\s+([\w.]+)\s*\(/gi)];
   const decl=declarations.at(-1);reason='Historical privileged declaration '+(decl?.[1]||'unresolved')+'; verify effective signature, grants, caller identity and isolation in current PG17, not only historical text.';
   status='privileged declaration; behavior review required';
   if(/billing|asaas|topup|personalized|upgrades/.test(f.path))owner='Roberto/Adão; EVA verifies grants';
   else if(/stock|order|checkout|commerce|shipping|mercado/.test(f.path))owner='Felipe; EVA verifies grants';
  }else if(f.rule==='eva.worker-public-cache'){
   status='confirmed cache risk';reason='Long public cache can retain unpublished/suspended media; verify all consumers before changing preview contract.';owner=f.path.includes('merchant-ai')||f.path.includes('bulk-ai')?'Roberto':'Felipe/EVA media security';
  }else if(f.rule.includes('insecure-request')&&/^scripts\/fundacao\/(auth-local\.test|visual-.*)\.mjs$/.test(f.path)){
   status='contextual false positive candidate';reason='HTTP endpoint belongs to isolated test harness: internal Docker hostname or loopback only, no production credentials. Independent review still required.';
  }else if(f.rule==='eva.sensitive-logging'&&f.path==='scripts/fundacao/auth-local.test.mjs'&&/console\.log\(['"]GoTrue/.test(line)&&!/(access_token|refresh_token|secret|password\s*\+|token\s*\+)/.test(line)){
   status='literal test status; false positive candidate';reason='Synthetic test status string; no credential value logged. Verify complete expression.';
  }else if(f.rule==='eva.sensitive-logging'&&f.path.endsWith('bling-api.server.ts')&&/console\.warn\(["']Bling access token could not be decrypted/.test(line)){
   status='literal warning; false positive candidate';reason='Fixed message, not decrypted credential.';
  }else if(f.rule==='eva.file-execution'&&f.path.startsWith('scripts/fundacao/')){
   status='local artifact tooling; review required';reason='Inspect argv, output path and sandbox; not a production execution sink by file name alone.';
  }else if(f.path.startsWith('.github/workflows/felipe'))owner='Felipe';
  rows.push({...f,ruleset,status,reason,owner,contentSha256:crypto.createHash('sha256').update(source).digest('hex')});
 }
 for(const e of r.errors)errors.push({...e,ruleset});
}
const tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();
fs.writeFileSync(dir+'/review.json',JSON.stringify({tree,rows,errors,gate:'No automatic exceptions; original scan exit retained'},null,2));
console.log(JSON.stringify({tree,findings:rows.length,errors:errors.length,counts:rows.reduce((a,x)=>(a[x.status]=(a[x.status]||0)+1,a),{})}));
