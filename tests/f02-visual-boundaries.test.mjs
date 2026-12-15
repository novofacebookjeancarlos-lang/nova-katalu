import test from "node:test";
import assert from "node:assert/strict";
import {readdirSync,readFileSync} from "node:fs";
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
 assert.ok(css.includes('@scope ([class~="katalu-admin"]) to ([data-storefront])'));
});
