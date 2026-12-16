import {foundationPaths,isFoundationPath,foundationBase} from "./visual-foundation-scope.mjs";
import {validateFoundation} from "./check-ui-foundation.mjs";
import {keys} from "./visual-legacy-inventory.mjs";
const zero=()=>Object.fromEntries(keys.map(k=>[k,0]));
export function partition(inventory){
  const files={},newSystem={},total=zero(),newTotals=zero(),categories={};
  for(const [path,row] of Object.entries(inventory.files)){
    const fresh=isFoundationPath(path),target=fresh?newSystem:files;target[path]=row;
    const sums=fresh?newTotals:total;
    for(const k of keys)sums[k]+=row.metrics[k]||0;
    if(!fresh){const c=categories[row.category]??=zero();for(const k of keys)c[k]+=row.metrics[k]||0;}
  }
  return {...inventory,total,categories,files,newSystem,newTotals};
}
export function verifyPartition(ref,anchor,base,candidate,moves){
  const policy=validateFoundation(ref,foundationBase),errors=[...policy.errors];
  const oldBlobs=new Map();
  for(const snapshot of [anchor,base])for(const [path,row] of Object.entries(snapshot.files))if(!isFoundationPath(path)&&keys.some(k=>row.metrics[k]>0))oldBlobs.set(row.blob,path);
  for(const path of foundationPaths){const row=candidate.files[path];if(row&&oldBlobs.has(row.blob))errors.push("legacy blob relocated "+oldBlobs.get(row.blob)+" => "+path);}
  for(const {from,to} of moves)if(!isFoundationPath(from)&&isFoundationPath(to)&&base.files[from]&&keys.some(k=>base.files[from].metrics[k]>0))errors.push("legacy rename "+from+" => "+to);
  return {policy,errors};
}
