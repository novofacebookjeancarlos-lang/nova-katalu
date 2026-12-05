import fs from 'node:fs';
import ts from 'typescript';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const tracked=execFileSync('git',['ls-files','-z','src'],{encoding:'utf8'}).split('\0').filter(p=>/\.[cm]?[jt]sx?$/.test(p)&&!p.endsWith('routeTree.gen.ts'));
const rpc=[],env=[],imports=[],dynamicRpc=[];
for(const file of tracked){
 const s=fs.readFileSync(file,'utf8'),ast=ts.createSourceFile(file,s,ts.ScriptTarget.Latest,true,file.endsWith('.tsx')?ts.ScriptKind.TSX:undefined);
 const line=n=>ast.getLineAndCharacterOfPosition(n.getStart(ast)).line+1;
 function visit(n){
  if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&ts.isStringLiteralLike(n.moduleSpecifier))imports.push({file,line:line(n),module:n.moduleSpecifier.text,typeOnly:!!(n.isTypeOnly||n.importClause?.isTypeOnly)});
  if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='rpc'){
   const a=n.arguments[0];
   (a&&ts.isStringLiteralLike(a)?rpc:dynamicRpc).push({file,line:line(n),name:a&&ts.isStringLiteralLike(a)?a.text:null});
  }
  if(ts.isPropertyAccessExpression(n)&&/^(process\.env|import\.meta\.env)$/.test(n.expression.getText(ast)))env.push({file,line:line(n),name:n.name.text});
  if(ts.isElementAccessExpression(n)&&/^(process\.env|import\.meta\.env)$/.test(n.expression.getText(ast)))env.push({file,line:line(n),name:ts.isStringLiteralLike(n.argumentExpression)?n.argumentExpression.text:'<dynamic>'});
  ts.forEachChild(n,visit);
 }visit(ast);
}
const report={sha:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),imports,rpc,dynamicRpc,env,limitations:['literal RPC/import/env inventory, dynamic calls require manual semantic contract review','TS build checks imports; RPC signatures/ACL require real PG17 and negative tests']};
console.log(JSON.stringify(report,null,2));
if(process.argv[2]){
 const names=new Set(fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(l=>l.split('|')[0]));
 const missing=rpc.filter(r=>!names.has(r.name));
 assert.equal(missing.length,0,'RPC not installed in canonical schema: '+JSON.stringify(missing));
}
