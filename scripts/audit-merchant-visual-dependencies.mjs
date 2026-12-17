import {execFileSync} from "node:child_process";
import {mkdirSync,writeFileSync,realpathSync} from "node:fs";
import postcss from "postcss";
import {join,resolve} from "node:path";
import {gitInventory,keys} from "./visual-legacy-inventory.mjs";
import {partition} from "./visual-foundation-partition.mjs";
import {compareInventories,ANCHOR} from "./check-visual-legacy-ratchet.mjs";
import {validateFoundation} from "./check-ui-foundation.mjs";
import {isFoundationPath} from "./visual-foundation-scope.mjs";

const [base,head,requestedOut]=process.argv.slice(2);
const out=resolve("artifacts/merchant-legacy");
if(resolve(requestedOut??"")!==out)throw Error("Output must be the dedicated merchant audit artifact directory");
if(![base,head].every(s=>/^[a-f0-9]{40}$/.test(s??""))||!out)throw Error("Expected base, head and report directory");
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:128*1024*1024}).trimEnd();
const a=gitInventory(ANCHOR), b=gitInventory(base), h=gitInventory(head);
const before=partition(b), after=partition(h);
const identity=v=>[v.scope,v.path,v.key,v.source??""].join("|");
const inherited=compareInventories(a,before).violations.filter(v=>v.scope==="total"||v.scope==="category");
const historicalNow=compareInventories(a,after).violations.filter(v=>v.scope==="total"||v.scope==="category");
const byIdentity=new Map(inherited.map(v=>[identity(v),v]));
const anchorUnchanged=historicalNow.filter(v=>byIdentity.has(identity(v))&&v.after<=byIdentity.get(identity(v)).after);
const anchorIncreased=historicalNow.filter(v=>!byIdentity.has(identity(v))||v.after>byIdentity.get(identity(v)).after);
const basePolicy=validateFoundation(base).errors,headPolicy=validateFoundation(head).errors;
const delta=compareInventories(before,after);
const legacyPath=p=>p.startsWith("src/ui/vitrina/")||p.endsWith(".css")&&!isFoundationPath(p)&&!p.startsWith("src/ui/screens/");
const entries=["src/routes/painel.tsx","src/components/merchant.tsx"];
function graph(snapshot){
 const visited=new Map(),todo=entries.map(p=>[p,[p]]),legacy=[],tokens=[],classes=[],unresolved=[],external=[];
 while(todo.length){
  const [p,chain]=todo.shift();if(visited.has(p))continue;
  visited.set(p,chain);
  const row=snapshot.files[p];if(!row?.details)continue;
  if(legacyPath(p))legacy.push({path:p,chain});
  const oldTokens=[...new Set(row.details.tokenUses.filter(t=>t.startsWith("--vt-")))];
  if(oldTokens.length)tokens.push({path:p,chain,tokens:oldTokens});
  if(row.metrics.legacyClassReferences)classes.push({path:p,chain,count:row.metrics.legacyClassReferences});
  for(const edge of row.details.resolvedImports){
   if(edge.target&&edge.target.startsWith("src/"))todo.push([edge.target,[...chain,edge.target]]);
   else if(!edge.target&&/^(?:\.|@\/)/.test(edge.specifier))unresolved.push({path:p,specifier:edge.specifier});
   else if(/^tailwindcss(?:\/|$)/.test(edge.specifier))external.push({path:p,specifier:edge.specifier});
  }
 }
 return {reachable:visited.size,legacy,tokens,classes,unresolved,external};
}
// Independent boundary check: public renderer CSS can be reached only through
// the two rendering edges of the actual preview. The type sheet is font-only.
const preview="src/components/merchant/storefront-preview.tsx";
const picker="src/components/merchant/storefront-type-picker.tsx";
const font="src/features/storefront/shared/type.css";
const publicRenderers=new Set(["src/features/storefront/storefront.tsx","src/features/storefront/shared/bag.tsx"]);
const publicCss=new Set([
 ...["classico","segments","vitrine2"].flatMap(layout=>["builder","foundation","bag","banner-carousel","floating-contact","media","controls","photo-zoom"].map(name=>"src/features/storefront/layouts/"+layout+"/"+name+".css")),
 ...["classico/classico","classico/detail","classico/multi-variant","segments/segments","segments/multi-variant","vitrine2/detail","vitrine2/home"].map(name=>"src/features/storefront/layouts/"+name+".css"),
 "src/features/storefront/shared/store-footer.css","src/features/storefront/shared/subcategory-navigation.css"
]);
function boundary(snapshot,ref){
 const todo=entries.map(p=>({p,mode:"panel",chain:[p]})),seen=new Set(),violations=[],publicDependencies=new Set(),fontConsumers=new Set();
 while(todo.length){
  const {p,mode,chain}=todo.shift(),key=mode+":"+p;
  if(seen.has(key))continue;seen.add(key);
  const row=snapshot.files[p];if(!row?.details)continue;
  if(p===font){if(mode!=="font"&&mode!=="preview")violations.push({p,mode,chain,reason:"font CSS outside authorized use"});continue;}
  if(legacyPath(p)){
   if(mode==="preview"&&publicCss.has(p))publicDependencies.add(p);
   else violations.push({p,mode,chain,reason:"legacy CSS/component outside approved preview"});
  }
  if(mode==="panel"&&row.details.tokenUses.some(t=>t.startsWith("--vt-")))violations.push({p,chain,reason:"legacy token in panel"});
  for(const e of row.details.resolvedImports){
   if(!e.target){if(/^(?:\.|@\/)/.test(e.specifier))violations.push({p,chain,reason:"unresolved local import "+e.specifier});if(/^tailwindcss(?:\/|$)/.test(e.specifier))violations.push({p,chain,reason:"Tailwind dependency"});continue;}
   if(!e.target.startsWith("src/"))continue;
   let next=mode;
   if(p===preview&&publicRenderers.has(e.target))next="preview";
   if(p===picker&&e.target===font){next="font";fontConsumers.add(p);}
   if(mode==="preview"&&e.target===font)fontConsumers.add(p);
   todo.push({p:e.target,mode:next,chain:[...chain,e.target]});
  }
 }
 const body=git("show",ref+":"+font);
 const css=postcss.parse(body,{from:font});
 for(const node of css.nodes){
  if(node.type==="comment")continue;
  if(node.type==="atrule"&&node.name==="font-face")continue;
  if(node.type==="atrule"&&node.name==="import"&&/^url\("https:\/\/fonts\.googleapis\.com\/css2\?/.test(node.params))continue;
  violations.push({p:font,reason:"font sheet contains non-font rule",rule:node.toString().slice(0,200)});
 }
 return {publicDependencies:[...publicDependencies].sort(),fontConsumers:[...fontConsumers].sort(),violations};
}
const boundariesBefore=boundary(b,base),boundariesAfter=boundary(h,head);

const gb=graph(b),gh=graph(h);
const byPath=new Set(gb.legacy.map(x=>x.path)),newLegacy=gh.legacy.filter(x=>!byPath.has(x.path));
const introducedPolicy=headPolicy.filter(e=>!basePolicy.includes(e));
const removedCss=Object.keys(b.files).filter(p=>p.endsWith(".css")&&!h.files[p]).map(path=>{
 const row=b.files[path],names=new Set(row.details.classes);
 const references=[];
 for(const [consumer,data] of Object.entries(h.files)){
  if(!consumer.startsWith("src/")||!data.details||consumer.endsWith(".css"))continue;
  const overlap=data.details.classes.filter(c=>names.has(c));
  if(overlap.length)references.push({consumer,classes:overlap});
 }
 return {path,bytes:row.metrics.cssBytes,rules:row.metrics.cssRules,selectorReferences:references,importers:h.files[path]?.importers??[]};
});
const allowed=new Set(["0px","4px","8px","12px","16px","24px","32px","44px","48px"]);
function offscale(snapshot,ref){
 return Object.keys(snapshot.files).filter(p=>p.startsWith("src/")&&p.endsWith(".css")&&!isFoundationPath(p)).map(path=>{
  const css=git("show",ref+":"+path);
  const hits=[...css.matchAll(/\b(margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|gap|row-gap|column-gap|font-size|border-radius(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g)].flatMap(m=>[...m[2].matchAll(/(?:\d*\.?\d+)(?:px|rem)\b/g)].filter(n=>!allowed.has(n[0])).map(n=>({declaration:m[0],value:n[0]})));
  return {path,count:hits.length,hits};
 }).filter(x=>x.count);
}
const spacingBefore=offscale(b,base),spacingAfter=offscale(h,head);
const report={base,head,totals:{before:before.total,after:after.total,delta:Object.fromEntries(keys.map(k=>[k,after.total[k]-before.total[k]]))},baselineAnchorViolations:inherited,anchorUnchanged,anchorIncreased,prViolations:delta.violations,basePolicy,headPolicy,introducedPolicy,dependencyGraph:{before:gb,after:gh,newLegacy},boundaries:{before:boundariesBefore,after:boundariesAfter},removedCss,offscale:{before:spacingBefore,after:spacingAfter,limit:JSON.parse(git("show",base+":docs/ui-css-budget.json")).totals.offscale}};
mkdirSync(out,{recursive:true});
if(realpathSync(out)!==out)throw Error("Artifact directory must not resolve through a symlink");
writeFileSync(join(out,"merchant-dependency-classification.json"),JSON.stringify(report,null,2)+"\n",{flag:"wx"});
console.log("MERCHANT_DEPENDENCY_CLASSIFICATION",JSON.stringify({base,head,totals:report.totals,anchorUnchanged:anchorUnchanged.length,anchorIncreased:anchorIncreased.length,prViolations:delta.violations,basePolicy,headPolicy,introducedPolicy,reachableBefore:gb.reachable,reachableAfter:gh.reachable,legacyBefore:gb.legacy.length,legacyAfter:gh.legacy.length,newLegacy,removedCss,offscaleBefore:spacingBefore.reduce((sum,x)=>sum+x.count,0),offscaleAfter:spacingAfter.reduce((sum,x)=>sum+x.count,0)}));
// Additive guard, never substitutes for the official gates. Every surviving
// dependency remains visible in the report; a newly reachable legacy file fails.
console.log("MERCHANT_PREVIEW_BOUNDARIES",JSON.stringify(boundariesAfter));
if(newLegacy.length||introducedPolicy.length||boundariesAfter.violations.length)process.exitCode=1;
