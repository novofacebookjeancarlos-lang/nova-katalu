import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
function scan(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?scan(join(dir,entry.name)):[join(dir,entry.name)]);}
test('retired onboarding files and historical video table runtime references are absent',()=>{
 for(const path of ['src/components/merchant/onboarding-steps.tsx','src/components/merchant/onboarding-steps.css','src/components/merchant/onboarding-finish.tsx','src/components/merchant/onboarding-finish.css'])assert.equal(existsSync(path),false,path);
 for(const path of scan('src').filter(p=>/\.[cm]?[jt]sx?$/.test(p))){
  const source=readFileSync(path,'utf8');
  assert.doesNotMatch(source,/\b(personalized_video_usage|personalized_video_cycles|personalized_videos)\b/,path);
  assert.doesNotMatch(source,/\b(save_catalog_product_offer|save_catalog_product_details)\b/,path);
  assert.doesNotMatch(source,/from ["'][^"']*onboarding-(steps|finish)["']/,path);
 }
});

test('obsolete global shell selectors never return',()=>{
 const cssFiles=scan('src').filter(p=>p.endsWith('.css'));
 assert.ok(cssFiles.length>0);
 const css=cssFiles.map(p=>readFileSync(p,'utf8')).join('\n');
 for(const token of ['kat-workspace','kat-sidebar','kat-topbar','kat-content-inner','workspace-nav','workspace-main']){
  assert.ok(!new RegExp('\\.'+token+'(?![\\w-])').test(css),token);
  for(const path of scan('src').filter(p=>/\.[cm]?[jt]sx?$/.test(p))){
   const source=readFileSync(path,'utf8');
   assert.ok(!new RegExp('(?:^|[^\\w-])'+token+'(?![\\w-])').test(source),path+': retired shell reference '+token);
  }
 }
});
