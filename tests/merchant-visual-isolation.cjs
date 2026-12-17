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

// Compare actual CSSOM, not a synthetic hostile stylesheet alone. Do not change
// the product's source or persist anything; restore each sheet synchronously.
async function auditLoadedMerchantCss(page){
 return page.evaluate(()=>{
  const boundary="[data-layout-boundary],[data-layout-bag],[data-zoom-owner]";
  const foundation=/\/src\/ui\/(?:tokens\.css|reset\.css|foundation\.css|primitives\/|patterns\/|screens\/)/;
  const roots=[...document.querySelectorAll('body[data-merchant-document],.pt-shell[data-kind="merchant"],.pt-shell-sheet[data-kind="merchant"],.pt-feedback-stack,.pt-support-region,[data-admin-boot]')];
  const nodes=[];
  function visit(el){
   if(el.matches(boundary)||el.matches('[slot="public-preview"]'))return;
   if(el.getClientRects().length&&!el.closest(boundary))nodes.push(el);
   if(el.shadowRoot)for(const child of el.shadowRoot.children)visit(child);
   for(const child of el.children)visit(child);
  }
  for(const root of roots)visit(root);
  const unique=[...new Set(nodes)];
  const globalLegacySheet=[...document.styleSheets].some(sheet=>/\/src\/styles\.css(?:\?|$)/.test(sheet.href??sheet.ownerNode?.getAttribute?.("data-vite-dev-id")??"")&&!sheet.disabled);
  const props=["display","position","color","backgroundColor","fontFamily","fontSize","fontWeight","lineHeight","padding","margin","borderWidth","borderColor","borderRadius","boxSizing","minHeight","minWidth","overflowX","overflowY","zIndex","visibility","textDecorationLine"];
  const sample=()=>unique.map(el=>{const c=getComputedStyle(el);return props.map(prop=>c[prop]);});
  const groups={public:[],other:[]};
  const descriptions=[];
  for(const sheet of document.styleSheets){
   const owner=sheet.ownerNode,raw=owner?.getAttribute?.("data-vite-dev-id")||sheet.href||"";
   const id=raw.replaceAll("\\","/");
   if(owner?.hasAttribute?.("data-admin-critical")||foundation.test(id)||owner?.hasAttribute?.("data-page-pending-critical"))continue;
   if(/\/features\/storefront\/shared\/type\.css(?:\?|$)/.test(id))continue;
   if(sheet.disabled)continue;
   const group=/\/features\/storefront\/(?:layouts|shared)\//.test(id)?"public":"other";
   groups[group].push(sheet);descriptions.push({group,id:id||owner?.tagName||"unknown"});
  }
  const base=sample(),changed=[];
  for(const [group,sheets] of Object.entries(groups)){
   try{
    for(const sheet of sheets)sheet.disabled=true;
    const result=sample();
    for(let i=0;i<unique.length;i++){
     const diff=props.flatMap((prop,j)=>base[i][j]===result[i][j]?[]:[{prop,before:base[i][j],after:result[i][j]}]);
     if(diff.length)changed.push({group,element:unique[i].tagName,classes:unique[i].getAttribute("class")||"",diff});
    }
   }finally{for(const sheet of sheets)sheet.disabled=false;}
  }
  return {nodes:unique.length,globalLegacySheet,preview:!!document.querySelector(boundary),sheets:descriptions,changed};
 });
}
async function installMerchantBootAudit(page){
 await page.addInitScript(()=>{
  window.__merchantBootAudit=[];
  let last="";
  function frame(){
   if(location.pathname==="/painel"){
    const el=document.querySelector("[data-admin-boot],.pt-shell[data-kind=merchant],.kat-page-pending");
    if(el&&el.getClientRects().length){
     const c=getComputedStyle(el),phase=el.hasAttribute("data-admin-boot")?"boot":el.classList.contains("pt-shell")?"shell":"generic-pending";
     const row={phase,display:c.display,font:c.fontFamily,color:c.color,background:c.backgroundColor,rawLoading:/^\s*Carregando(?: vitrine)?[.…]*\s*$/.test(el.innerText||""),critical:[...document.querySelectorAll("link[data-admin-critical]")].map(l=>!!l.sheet),width:el.getBoundingClientRect().width};
     const key=JSON.stringify(row);
     if(key!==last&&window.__merchantBootAudit.length<50){window.__merchantBootAudit.push(row);last=key;}
    }
   }
   requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
 });
}

module.exports={auditMerchantIsolation,auditLoadedMerchantCss,installMerchantBootAudit};
