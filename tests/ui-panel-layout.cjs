const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs=require("node:fs");const path=require("node:path");
const { spawn } = require("node:child_process");

const origin = "http://127.0.0.1:4196";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", "4196", "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});
const sections = [
  "visao-geral", "ia", "produtos", "categorias", "pedidos", "clientes", "faturamento", "contas-pagar",
  "compras", "marketing", "estoque", "importar", "catalogo-pedidos", "catalogo-config",
  "loja-pedidos", "loja-integracoes", "loja-frete", "loja-config", "configuracao", "upgrades",
];
const drawers = {
  clientes: "Novo cliente",
  categorias: "Nova categoria",
  "contas-pagar": "Nova despesa",
};
const user = { id: "demo-user", aud: "authenticated", email: "test@example.test" };
const store = { id: "demo-shop", slug: "demo-shop", onboarding_step: 7, sales_mode: "storefront", draft: { name: "Loja de teste" } };

async function ready() {
  for (let attempt = 0; attempt < 100 && server.exitCode === null; attempt++) {
    if (await fetch(origin).then(response => response.ok, () => false)) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("Servidor de teste indisponível.");
}

(async () => {
  await ready();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE, args: ["--disable-gpu"] });
  try {
    for (const width of (process.env.EVA_VIEWPORTS ? process.env.EVA_VIEWPORTS.split(',').map(Number).filter(w=>[390,768,1440,1920].includes(w)) : [390,1440])) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      await page.addInitScript(user => localStorage.setItem("sb-vitrina-test-auth-token", JSON.stringify({
        access_token: "test-token", token_type: "bearer", refresh_token: "test",
        expires_at: Math.floor(Date.now() / 1000) + 3600, user,
      })), user);
      await page.route("https://vitrina-test.supabase.co/**", route => {
        const key = new URL(route.request().url()).pathname.split("/").at(-1);
        const fixtures = {
          user,
          stores: [store],
          subscriptions: [{store_id:store.id,status:"active",paid_until:"2099-01-01"}],
          control_account_allowed: true,
          merchant_paid_access: true,
          merchant_plan_limits:{maxProducts:150,maxPhotos:5,productCount:0},
          catalog_finance_summary: {revenue_cents:0,sale_count:0,paid_expenses_cents:0,open_cents:0,overdue_cents:0},
        };
        return route.fulfill({json:fixtures[key] ?? []});
      });
      await page.route("**/api/**", route => route.fulfill({status:503,json:{message:"Indisponível no cenário de teste."}}));
      for (const section of sections) {
        await page.goto(origin + "/painel?secao=" + section);
        await page.locator(".merchant-content .ka-page, .ka-page .merchant-content").waitFor();
        await page.waitForFunction(() => !document.body.textContent.includes("Carregando lojas"));
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth),width,section);
        if(process.env.MIGUEL_SCREENSHOTS && ["visao-geral","produtos","categorias","pedidos","estoque","clientes","faturamento","marketing","loja-integracoes","configuracao","upgrades"].includes(section)){
          fs.mkdirSync(process.env.MIGUEL_SCREENSHOTS,{recursive:true});
          await page.screenshot({path:path.join(process.env.MIGUEL_SCREENSHOTS,`painel-${section}-${width}.png`),animations:"disabled",timeout:18000});
        }
        const name = drawers[section];
        if (name) {
          await page.getByRole("button",{name,exact:true}).click();
          const drawer = page.getByRole("dialog",{name,exact:true});
          await drawer.waitFor();
          assert.equal(await drawer.evaluate(node=>node.scrollWidth<=node.clientWidth),true,name);
          await drawer.getByRole("button",{name:"Fechar",exact:true}).hover();
          await page.keyboard.press("Escape");
          await drawer.waitFor({state:"hidden"});
        }
        console.log(`${width}px · ${section}${name ? " · " + name : ""}`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.kill());
