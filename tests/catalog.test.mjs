import { test } from "node:test";
import assert from "node:assert/strict";
import { layouts, readableAccent } from "../src/lib/catalog.ts";
function luminosity(hex) {
  const full = hex.length === 4 ? "#" + [...hex.slice(1)].map(v => v + v).join("") : hex;
  return [1,3,5].map(i => parseInt(full.slice(i,i+2),16)/255)
    .map(x => x <= .04045 ? x/12.92 : ((x+.055)/1.055)**2.4)
    .reduce((n,x,i) => n + x * [.2126,.7152,.0722][i],0);
}
test("quatro layouts válidos e contraste mínimo das cores de lojista", () => {
  assert.equal(new Set(layouts).size,4);
  for (let i=0;i<=0xffffff;i+=977) {
    const {bg,fg}=readableAccent("#"+i.toString(16).padStart(6,"0"));
    const levels=[luminosity(bg),luminosity(fg)].sort((a,b)=>b-a);
    assert.ok((levels[0]+.05)/(levels[1]+.05)>=4.5);
  }
});
