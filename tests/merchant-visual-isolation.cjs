const assert=require("node:assert/strict");

// Probe actual merchant islands, without editing application CSS or persisted themes.
async function auditMerchantIsolation(page){
 await page.evaluate(()=>document.fonts.ready);
 const result=await page.evaluate(()=>{
  const hosts=[...document.querySelectorAll('[data-ui-island="v1"]')].filter(h=>h.getClientRects().length);
  const nodes=hosts.flatMap(h=>[...(h.shadowRoot?.querySelectorAll(".ui-root,.ui-button,.ui-input,.ui-card,.ui-data-row")??[])].filter(n=>n.getClientRects().length).slice(0,24));
  const sample=n=>{const c=getComputedStyle(n),r=n.getBoundingClientRect();return [c.color,c.backgroundColor,c.fontFamily,c.fontSize,c.padding,c.borderColor,c.display,r.width,r.height];};
  const before=nodes.map(sample);
  const hostile=document.createElement("style");
  hostile.textContent='[data-ui-island="v1"] .ui-root,[data-ui-island="v1"] .ui-button,[data-ui-island="v1"] .ui-input,[data-ui-island="v1"] .ui-card,[data-ui-island="v1"] .ui-data-row { color:rgb(255,0,0)!important;background:rgb(0,255,0)!important;font-size:71px!important;padding:63px!important;border-color:rgb(255,0,0)!important; }';
  // Public preview is deliberately in the light DOM: target only panel classes in this probe.
  // Test an adversarial rule reaching an ordinary light-DOM sentinel too.
  const controlHost=document.createElement("div");controlHost.dataset.uiIsland="v1";controlHost.setAttribute("aria-hidden","true");controlHost.style.cssText="position:fixed;left:-10000px;top:0";const sentinel=document.createElement("button");sentinel.className="ui-button";controlHost.append(sentinel);document.body.append(controlHost);
  document.head.append(hostile);
  try{
   const after=nodes.map(sample);
   const control=getComputedStyle(sentinel).fontSize==="71px";
   const preview=document.querySelector('[slot="public-preview"] [data-storefront]');
   let previewIsolated=null;
   if(preview){
    const publicBefore=getComputedStyle(preview).outlineColor;
    const shadowProbe=document.createElement("style");shadowProbe.textContent='[data-storefront]{outline-color:rgb(253,1,2)!important}';
    hosts.find(h=>h.contains(preview))?.shadowRoot.append(shadowProbe);
    try{previewIsolated=preview.getRootNode()===document&&getComputedStyle(preview).outlineColor===publicBefore;}finally{shadowProbe.remove();}
   }
   return {hosts:hosts.length,nodes:nodes.length,control,unchanged:JSON.stringify(before)===JSON.stringify(after),previewIsolated};
  }finally{hostile.remove();controlHost.remove();}
 });
 assert.ok(result.hosts>0&&result.nodes>0&&result.control,"Isolation probe must exercise real rendered controls: "+JSON.stringify(result));
 assert.equal(result.unchanged,true,"Legacy CSS leaked into merchant island: "+JSON.stringify(result));
 assert.notEqual(result.previewIsolated,false,"Panel CSS leaked into storefront preview");
 return result;
}
module.exports={auditMerchantIsolation};
