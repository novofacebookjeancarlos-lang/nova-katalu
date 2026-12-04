// Conservative, owner-scoped CSS inventory: zero static references are only
// candidates for manual review (dynamic class construction is not exhaustively parsed).
import {readFileSync,writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
const cssFile="src/components/merchant/workspace.css";
const css=readFileSync(cssFile,"utf8");
const classes=[...new Set([...css.matchAll(/\.([a-z][a-z0-9-]+)(?=[\s.{:#\[])/g)].map(m=>m[1]))].sort();
const sourceFiles=execFileSync("git",["ls-files","src"],{encoding:"utf8"}).trim().split("\n")
  .filter(x=>/\.[cm]?[jt]sx?$/.test(x)&&x!=="src/routeTree.gen.ts");
if(!sourceFiles.length || !classes.length)throw new Error("CSS inventory parser found no source files or classes");
const referenced=sourceFiles.map(file=>[file,readFileSync(file,"utf8")]);
const rows=classes.map(name=>({name,sourceFiles:referenced.filter(([,text])=>text.includes(name)).map(([file])=>file)}));
const report={cssFile,checkedSourceFiles:sourceFiles.length,rows,unreferencedCandidates:rows.filter(x=>!x.sourceFiles.length).map(x=>x.name),
  limitations:["literal source spelling only","dynamic class generation and external renderers need manual confirmation"]};
writeFileSync(process.argv[2]||"workspace-css-usage.json",JSON.stringify(report,null,2)+"\n");
console.log(JSON.stringify({checkedSourceFiles:sourceFiles.length,classes:classes.length,unreferenced:report.unreferencedCandidates},null,2));
