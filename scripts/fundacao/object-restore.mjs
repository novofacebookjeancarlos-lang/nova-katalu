import {mkdtemp, mkdir, writeFile, readFile, cp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=await mkdtemp(join(tmpdir(),'eva-r2-synthetic-'));
try{
 const src=join(root,'source'),dst=join(root,'restore'),key='vitrina-media/fixture/product/fixture.webp';
 await mkdir(join(src,'vitrina-media/fixture/product'),{recursive:true});
 const data=Buffer.from('synthetic object, not a real image');
 await writeFile(join(src,key),data);
 const sha=b=>createHash('sha256').update(b).digest('hex');
 const manifest=[{key,size:data.length,sha256:sha(data),contentType:'image/webp'}];
 await writeFile(join(src,'manifest.json'),JSON.stringify(manifest));
 await cp(src,dst,{recursive:true,errorOnExist:true,force:false});
 const restored=JSON.parse(await readFile(join(dst,'manifest.json'),'utf8'));
 assert.deepEqual(restored,manifest);
 for(const entry of restored){assert.match(entry.key,/^vitrina-media\/[a-z0-9-]+\/product\/[a-z0-9.-]+$/);const b=await readFile(join(dst,entry.key));assert.equal(b.length,entry.size);assert.equal(sha(b),entry.sha256);}
 console.log('Synthetic R2-compatible key/manifest/bytes restore: PASS (filesystem only)');
}finally{await rm(root,{recursive:true,force:true});}
