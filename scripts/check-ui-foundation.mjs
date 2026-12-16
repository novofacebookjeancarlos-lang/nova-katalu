import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {resolve,posix} from "node:path";
import {fileURLToPath} from "node:url";
import postcss from "postcss";
import ts from "typescript";
import {foundationPaths,isFoundationPath,foundationOrder,foundationBase} from "./visual-foundation-scope.mjs";
const git=(...args)=>execFileSync("git",args,{encoding:"utf8",maxBuffer:128*1024*1024});
const token=/--ui-[a-z0-9-]+/g;
const legacy=/(?:--(?:vt|shop)-|(?:^|[\s"'(.])(?:vt|ka|kd|kt|km|kl|kat|ss|vs|first|commercial|merchant|appearance|orders)-[a-z])/;
const allowedPackages=new Set(["react","react-dom","lucide-react"]);
const tokensPath="src/ui/tokens.css";
const approvedBreakpoints=new Set(["768","1024","1440"]);
const cssPaths=foundationPaths.filter(p=>p.endsWith(".css"));
const sourcePaths=foundationPaths.filter(p=>/\.(?:tsx|ts)$/.test(p));
const inLayer=(n,name)=>{for(let p=n.parent;p;p=p.parent)if(p.type==="atrule"&&p.name==="layer"&&p.params===name)return true;return false;};
function layerFor(path){return path===tokensPath?"tokens":path==="src/ui/reset.css"?"reset":path.startsWith("src/ui/primitives/")?"primitives":path.startsWith("src/ui/patterns/")?"patterns":"screens";}
function localTarget(path,spec,files){
  if(!spec.startsWith("."))return null;
  const bare=spec.split("?")[0],target=posix.normalize(posix.join(posix.dirname(path),bare));
  return [target,target+".ts",target+".tsx",target+"/index.ts"].find(p=>files.has(p))||null;
}
function splitSelectors(text){
  let depth=0,start=0,quote="",parts=[];
  for(let i=0;i<text.length;i++){
    const c=text[i];if(quote){if(c===quote&&text[i-1]!=="\\")quote="";continue;}
    if(c==='"'||c==="'"){quote=c;continue;}
    if(c==="("||c==="[")depth++;if(c===")"||c==="]")depth--;
    if(c===","&&depth===0){parts.push(text.slice(start,i).trim());start=i+1;}
  }
  parts.push(text.slice(start).trim());return parts;
}
function checkSelector(selector,layer,fail){
  if(/#[\w-]+|[>+~]|:nth-|:has\(|:is\([^)]*[>+~]/.test(selector))fail("prohibited selector: "+selector);
  if(layer==="reset"){if(!selector.startsWith(".ui-root")&&selector!==":host"&&selector!==".ui-sr-only")fail("reset escaped island: "+selector);return;}
  if(layer==="tokens"){if(selector!==".ui-root")fail("tokens outside island");return;}
  const clean=selector.replace(/\[[^\]]+\]/g,"").replace(/::?[\w-]+(?:\([^)]*\))?/g,"");
  const compounds=clean.trim().split(/\s+/);
  if(compounds.length>2||compounds.some(s=>!s||!/^(?:\.[\w-]+)+$/.test(s)))fail("element or structural selector: "+selector);
  const prefix=layer==="primitives"?"ui-":layer==="patterns"?"pt-":"sc-";
  if(!selector.startsWith("."+prefix))fail("selector namespace: "+selector);
  for(const c of clean.matchAll(/\.([\w-]+)/g))if(!c[1].startsWith(prefix))fail("cross-authority selector: "+selector);
}
function checkValue(prop,value,decl,known,layer,fail){
  if(decl.important)fail("!important");
  if(legacy.test(value))fail("legacy token reference: "+value);
  if(prop.startsWith("--")){if(layer!=="tokens"||!/^--ui-[a-z0-9-]+$/.test(prop))fail("token outside authority: "+prop);return;}
  if(layer==="tokens")fail("non-token declaration in tokens.css");
  for(const name of value.matchAll(token))if(!known.has(name[0]))fail("undefined token "+name[0]);
  if(/var\(\s*--(?!ui-)/.test(value))fail("foreign token reference");
  const rest=value.replace(/var\(\s*--ui-[\w-]+\s*\)/g,"").replace(/env\(safe-area-inset-(?:top|bottom|left|right),\s*0(?:px)?\)/g,"0").trim();
  if(/#[0-9a-f]{3,8}\b|(?:rgba?|hsla?|hwb|oklch|oklab|lch|lab|color-mix|color|linear-gradient|radial-gradient)\s*\(/i.test(rest))fail("literal color: "+value);
  for(const m of rest.matchAll(/(?<![\w-])(?:\d*\.\d+|\d+)(?:px|r?em|ch|ex|pt|pc|cm|mm|in|[dls]?v[wh]|vmin|vmax|ms|s|%|deg|turn|fr)\b|(?<![\w-])(?:\d*\.\d+|\d+)%/gi)){
    if(!["0px","0s","0ms","100%","100dvh"].includes(m[0])&&!(/^grid-/.test(prop)&&/^[1-9]\d*fr$/.test(m[0])))fail("literal visual value: "+value);
  }
  if(prop!=="border-collapse"&&/^(?:color|background(?:-color)?|border(?:-[\w-]+)?|outline(?:-[\w-]+)?|fill|stroke|accent-color|box-shadow|text-shadow)$/.test(prop)){
    const words=rest.replace(/\b(?:solid|dashed|dotted|double|none|transparent|currentColor|inherit|initial|unset|auto)\b/gi,"").replace(/(?:^|\s)0(?:px)?(?=$|\s)/g,"").replace(/\s/g,"");
    if(words)fail("unapproved color/appearance literal: "+prop+": "+value);
  }
  if(/^(?:font-(?:family|size|weight)|line-height|letter-spacing|z-index)$/.test(prop)&&rest&&!/^(?:inherit|initial|normal|auto|0)$/.test(rest))fail("literal typography/layer: "+value);
  if(layer==="screens"&&!/^(?:display|position|inset(?:-[\w-]+)?|z-index|grid(?:-[\w-]+)?|flex(?:-[\w-]+)?|gap|row-gap|column-gap|align-[\w-]+|justify-[\w-]+|(?:min-|max-)?(?:inline|block)-size|(?:min-|max-)?(?:width|height)|margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|overflow(?:-[xy])?|order)$/.test(prop))fail("appearance in screen: "+prop);
}
export function lintCss(path,body,known=new Set()){
  const errors=[],fail=s=>errors.push(path+": "+s);
  let root;try{root=postcss.parse(body,{from:path});}catch(e){return [path+": invalid CSS "+e.message];}
  const layer=layerFor(path);
  if(path==="src/ui/foundation.css"){
    const order=root.nodes.filter(n=>n.type==="atrule"&&n.name==="layer");
    if(order.length!==1||order[0].nodes||order[0].params!==foundationOrder)fail("layer order");
    for(const n of root.nodes)if(n.type!=="comment"&&!(n.type==="atrule"&&["layer","import"].includes(n.name)))fail("global entry must only import");
    const expected=cssPaths.filter(p=>p.startsWith("src/ui/")&&p!==path).sort();
    const imports=root.nodes.filter(n=>n.type==="atrule"&&n.name==="import").map(n=>localTarget(path,n.params.replace(/^["']|["']$/g,""),new Set(cssPaths))).sort();
    if(JSON.stringify(imports)!==JSON.stringify(expected))fail("foundation import graph differs");
    return errors;
  }
  const budget=layer==="screens"?60:120;if(layer!=="tokens"&&body.trimEnd().split("\n").length>budget)fail("CSS line budget "+budget);
  for(const n of root.nodes)if(n.type!=="comment"&&!(n.type==="atrule"&&n.name==="layer"&&n.params===layer&&n.nodes))fail("CSS outside authorized layer");
  root.walkAtRules(a=>{
    if(a.name==="layer"){if(a.parent!==root||a.params!==layer)fail("unexpected layer "+a.params);}
    else if(a.name==="media"){const m=a.params.match(/^\(min-width:\s*(\d+)px\)$/);if(a.params!=="(prefers-reduced-motion: reduce)"&&(!m||!approvedBreakpoints.has(m[1])))fail("nonstandard breakpoint "+a.params);}
    else if(a.name==="keyframes"){if(layer!=="primitives"||!a.params.startsWith("ui-"))fail("keyframes outside namespace");}
    else fail("unauthorized at-rule "+a.name);
  });
  root.walkRules(r=>{
    if(r.parent?.type==="atrule"&&r.parent.name==="keyframes")return;
    if(!inLayer(r,layer))fail("unlayered rule "+r.selector);
    for(const s of splitSelectors(r.selector))checkSelector(s,layer,fail);
  });
  root.walkDecls(d=>checkValue(d.prop,d.value,d,known,layer,fail));
  return errors;
}
function color(hex){if(!/^#[0-9a-f]{6}$/i.test(hex))throw Error("invalid palette color "+hex);return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);}
function luminance(hex){return color(hex).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);}
export function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const pairs=[
 ["text","surface",4.5],["text","canvas",4.5],["text","surface-alt",4.5],["muted","surface",4.5],["muted","canvas",4.5],["muted","surface-alt",4.5],["on-brand","brand",4.5],["on-brand","brand-hover",4.5],["brand","brand-soft",4.5],["on-danger","danger",4.5],["on-danger","danger-hover",4.5],["success","success-bg",4.5],["warning","warning-bg",4.5],["danger","danger-bg",4.5],["info","info-bg",4.5],["disabled-text","disabled-bg",4.5],["control-border","surface",3],["control-border","canvas",3],["focus","surface",3],["focus","canvas",3],["text","selection",4.5]
];
export function lintPalette(body){
  const root=postcss.parse(body),values=new Map(),errors=[],results=[];
  root.walkDecls(d=>{if(values.has(d.prop))errors.push("duplicate token "+d.prop);values.set(d.prop,d.value);});
  for(const [a,b,minimum] of pairs){
    try{const ratio=contrast(values.get("--ui-color-"+a),values.get("--ui-color-"+b));results.push({foreground:a,background:b,ratio,minimum});if(ratio<minimum)errors.push("contrast "+a+"/"+b+" "+ratio.toFixed(2));}catch(e){errors.push(String(e.message));}
  }
  for(const [key,value] of [["tablet","768px"],["desktop","1024px"],["wide","1440px"]])if(values.get("--ui-breakpoint-"+key)!==value)errors.push("breakpoint "+key);
  if(values.get("--ui-touch")!=="44px")errors.push("touch token must be 44px");
  return {errors,results,known:new Set(values.keys())};
}
export function lintSource(path,body,allPaths=new Set(foundationPaths)){
  const errors=[],fail=s=>errors.push(path+": "+s),source=ts.createSourceFile(path,body,ts.ScriptTarget.Latest,true);
  const exports=[];
  function visit(n){
    if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier)){
      const spec=n.moduleSpecifier.text,target=localTarget(path,spec,allPaths);
      const fixture=path==="tests/fixtures/ui-foundation.tsx";
      if(!allowedPackages.has(spec)&&!target&&!(fixture&&spec==="../../src/styles.css")&&!(fixture&&spec==="react-dom/client"))fail("unauthorized dependency "+spec);
    }
    if(ts.isJsxAttribute(n)&&n.name.getText(source)==="style")fail("inline style");
    if(ts.isJsxAttribute(n)&&n.name.getText(source)==="className"){
      const value=n.initializer?.getText(source)||"";
      if(legacy.test(value))fail("legacy class");
      if(n.initializer&&ts.isStringLiteral(n.initializer)&&n.initializer.text.split(/\s+/).some(c=>c&&!/^(?:ui|pt|sc)-/.test(c)))fail("nonofficial class");
    }
    if(ts.isStringLiteral(n)&&/#[0-9a-f]{3,8}\b|(?:rgba?|hsla?)\(/i.test(n.text))fail("literal color in source");
    if((ts.isJsxOpeningElement(n)||ts.isJsxSelfClosingElement(n))&&n.tagName.getText(source)==="style"&&path!=="tests/fixtures/ui-foundation.tsx")fail("embedded CSS");
    if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||n.expression.getText(source)==="require"))fail("dynamic visual dependency");
    if(ts.isFunctionDeclaration(n)&&n.name&&n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))exports.push(n.name.text);
    if(ts.isVariableStatement(n)&&n.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword))for(const d of n.declarationList.declarations)if(ts.isIdentifier(d.name))exports.push(d.name.text);
    ts.forEachChild(n,visit);
  }visit(source);return {errors,exports};
}
export function validateFoundation(ref,anchor=foundationBase){
  const tracked=git("ls-tree","-rz","--name-only",ref).split("\0").filter(Boolean),set=new Set(tracked);
  const old=new Set(git("ls-tree","-rz","--name-only",anchor).split("\0").filter(Boolean));
  const errors=[],read=p=>git("show",ref+":"+p);
  for(const path of foundationPaths){if(!set.has(path))errors.push("missing approved source "+path);if(old.has(path))errors.push("legacy source cannot be excluded "+path);}
  for(const p of tracked)if(p.startsWith("src/ui/")&&!p.startsWith("src/ui/vitrina/")&&!isFoundationPath(p))errors.push("unapproved new-system file "+p);
  for(const p of ["package.json","package-lock.json"])if(read(p)!==git("show",anchor+":"+p))errors.push("dependency change "+p);
  if(errors.length)return {errors,pairs:[]};
  const palette=lintPalette(read(tokensPath));errors.push(...palette.errors);
  const owners=new Map(),classes=new Map();
  for(const p of cssPaths){
    const body=read(p);errors.push(...lintCss(p,body,palette.known));
    if(p===tokensPath||p==="src/ui/reset.css"||p==="src/ui/foundation.css")continue;
    postcss.parse(body).walkRules(r=>{for(const s of splitSelectors(r.selector)){const first=s.match(/^\.(?:ui|pt|sc)-[\w-]+/)?.[0];if(!first)continue;if(classes.has(first)&&classes.get(first)!==p)errors.push("duplicate CSS owner "+first);else classes.set(first,p);}});
  }
  for(const p of sourcePaths){
    const result=lintSource(p,read(p));errors.push(...result.errors);
    if(!p.startsWith("src/ui/"))continue;
    for(const name of result.exports){if(owners.has(name))errors.push("duplicate component "+name);else owners.set(name,p);}
  }
  return {errors,pairs:palette.results,approvedPaths:foundationPaths,componentOwners:Object.fromEntries(owners)};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{const ref=git("rev-parse","HEAD").trim(),report=validateFoundation(ref);console.log("FOUNDATION_STATIC",JSON.stringify(report));if(report.errors.length)process.exitCode=1;}catch(e){console.error(e);process.exitCode=1;}
}
