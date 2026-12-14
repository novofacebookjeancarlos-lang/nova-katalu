const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { createServer } = require("node:http");
const { chromium } = require("playwright");

const base = "http://127.0.0.1:4291";
const slug = "teste-vitrine-paginada";
const storeId = "00000000-0000-4000-8000-000000000070";
const uuid = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const products = Array.from({ length: 60 }, (_, i) => ({
  id: uuid(100+i), name: "Produto " + String(i+1).padStart(2,"0"),
  category: i<48 ? "Camisetas" : "Calçados", description: "Detalhes do produto " + (i+1),
  photos: [], price_cents: 1490, variants: [{ id: uuid(200+i), label:"Único", stock: 4 }],
}));
const requests = [];
const supabase = createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin","*");
  response.setHeader("Access-Control-Allow-Methods","POST, OPTIONS");
  response.setHeader("Access-Control-Allow-Headers",request.headers["access-control-request-headers"]??"*");
  response.setHeader("Content-Type","application/json");
  if (request.method==="OPTIONS") { response.end(); return; }
  const body = [];
  for await (const chunk of request) body.push(chunk);
  const filters = JSON.parse(Buffer.concat(body).toString() || "{}");
  assert.equal(request.url,"/rest/v1/rpc/public_catalog_window");
  requests.push(filters);
  let rows = products;
  if (filters.product_ref) rows = rows.filter(p=>p.id===filters.product_ref);
  else if (filters.variant_refs) rows = rows.filter(p=>p.variants.some(v=>filters.variant_refs.includes(v.id)));
  else if (filters.category_name) rows = rows.filter(p=>p.category===filters.category_name);
  if (filters.phrase) rows = rows.filter(p=>p.name.toLowerCase().includes(filters.phrase.toLowerCase()));
  const offset = filters.page_offset ?? 0;
  response.end(JSON.stringify({
    id:storeId,slug,sales_mode:"catalog",
    theme:{name:"Loja paginada",layoutId:"colecoes",settings:{showPrice:true,purchaseMode:"bag"}},
    categories:["Camisetas","Calçados"],
    products:rows.slice(offset,offset+48),hasMore:rows.length>offset+48,
  }));
});

async function run() {
  await new Promise(resolve=>supabase.listen(0,"127.0.0.1",resolve));
  const server = spawn(process.execPath,["node_modules/vite/bin/vite.js","dev","--host","127.0.0.1","--port","4291","--strictPort"],{
    env:{...process.env,VITE_SUPABASE_URL:"http://127.0.0.1:"+supabase.address().port,VITE_SUPABASE_PUBLISHABLE_KEY:"test-key"},
    stdio:"inherit",
  });
  let browser, page;
  try {
    for(let attempt=0;attempt<90;attempt++) {
      if (await fetch(base).then(r=>r.ok,()=>false)) break;
      if (server.exitCode!==null||attempt===89) throw Error("Vite não iniciou.");
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE||undefined,args:["--disable-gpu"]});
    page=await browser.newPage({viewport:{width:390,height:850},reducedMotion:"reduce"});
    page.setDefaultTimeout(12000);
    page.on("pageerror", error=>console.error("PAGE",error.message));
    page.on("requestfailed", request=>console.error("RESOURCE",new URL(request.url()).pathname,request.failure()?.errorText));
    await page.goto(base+"/loja/"+slug,{waitUntil:"networkidle"});
    await page.locator("[data-store-card]").nth(47).waitFor();
    assert.equal(await page.locator("[data-store-card]").count(),48);
    assert.ok(requests.every(r=>!r.page_offset));
    await page.getByRole("button",{name:"Carregar mais produtos"}).click();
    await page.getByRole("link",{name:"Produto 60",exact:true}).waitFor();
    assert.equal(await page.locator("[data-store-card]").count(),60);
    assert.ok(requests.some(r=>r.page_offset===48));
    await page.locator("[data-store-card]").filter({hasText:"Produto 60"}).getByRole("button",{name:"Escolher"}).click();
    await page.getByRole("dialog").waitFor();

    await page.goto(base+"/loja/"+slug,{waitUntil:"networkidle"});
    const cart=page.getByRole("button",{name:/Sacola, 1 itens/});
    await cart.waitFor();
    assert.ok(requests.some(r=>r.variant_refs?.includes(products[59].variants[0].id)));
    await cart.click();
    await page.getByRole("dialog").getByText("Produto 60",{exact:true}).waitFor();

    requests.length=0;
    await page.goto(base+"/loja/"+slug+"/produto/"+products[59].id);
    await page.getByRole("heading",{name:"Produto 60",exact:true}).waitFor();
    assert.ok(requests.some(r=>r.product_ref===products[59].id));
    assert.ok(requests.every(r=>r.product_ref||r.variant_refs));

    await page.goto(base+"/loja/"+slug,{waitUntil:"networkidle"});
    await page.getByRole("searchbox",{name:"Buscar produtos"}).fill("Produto 60");
    await page.getByRole("link",{name:"Produto 60",exact:true}).waitFor();
    assert.equal(await page.locator("[data-store-card]").count(),1);
    assert.ok(requests.some(r=>r.phrase==="Produto 60"));
    console.log("PUBLIC_WINDOW_48_SEARCH_DETAIL_AND_BASKET OK");
  } catch(error) {
    console.error("catalog calls",JSON.stringify(requests));
    if (page && !page.isClosed()) console.error("page status",await page.locator("body").innerText().then(t=>t.slice(-450),()=>null));
    throw error;
  } finally {
    await browser?.close();
    server.kill();
    await new Promise(resolve=>supabase.close(resolve));
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
