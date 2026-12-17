import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,statSync,readdirSync,readFileSync} from "node:fs";
import {join,dirname,resolve,relative} from "node:path";
import ts from "typescript";

const root=resolve("src/features/storefront/layouts");
const walk=p=>readdirSync(p,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(p,e.name)):[join(p,e.name)]);
const paths=walk(root).filter(p=>/\.tsx?$/.test(p));
const owner=p=>relative(root,p).split(/[\\/]/)[0];
const edges=[];
for(const file of paths){
 const parsed=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
 const visit=node=>{
  let value;
  if((ts.isImportDeclaration(node)||ts.isExportDeclaration(node))&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier))value=node.moduleSpecifier.text;
  if(ts.isCallExpression(node)&&node.expression.kind===ts.SyntaxKind.ImportKeyword&&node.arguments.length===1&&ts.isStringLiteral(node.arguments[0]))value=node.arguments[0].text;
  if(value?.startsWith(".")||value?.startsWith("@/")){
   const target=value.startsWith("@/")?resolve("src",value.slice(2)):resolve(dirname(file),value);
   if(target.startsWith(root+"/")&&owner(file)!==owner(target))edges.push(relative(root,file).replaceAll("\\","/")+" -> "+relative(root,target).replaceAll("\\","/"));
  }
  ts.forEachChild(node,visit);
 };
 visit(parsed);
}
test("F02: zero direct imports between layouts, including type-only imports",()=>assert.deepEqual(edges,[]));
test("F02: existing layout styles have explicit independent scope boundaries",()=>{
 for(const path of ["classico/classico.css","classico/detail.css","segments/segments.css","vitrine2/home.css","vitrine2/detail.css"])
  {
   const ownerId=path.startsWith("segments/")?"colecoes":path.split("/")[0];
   assert.ok(readFileSync(join(root,path),"utf8").includes('@scope ([data-layout-boundary="'+ownerId+'"])'),path);
  }
});

test("F02: footer exports only its institutional component",()=>{
 const footer=resolve("src/features/storefront/shared/store-footer.tsx");
 const ast=ts.createSourceFile(footer,readFileSync(footer,"utf8"),ts.ScriptTarget.Latest,true);
 const exports=ast.statements.filter(node=>node.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)).map(node=>node.name?.getText(ast));
 assert.deepEqual(exports,["StoreFooter"]);
 for(const file of walk(resolve("src")).filter(p=>/\.tsx?$/.test(p))){
  const parsed=ts.createSourceFile(file,readFileSync(file,"utf8"),ts.ScriptTarget.Latest,true);
  for(const node of parsed.statements){
   if(!ts.isImportDeclaration(node)||!ts.isStringLiteral(node.moduleSpecifier)||!node.moduleSpecifier.text.endsWith("/store-footer"))continue;
   const bindings=node.importClause?.namedBindings;
   assert.ok(bindings&&ts.isNamedImports(bindings),file);
   for(const binding of bindings.elements)assert.equal((binding.propertyName??binding.name).text,"StoreFooter",file);
  }
 }
});

