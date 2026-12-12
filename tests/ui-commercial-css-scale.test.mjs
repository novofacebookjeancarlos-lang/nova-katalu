import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const files=[
 "src/features/commercial-ui/commercial-ui.css",
 "src/features/commercial-ui/initial-checkout.css",
 "src/features/commercial-ui/pix-checkout.css",
];
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("CSS da contratação e financeiro não adiciona escala secundária",()=>{
 const invalid=/\b(?:margin(?:-[\w-]+)?|padding(?:-[\w-]+)?|gap|row-gap|column-gap|font-size|border-radius(?:-[\w-]+)?)\s*:\s*([^;{}]+)/g;
 const spacing=new Set(["0","4","8","12","16","24","32","48"]);
 const fonts=new Set(["12","14","16","20","24","32","40"]);
 const radius=new Set(["0","7","10","12","16"]);
 for(const file of files){
  const css=read(file);
  assert.doesNotMatch(css,/!important/,"important: "+file);
  assert.doesNotMatch(css,/#[\da-fA-F]{3,8}\b/,"hex: "+file);
  assert.doesNotMatch(css,/--vt-space-(?:5|7|10|16)\b/,"escala histórica: "+file);
  for(const m of css.matchAll(invalid)){
   const value=m[1],prop=m[0].split(":")[0].trim();
   for(const t of value.matchAll(/(?<![\w-])(\d*\.?\d+)(px|rem)\b/g)){
    const set=prop==="font-size"?fonts:prop.startsWith("border-radius")?radius:spacing;
    assert.equal(t[2],"px",file+": "+m[0]);
    assert.ok(set.has(t[1]),file+": "+m[0]);
   }
  }
 }
});
