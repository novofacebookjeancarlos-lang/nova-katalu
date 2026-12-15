const {chromium,firefox,webkit}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
(async()=>{
 const records=[];
 for(const [engine,driver] of Object.entries({chromium,firefox,webkit})){
  const browser=await driver.launch();
  try{
   const page=await browser.newPage();
   await page.setContent('<div data-layout-boundary="classico"><div data-storefront="classico">A</div></div><div data-layout-boundary="vitrine2"><div data-storefront="vitrine2">B</div></div><style>@scope ([data-layout-boundary="classico"]){[data-storefront]{color:rgb(1,2,3);container-type:inline-size}}@scope (body) to ([data-layout-boundary]){[data-storefront]{background:rgb(4,5,6)}}</style>');
   const a=await page.locator('[data-storefront="classico"]').evaluate(e=>({color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor,container:getComputedStyle(e).containerType}));
   const b=await page.locator('[data-storefront="vitrine2"]').evaluate(e=>({color:getComputedStyle(e).color,background:getComputedStyle(e).backgroundColor}));
   records.push({engine,version:browser.version(),a,b});
   fs.mkdirSync("artifacts/f02",{recursive:true});
   fs.writeFileSync("artifacts/f02/browser-compatibility.json",JSON.stringify(records,null,2));
   assert.equal(a.color,"rgb(1, 2, 3)");
   assert.equal(a.container,"inline-size");
   assert.notEqual(b.color,a.color);
   assert.notEqual(a.background,"rgb(4, 5, 6)");
   assert.notEqual(b.background,"rgb(4, 5, 6)");
  }finally{await browser.close();}
 }
})().catch(e=>{console.error(e);process.exitCode=1});
