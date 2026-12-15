const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const {createRequire}=require("node:module");
const {compileFunction}=require("node:vm");
const {execFileSync}=require("node:child_process");
const ts=require("typescript");
const {createElement}=require("react");
const {renderToString}=require("react-dom/server");
const axe=require("axe-core");

const baseline="464fd5384513aebce08e84f2806fac30ba71106f";
const primitivePath="src/ui/vitrina/primitives.tsx";
const fixturePath="tests/fixtures/field-accessibility-harness.tsx";

// Compile only these two real TSX modules on the Node server, using the project's
// TypeScript and React. The browser bundle has no development-only source inspector;
// styles are still loaded unmodified from the application's own Vite server.
function loadTsx(filename,source,overrides={}){
 const absolute=path.resolve(filename),localRequire=createRequire(absolute);
 const output=ts.transpileModule(source,{fileName:absolute,reportDiagnostics:true,
  compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}});
 assert.deepEqual((output.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error),[]);
 const mod={exports:{}};
 const requireSource=specifier=>Object.hasOwn(overrides,specifier)?overrides[specifier]:localRequire(specifier);
 compileFunction(output.outputText,["exports","require","module","__filename","__dirname"],{filename:absolute})
  (mod.exports,requireSource,mod,absolute,path.dirname(absolute));
 return mod.exports;
}
function renderFieldFixture(old){
 const source=old?execFileSync("git",["show",baseline+":"+primitivePath],{encoding:"utf8"}):fs.readFileSync(primitivePath,"utf8");
 const primitive=loadTsx(primitivePath,source);
 const {Harness}=loadTsx(fixturePath,fs.readFileSync(fixturePath,"utf8"),{
  "../../src/ui/vitrina/primitives":primitive,
 });
 return renderToString(createElement(Harness),{identifierPrefix:"field-"});
}
let clientBundlePromise;
function clientBundle(){
 // Compile the real fixture and Field with Vite in development React mode,
 // without the app's devtools source-locator transform. Both sides use the
 // same JSX semantics; neither receives inspector-only data-tsd-source attrs.
 // This does not filter hydration warnings or patch the server DOM.
 return clientBundlePromise??=(async()=>{
  const {build}=await import("vite");
  const result=await build({
   configFile:false,mode:"development",logLevel:"warn",
   define:{"process.env.NODE_ENV":JSON.stringify("development")},
   build:{write:false,minify:false,lib:{entry:path.resolve(fixturePath),formats:["es"],fileName:"field"},
    rollupOptions:{output:{inlineDynamicImports:true}}},
  });
  const outputs=(Array.isArray(result)?result:[result]).flatMap(item=>item.output);
  const chunks=outputs.filter(item=>item.type==="chunk");
  assert.equal(chunks.length,1,"Field client fixture must be self-contained");
  assert.deepEqual(chunks[0].imports,[]);
  assert.deepEqual(chunks[0].dynamicImports,[]);
  return chunks[0].code;
 })();
}
function fixtureHtml(markup){
 return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Field</title></head><body><div id="root">${markup}</div>
 <script>
 window.fieldServerNodes=[...document.querySelectorAll("#root [id]")];
 window.fieldServerIds=window.fieldServerNodes.map(el=>el.id);
 window.fieldHydrationErrors=[];
 </script><script type="module">
 import "/src/styles.css";
 import {mount} from "/__field_fixture.js";
 window.startFieldHydration=()=>mount(error=>window.fieldHydrationErrors.push(String(error)));
 window.fieldStylesReady=true;
 </script></body></html>`;
}
async function openFixture(browser,width,base,old){
 const page=await browser.newPage({viewport:{width,height:900}});
 const errors=[];
 page.on("pageerror",error=>errors.push(String(error)));
 page.on("console",message=>{if(message.type()==="error"&&/hydrat|server.render|did not match/i.test(message.text()))errors.push(message.text());});
 await page.route("**/*",route=>route.request().url().startsWith(base+"/")?route.continue():route.abort());
 const url=base+"/__field_accessibility";
 const bundle=await clientBundle();
 await page.route(base+"/__field_fixture.js",route=>route.fulfill({contentType:"application/javascript",body:bundle}));
 await page.route(url,route=>route.fulfill({contentType:"text/html",body:fixtureHtml(renderFieldFixture(old))}));
 await page.goto(url);
 await page.waitForFunction(()=>window.fieldStylesReady===true);
 await page.evaluate(()=>document.fonts.ready);
 return {page,errors};
}
async function fieldGeometry(page){
 return page.locator(".vt-field,.vt-field input,.vt-field select,.vt-field textarea,.vt-field small,.vt-field [role=alert]").evaluateAll(elements=>elements.map(el=>{
  const {x,y,width,height}=el.getBoundingClientRect();
  return {tag:el.tagName,x,y,width,height};
 }));
}
function compareFieldPixels(before,after,output,name){
 // The repository's unchanged comparator decodes PNG pixels. Binary PNG
 // equality is not its contract and can reject imperceptible raster noise.
 // Require zero changed pixels at its existing RGB threshold, exact size
 // and exact control geometry (checked separately), without exceptions.
 const temp=fs.mkdtempSync(path.join(require("node:os").tmpdir(),"field-diff-"));
 try{
  const first=path.join(temp,"before"),second=path.join(temp,"after"),reportPath=path.join(temp,"report.json");
  fs.mkdirSync(first);fs.mkdirSync(second);
  fs.writeFileSync(path.join(first,"field.png"),before);
  fs.writeFileSync(path.join(second,"field.png"),after);
  execFileSync("python3",["scripts/ui-css-pixel-diff.py",first,second,reportPath],{encoding:"utf8"});
  const report=JSON.parse(fs.readFileSync(reportPath,"utf8"));
  assert.deepEqual(report.failures,[]);
  assert.equal(report.files.length,1);
  assert.equal(report.files[0].heightDelta,0);
  assert.equal(report.files[0].changedPixels,0);
  if(output)fs.writeFileSync(path.join(output,name+".json"),JSON.stringify({...report,identicalPngBytes:before.equals(after)},null,2));
  return report.files[0];
 }finally{fs.rmSync(temp,{recursive:true,force:true});}
}
async function verifyFieldAccessibility(browser,width,base,output){
 const reference=await openFixture(browser,width,base,true);
 let before,beforeGeometry;
 try{
  assert.equal(await reference.page.getByLabel("Código",{exact:true}).count(),0,"baseline must reproduce the defect");
  beforeGeometry=await fieldGeometry(reference.page);
  before=await reference.page.screenshot({fullPage:true,animations:"disabled"});
  if(output){fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,"field-before-"+width+".png"),before);}
 }finally{await reference.page.close();}
 const {page:fixture,errors}=await openFixture(browser,width,base,false);
 try{
  const control=name=>fixture.getByLabel(name,{exact:true});
  // A nonempty SSR document and valid exact name must exist before hydration.
  assert.equal(await fixture.locator("#root .vt-field").count(),6);
  await control("Código").waitFor();
  assert.equal(await fixture.locator("#root").getAttribute("data-hydrated"),null);
  const ssr=await fixture.evaluate(()=>({ids:window.fieldServerIds,html:document.getElementById("root").innerHTML}));
  assert.ok(ssr.ids.length>6);
  assert.equal(new Set(ssr.ids).size,ssr.ids.length);
  const serverGeometry=await fieldGeometry(fixture);
  const serverPixels=await fixture.screenshot({fullPage:true,animations:"disabled"});
  await fixture.evaluate(()=>window.startFieldHydration());
  await fixture.waitForFunction(()=>document.getElementById("root").dataset.hydrated==="true");
  const hydrated=await fixture.evaluate(()=>({
   ids:[...document.querySelectorAll("#root [id]")].map(el=>el.id),
   sameNodes:window.fieldServerNodes.every(el=>document.getElementById(el.id)===el),
   errors:window.fieldHydrationErrors,
  }));
  assert.deepEqual(hydrated.ids,ssr.ids,"SSR and client IDs");
  assert.equal(hydrated.sameNodes,true,"hydration reused the server DOM");
  assert.deepEqual(hydrated.errors,[],"recoverable hydration errors");
  assert.deepEqual(errors,[],"browser hydration errors");
  const after=await fixture.screenshot({fullPage:true,animations:"disabled"});
  if(output){
   fs.writeFileSync(path.join(output,"field-ssr-"+width+".html"),ssr.html);
   fs.writeFileSync(path.join(output,"field-ssr-"+width+".png"),serverPixels);
   fs.writeFileSync(path.join(output,"field-after-"+width+".png"),after);
  }
  const afterGeometry=await fieldGeometry(fixture);
  assert.deepEqual(afterGeometry,serverGeometry,"SSR/client geometry mismatch");
  assert.deepEqual(afterGeometry,beforeGeometry,"Field baseline/candidate geometry mismatch");
  compareFieldPixels(serverPixels,after,output,"field-ssr-pixel-diff-"+width);
  compareFieldPixels(before,after,output,"field-baseline-pixel-diff-"+width);
  const cases=[
   ["Nome",null,false],["Código","Informe o código.",false],
   ["Quantidade","Quantidade inválida.",true],["Domínio","Descrição existente. Informe o domínio. Domínio inválido.",true],
   ["Tipo",null,false],["Mensagem","Informe a mensagem.",false],
  ];
  for(const [name,description,invalid] of cases){
   const field=control(name);await field.waitFor();
   assert.equal(await field.evaluate(el=>el.labels[0].control===el),true,name);
   assert.equal(await field.evaluate(el=>el.getAttribute("aria-invalid")==="true"),invalid,name);
   assert.equal(await field.evaluate(el=>(el.getAttribute("aria-describedby")??"").split(/\s+/).filter(Boolean).map(id=>{const target=document.getElementById(id);if(!target)throw Error("Missing description: "+id);return target.textContent;}).join(" ")),description??"",name);
   const snapshot=await field.ariaSnapshot();assert.ok(snapshot.includes('"'+name+'"'),snapshot);
   console.log("FIELD_ACCESSIBLE",JSON.stringify({width,name,description,invalid,snapshot}));
  }
  assert.equal(await control("Domínio").getAttribute("id"),"existing-domain");
  assert.equal(await control("Tipo").getAttribute("aria-invalid"),"false");
  const ids=await fixture.locator("[id]").evaluateAll(nodes=>nodes.map(el=>el.id));
  assert.equal(new Set(ids).size,ids.length,"IDs duplicados");
  await fixture.locator("label").filter({has:control("Nome")}).locator("span").first().click();
  assert.equal(await control("Nome").evaluate(el=>el===document.activeElement),true);
  await fixture.keyboard.press("Tab");
  assert.equal(await control("Código").evaluate(el=>el===document.activeElement&&el.matches(":focus-visible")&&getComputedStyle(el).outlineStyle!=="none"),true);
  const domain=control("Domínio"),id=await domain.getAttribute("id"),descriptions=await domain.getAttribute("aria-describedby");
  if(output)await fixture.screenshot({path:path.join(output,"field-regression-"+width+".png"),fullPage:true});
  await domain.fill("exemplo.com.br");
  assert.equal(await domain.inputValue(),"exemplo.com.br");
  assert.equal(await domain.getAttribute("id"),id);
  assert.equal(await domain.getAttribute("aria-invalid"),"false");
  assert.notEqual(await domain.getAttribute("aria-describedby"),descriptions);
  assert.equal(await domain.evaluate(el=>el===document.activeElement),true);
  assert.equal(await fixture.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await fixture.evaluate(async()=>{
   await document.fonts.ready;
   await Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));
  });
  await fixture.addScriptTag({content:axe.source});
  const violations=await fixture.evaluate(async()=> (await axe.run()).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary}))})));
  console.log("ONBOARDING_AXE",JSON.stringify({width,stage:"field-regression",violations}));
  assert.deepEqual(violations,[]);
  assert.deepEqual(await fixture.evaluate(()=>window.fieldHydrationErrors),[]);
  assert.deepEqual(errors,[]);
  console.log("FIELD_SSR_HYDRATION_PASS",JSON.stringify({width,baseline,ids:hydrated.ids,sameNodes:hydrated.sameNodes,pixelDifference:0,errors}));
  console.log("FIELD_ACCESSIBILITY_PASS",width);
 }finally{await fixture.close();}
}
module.exports={verifyFieldAccessibility};
