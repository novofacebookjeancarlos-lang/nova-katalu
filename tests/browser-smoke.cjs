const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.on("pageerror",e=>console.error("PAGE ERROR",e.message));
    page.on("console",m=>{if(m.type()==="error")console.error("CONSOLE",m.text());});
    page.on("response",r=>{if(r.status()>=400)console.error("HTTP",r.status(),r.url());});
    const base = process.env.TEST_URL ?? "http://127.0.0.1:4177";
    await page.goto(base);
    await page.getByRole("heading",{name:"Sua loja online, pronta para vender."}).waitFor();
    await page.addScriptTag({ content: axe.source });
    const home = await page.evaluate(() => axe.run());
    console.log("Landing", home.violations.map(x => x.id));
    assert.equal(home.violations.length,0);
    await page.getByRole("link",{name:/Ver lojas de demonstração/}).click();
    await page.getByRole("link",{name:"Abrir loja de moda"}).click();
    await page.getByRole("heading",{name:"Vista os dias de sol"}).waitFor();
    await page.waitForLoadState("networkidle");
    await page.getByRole("searchbox").fill("Linho Areia");
    await page.getByRole("searchbox").pressSequentially(" ");
    await page.getByRole("heading",{name:"Pantalona Orla"}).waitFor({state:"hidden",timeout:8000});
    await page.getByRole("link",{name:"Camisa Linho Areia"}).click();
    await page.getByRole("button",{name:"Adicionar ao carrinho"}).click();
    await page.getByRole("button",{name:"Simular pedido"}).click();
    await page.getByText("Demonstração. Nenhum pedido foi enviado.").waitFor();
    await page.addScriptTag({ content: axe.source });
    const shop = await page.evaluate(() => axe.run());
    console.log("Vitrine e carrinho 390px", shop.violations.map(x => x.id));
    assert.equal(shop.violations.length,0);
    await page.getByRole("heading",{name:"Camisa Linho Areia"}).waitFor();
    assert.equal(await page.getByRole("heading",{name:"Pantalona Orla"}).count(),0);
    console.log("Página do produto validada");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode=1; });
