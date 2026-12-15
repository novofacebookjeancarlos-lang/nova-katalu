import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,mkdirSync,writeFileSync,copyFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {execFileSync,spawnSync} from "node:child_process";

test("a catraca falha por valor, important, duplicação e novo prefixo; exige baixar budget",()=>{
 const tmp=mkdtempSync(join(tmpdir(),"vt-ratchet-")),repo=join(tmp,"repo"),bare=join(tmp,"origin.git");
 const original=".vt-a{gap:10px}",secondary=".vt-b{margin:8px}";
 const git=(...args)=>execFileSync("git",args,{cwd:repo,stdio:"pipe",encoding:"utf8"});
 const file=(name,data)=>writeFileSync(join(repo,"src",name),data);
 const run=(...args)=>spawnSync(process.execPath,["scripts/check-css-ratchet.mjs",...args],{cwd:repo,encoding:"utf8"});
 try{
  mkdirSync(repo);mkdirSync(join(repo,"scripts"));mkdirSync(join(repo,"src"));mkdirSync(join(repo,"docs"));
  execFileSync("git",["init","--bare",bare],{stdio:"pipe"});
  git("init","-b","main");git("config","user.email","visual-ci@example.test");git("config","user.name","Visual CI");
  git("remote","add","origin",bare);
  copyFileSync(new URL("../scripts/check-css-ratchet.mjs",import.meta.url),join(repo,"scripts/check-css-ratchet.mjs"));
  copyFileSync(new URL("../scripts/visual-foundation-scope.mjs",import.meta.url),join(repo,"scripts/visual-foundation-scope.mjs"));
  file("a.css",original);file("b.css",secondary);
  git("add",".");git("commit","-m","baseline");
  git("push","-u","origin","main");
  const first=run("--print-budget");assert.equal(first.status,0,"budget proposto");writeFileSync(join(repo,"docs/ui-css-budget.json"),first.stdout);
  git("add",".");git("commit","-m","budget");
  git("push","origin","main");
  git("checkout","-b","candidate");
  const expectFail=(label,first,second,fragment)=>{
   file("a.css",first);file("b.css",second);
   const result=run();
   assert.equal(result.status,1,label+" deveria bloquear");
   assert.match(result.stderr,fragment,label);
  };
  expectFail("fora da escala",".vt-a{gap:10px;padding:11px}",secondary,/offscale/);
  expectFail("important novo",".vt-a{gap:10px!important}",secondary,/important/);
  expectFail("seletor repetido no mesmo CSS",".vt-a{gap:10px}.vt-a{padding:8px}",secondary,/localDuplicates/);
  expectFail("classe duplicada entre arquivos",".vt-a{gap:10px}.vt-b{padding:8px}",secondary,/duplicateClasses|duplicated/);
  expectFail("prefixo novo",".vt-a{gap:10px}.outro-x{gap:8px}",secondary,/Novo prefixo/);
  expectFail("budget não reduzido",".vt-a{gap:var(--vt-space-3)}",secondary,/BUDGET DESATUALIZADO/);
  const reduced=run("--print-budget");assert.equal(reduced.status,0,"budget reduzido proposto");writeFileSync(join(repo,"docs/ui-css-budget.json"),reduced.stdout);
  assert.equal(run().status,0,"orçamento e código iguais após redução");
 }finally{rmSync(tmp,{recursive:true,force:true});}
});