test("F02: layout CSS cannot import another layout stylesheet",()=>{
 for(const file of walk(root).filter(p=>p.endsWith(".css"))){
  const css=readFileSync(file,"utf8");
  for(const m of css.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)){
   const value=m[1];
   if(!value.startsWith(".")&&!value.startsWith("@/"))continue;
   const target=value.startsWith("@/")?resolve("src",value.slice(2)):resolve(dirname(file),value);
   if(target.startsWith(root+"/"))assert.equal(owner(target),owner(file),file+" imports "+target);
  }
 }
});
test("F02: storefront dispatcher dynamically loads each renderer; no eager layout imports",()=>{
 const source=readFileSync(resolve("src/features/storefront/storefront.tsx"),"utf8");
 const ast=ts.createSourceFile("storefront.tsx",source,ts.ScriptTarget.Latest,true);
 for(const node of ast.statements)if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier))
  assert.ok(!node.moduleSpecifier.text.includes("/layouts/"),node.moduleSpecifier.text);
 for(const path of ["classico/storefront","segments/storefront","vitrine2/home"])assert.ok(source.includes('import("./layouts/'+path+'")'),path);
});
test("F02: merchant table rules stop at storefront roots",()=>{
 const css=readFileSync(resolve("src/styles/merchant-tables.css"),"utf8");
 const removed=/\bmerchant-(?:heading|icon|back|feedback|filters|search|table(?:-wrap)?|product-name|status|categories|photo|sku|order|import)\b/;
 assert.doesNotMatch(css,removed,"Deleted administrative table rules must not return in shared CSS");
 const foundation=readFileSync(resolve("src/ui/primitives/data-list.css"),"utf8");
 assert.match(foundation,/\.ui-data-list\s*\{/);
 assert.match(foundation,/\.ui-data-row\s*\{/);
 assert.match(readFileSync(resolve("src/ui/island.tsx"),"utf8"),/attachShadow\(\{mode:"open"\}\)/);
 for(const file of walk(resolve("src/components/merchant")).filter(p=>/\.tsx?$/.test(p))){
  const source=readFileSync(file,"utf8");
  const ast=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  function visit(node){
   if(ts.isJsxAttribute(node)&&node.name.getText(ast)==="className"&&node.initializer&&ts.isStringLiteral(node.initializer)){
    for(const cls of node.initializer.text.split(/\s+/))assert.ok(!new RegExp("^"+removed.source.slice(2)).test(cls),file+": "+cls);
   }
   ts.forEachChild(node,visit);
  }
  visit(ast);
 }
});

const sourceRoot=resolve("src");
const footerEntry=resolve("src/features/storefront/shared/store-footer.tsx");
function resolveSource(file,spec){
 if(!spec.startsWith(".")&&!spec.startsWith("@/"))return null;
 const base=spec.startsWith("@/")?resolve("src",spec.slice(2)):resolve(dirname(file),spec);
 const candidate=[base,...[".ts",".tsx",".js",".jsx",".css"].map(ext=>base+ext),...["index.ts","index.tsx","index.js"].map(name=>join(base,name))].find(p=>existsSync(p)&&statSync(p).isFile());
 assert.ok(candidate,"Unresolved runtime dependency: "+relative(sourceRoot,file)+" -> "+spec);
 return candidate;
}
function inspectModule(file){
 const src=readFileSync(file,"utf8");
 if(file.endsWith(".css"))return {visual:true,imports:[...src.matchAll(/@import\s+(?:url\(\s*)?["']([^"']+)["']/g)].map(m=>m[1])};
 const parsed=ts.createSourceFile(file,src,ts.ScriptTarget.Latest,true);
 let visual=false;const imports=[];
 const visit=node=>{
  if(ts.isJsxElement(node)||ts.isJsxSelfClosingElement(node)||ts.isJsxFragment(node))visual=true;
  if(ts.isImportDeclaration(node)&&ts.isStringLiteral(node.moduleSpecifier)){
   const clause=node.importClause;
   const typesOnly=clause?.isTypeOnly||(!clause?.name&&clause?.namedBindings&&ts.isNamedImports(clause.namedBindings)&&clause.namedBindings.elements.length>0&&clause.namedBindings.elements.every(e=>e.isTypeOnly));
   if(!typesOnly)imports.push(node.moduleSpecifier.text);
  }
  if(ts.isExportDeclaration(node)&&node.moduleSpecifier&&ts.isStringLiteral(node.moduleSpecifier)&&!node.isTypeOnly&&!(node.exportClause&&ts.isNamedExports(node.exportClause)&&node.exportClause.elements.length>0&&node.exportClause.elements.every(e=>e.isTypeOnly)))imports.push(node.moduleSpecifier.text);
  if(ts.isCallExpression(node)){
   if(node.expression.kind===ts.SyntaxKind.ImportKeyword||node.expression.getText(parsed)==="require"){
    assert.ok(node.arguments.length===1&&ts.isStringLiteral(node.arguments[0]),"Non-auditable import: "+relative(sourceRoot,file));
    imports.push(node.arguments[0].text);
   }
   if(/(?:^|\.)(?:createElement|jsx|jsxs)$/.test(node.expression.getText(parsed))){
    const isSdkScript=node.expression.getText(parsed)==="document.createElement"&&node.arguments.length===1&&ts.isStringLiteral(node.arguments[0])&&node.arguments[0].text==="script";
    if(!isSdkScript)visual=true;
   }
  }
  ts.forEachChild(node,visit);
 };
 visit(parsed);
 return {visual,imports};
}
test("F02: complete transitive runtime dependency graph has no visual authority outside each layout except footer",()=>{
 const violations=[];
 for(const layout of ["classico","segments","vitrine2"]){
  const base=join(root,layout),visited=new Set();
  const visit=(file,chain)=>{
   if(visited.has(file))return;visited.add(file);
   if(file===footerEntry)return; // the one explicitly authorized institutional component
   const {visual,imports}=inspectModule(file);
   if(!file.startsWith(base+"/")&&(visual||file.startsWith(resolve("src/ui")+"/")||file.startsWith(root+"/")))violations.push([...chain,file].map(p=>relative(sourceRoot,p)).join(" -> "));
   for(const spec of imports){const next=resolveSource(file,spec);if(next)visit(next,[...chain,file]);}
  };
  for(const file of walk(base).filter(p=>/\.(?:tsx?|css)$/.test(p)))visit(file,[]);
 }
 assert.deepEqual(violations,[]);
});
test("F02: platform primitive and select styles cannot reach a layout or its dialog/portal",()=>{
 for(const path of ["src/styles.css","src/ui/vitrina/primitives.css","src/ui/vitrina/select.css"]){
  assert.ok(readFileSync(path,"utf8").includes("@scope (body) to ([data-layout-boundary], [data-layout-bag], [data-zoom-owner])"),path);
 }
});
test("F02: every layout owns bag, checkout, carousel, media, zoom and foundation",()=>{
 for(const layout of ["classico","segments","vitrine2"])for(const file of ["bag.tsx","bag.css","checkout-form.tsx","catalog-checkout.tsx","pix-checkout.tsx","card-brick.tsx","banner-carousel.tsx","media.tsx","photo-zoom.tsx","foundation.css"]){
  assert.ok(existsSync(join(root,layout,file)),layout+"/"+file);
 }
});

test("F02: public listing passes only data and callbacks, not a shared visual fragment",()=>{
 const contract=readFileSync(resolve("src/features/storefront/shared/use-public-catalog-listing.ts"),"utf8");
 assert.doesNotMatch(contract,/ReactNode|pagination\??:/);
 const route=readFileSync(resolve("src/routes/loja.$slug.tsx"),"utf8");
 assert.doesNotMatch(route,/pagination:\s*<>/);
 for(const p of ["classico/storefront.tsx","segments/storefront.tsx","vitrine2/home.tsx"]){
  const renderer=readFileSync(join(root,p),"utf8");
  assert.match(renderer,/Carregar mais produtos/);assert.match(renderer,/\.loadMore/);
 }
});
