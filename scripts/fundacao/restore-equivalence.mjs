// Fail-closed proof for the one observed PG17 dump deparse difference.
// No general regex removal of parentheses; literals and operators are preserved.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
export function conjunctionLeaves(expr){
 const tokens=expr.match(/'(?:[^']|'')*'|::|>=|<=|<>|!=|[A-Za-z_][A-Za-z_0-9]*|[0-9]+|[()=~<>+*/.-]/g)??[];
 // Verify token coverage including all non-space characters outside quoted strings.
 const withoutWhitespace=expr.replace(/'(?:[^']|'')*'|\s+/g,m=>m.startsWith("'")?m:'');
 assert.equal(tokens.join(''),withoutWhitespace,'unknown expression token');
 function split(ts){
  assert.ok(ts.length,'empty expression');
  function closesOuter(a){if(a[0]!=='('||a.at(-1)!==')')return false;let n=0;for(let i=0;i<a.length;i++){if(a[i]==='(')n++;if(a[i]===')')n--;if(n===0&&i<a.length-1)return false;assert.ok(n>=0)}return n===0}
  while(closesOuter(ts))ts=ts.slice(1,-1);
  let n=0,start=0,parts=[];
  for(let i=0;i<ts.length;i++){
   const t=ts[i];if(t==='(')n++;else if(t===')')n--;else if(t==='AND'&&n===0){parts.push(ts.slice(start,i));start=i+1;}assert.ok(n>=0);
  }
  assert.equal(n,0);if(parts.length){parts.push(ts.slice(start));return parts.flatMap(split);}
  // Only the exact expected pure, strict predicates qualify. Changing a bound,
  // regex, cast, function, variable, negation or boolean operator fails.
  assert.ok(!ts.some(t=>['AND','OR','NOT'].includes(t)),'non-conjunctive predicate');
  return [ts];
 }
 return split(tokens);
}
const expected=["length(hostname)>=5","length(hostname)<=253","hostname=lower(hostname)","hostname~'^(www|loja)\\.[a-z0-9][a-z0-9.-]+[a-z0-9]$'::text"].flatMap(conjunctionLeaves);
export function proveHostnameExpressions(a,b){
 const before=conjunctionLeaves(a),after=conjunctionLeaves(b);
 assert.deepEqual(before,expected,'before expression is not the expected strict check');
 assert.deepEqual(after,expected,'after expression is not the expected strict check');
 return before;
}
function table(file){const rows=readFileSync(file,'utf8').trim().split('\n').filter(Boolean).map(l=>l.split('|'));const m=new Map(rows.map(r=>[r.slice(0,-2).join('|'),r.slice(-2)]));assert.equal(m.size,rows.length);return m}
function compareRows(a,b,allowed){
 assert.equal(a.size,b.size);let diffs=[];
 for(const [key,old] of a){const next=b.get(key);assert.ok(next,'missing '+key);assert.equal(old[0],next[0],'object count changed '+key);if(old[1]!==next[1])diffs.push(key)}
 assert.deepEqual(diffs,[allowed],'unexpected fingerprint differences');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [dir]=process.argv.slice(2);assert.ok(dir);
 const read=name=>readFileSync(dir+'/'+name,'utf8').trim();
 const predicates=proveHostnameExpressions(read('eva_fixture.expr'),read('eva_restore.expr'));
 assert.equal(read('eva_fixture.constraint-meta'),read('eva_restore.constraint-meta'),'constraint metadata/dependencies/collation differ');
 assert.equal(read('eva_fixture.hostcases'),read('eva_restore.hostcases'),'behavior differs');
 compareRows(table(dir+'/objects.predump'),table(dir+'/objects.after'),'constraint|public|store_custom_domains.store_custom_domains_hostname_check');
 compareRows(table(dir+'/schema.predump'),table(dir+'/schema.after'),'constraint|public');
 console.log(JSON.stringify({proof:'four identical ordered conjunction leaves; associative AND only; metadata, dependencies, type, collation and case matrix equal; every other fingerprint equal',predicates}));
}
