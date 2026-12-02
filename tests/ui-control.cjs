const { chromium } = require("playwright");
const axe = require("axe-core");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");

const base = "http://127.0.0.1:4189";
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", "4189", "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});

async function ready() {
  for (let attempt = 0; attempt < 50 && server.exitCode === null; attempt++) {
    if (await fetch(base).then(response => response.ok, () => false)) return;
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error("O servidor local de teste não iniciou.");
}

(async () => {
  await ready();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    for (const width of [360, 390, 768, 1024, 1440, 1920]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      await page.addInitScript(() => localStorage.setItem("sb-vitrina-test-auth-token", JSON.stringify({
        access_token: "test-token", token_type: "bearer", refresh_token: "test", expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id: "demo-admin", aud: "authenticated", email: "admin@example.test" },
      })));
      const store = { id: "demo-store", slug: "loja-exemplo", email: "lojista@example.test", suspended_at: null, subscription: "active", paid_until: null };
      const events = [];
      let admin = true;
      let registryReads = 0;
      let metricsReads = 0;
      const mutations = [];
      await page.route("https://vitrina-test.supabase.co/**", route => {
        const key = new URL(route.request().url()).pathname.split("/").at(-1);
        if (key === "is_platform_admin") return route.fulfill({ json: admin });
        if (key === "control_stores") { registryReads++; return route.fulfill({ json: [store] }); }
        if (key === "control_metrics") { metricsReads++; return route.fulfill({ json: [{
          stores_total: 1, subscriptions_active: store.suspended_at ? 0 : 1,
          paid_revenue_30d_cents: 5000, paid_charges_30d: 1,
        }] }); }
        if (key === "control_charges") return route.fulfill({ json: [{ provider_payment_id: "fixture-charge", store_id: store.id, amount_cents: 5000, status: "paid", due_on: "2026-12-01" }] });
        if (key === "admin_events") return route.fulfill({ json: events });
        if (key === "control_store_status") {
          const payload = route.request().postDataJSON();
          mutations.push(payload);
          const occurred_at = "2026-12-01T12:00:00.000Z";
          store.suspended_at = payload.suspended ? occurred_at : null;
          events.unshift({ id: "fixture-event-" + mutations.length, store_id: store.id, actor_id: "demo-admin",
            action: payload.suspended ? "suspended" : "reactivated", reason: payload.reason, occurred_at });
          return route.fulfill({ json: null });
        }
        return route.fulfill({ json: false });
      });

      await page.goto(base + "/control");
      await page.getByRole("heading", { name: "Visão geral" }).waitFor();
      await page.getByText(/50,00/).waitFor();
      const controlPalette = await page.locator('.katalu-admin[data-kind="control"]').evaluate(element => {
        const style = getComputedStyle(element);
        const rail = getComputedStyle(document.querySelector(".ka-rail"));
        return { canvas: style.backgroundColor, font: style.fontFamily, rail: rail.backgroundColor };
      });
      assert.equal(controlPalette.canvas, "rgb(243, 245, 249)");
      assert.equal(controlPalette.rail, "rgb(255, 255, 255)");
      assert.match(controlPalette.font, /DM Sans/);
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-visao-geral-${width}.png`,fullPage:true});
      await page.addScriptTag({ content: axe.source });
      assert.deepEqual(await page.evaluate(async () => (await axe.run()).violations.map(item => item.id)), []);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);

      await page.getByRole("link", { name: "Lojas e proprietários" }).click();
      await page.getByRole("rowheader", { name: store.slug }).waitFor();
      const search = page.getByRole("searchbox");
      await search.fill("sem resultados");
      await page.getByText("Nenhuma loja corresponde aos filtros.").waitFor();
      await search.clear();
      await page.getByRole("button", { name: "Suspender loja-exemplo" }).click();
      const suspension = page.getByRole("dialog", { name: "Suspender loja" });
      if (process.env.CONTROL_SCREENSHOTS) {
        await suspension.screenshot({ path: `${process.env.CONTROL_SCREENSHOTS}/dialog-${width}.png`, animations: "disabled" });
      }
      await suspension.getByRole("textbox", { name: "Motivo" }).fill("Teste de auditoria");
      await suspension.getByRole("button", { name: "Confirmar suspensão" }).click();
      await page.getByRole("button", { name: "Reativar loja-exemplo" }).waitFor();
      assert.deepEqual(mutations[0], { shop: store.id, suspended: true, reason: "Teste de auditoria" });
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({ path: `${process.env.CONTROL_SCREENSHOTS}/control-lojas-${width}.png` });

      await page.getByRole("link", { name: "Cobranças" }).click();
      await page.getByRole("cell", { name: "Paga" }).waitFor();
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-cobrancas-${width}.png`,fullPage:true});
      await page.getByRole("link", { name: "Histórico administrativo" }).click();
      await page.getByRole("cell", { name: "Teste de auditoria" }).waitFor();
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-auditoria-${width}.png`,fullPage:true});
      await page.getByRole("link", { name: "Biblioteca de interface" }).click();
      await page.getByRole("heading", { name: "Design system Katálu" }).waitFor();
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.getByRole("button", { name: "Abrir diálogo" }).click();
      const galleryDialog = page.getByRole("dialog", { name: "Diálogo de demonstração" });
      await galleryDialog.waitFor();
      const galleryTrigger = page.getByRole("button", { name: "Abrir diálogo" });
      for (let press = 0; press < 4; press++) {
        await page.keyboard.press("Tab");
        assert.ok(await galleryDialog.evaluate(dialog =>
          dialog.contains(document.activeElement) || document.activeElement === document.body
        ));
      }
      await page.keyboard.press("Escape");
      assert.equal(await galleryDialog.evaluate(dialog =>
        dialog.getAnimations().some(animation => animation.animationName === "vt-dialog-out")
      ), true);
      await galleryDialog.waitFor({ state: "hidden" });
      assert.ok(await galleryTrigger.evaluate(button => button === document.activeElement));

      await page.emulateMedia({ reducedMotion: "reduce" });
      await galleryTrigger.click();
      await galleryDialog.waitFor();
      assert.equal(await galleryDialog.evaluate(dialog => dialog.getAnimations().length), 0);
      await page.keyboard.press("Escape");
      await galleryDialog.waitFor({ state: "hidden" });

      await page.emulateMedia({ reducedMotion: "no-preference" });
      await galleryTrigger.click();
      await galleryDialog.getByRole("button", { name: "Cancelar" }).click();
      await galleryDialog.waitFor({ state: "hidden" });
      await galleryTrigger.click();
      await galleryDialog.getByRole("button", { name: "Confirmar" }).click();
      await galleryDialog.waitFor({ state: "hidden" });
      await page.getByText("Exemplo confirmado", { exact: false }).waitFor();
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.addScriptTag({ content: axe.source });
      const galleryViolations = await page.evaluate(async () => (await axe.run()).violations.map(item => ({ id: item.id, targets: item.nodes.map(node => node.target.join(" ")) })));
      assert.deepEqual(galleryViolations, [], "Biblioteca precisa passar integralmente pela auditoria de acessibilidade");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "Biblioteca com rolagem lateral");
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/design-system-${width}.png`,fullPage:true});
      admin = false;
      const readsBeforeDenial = registryReads;
      const metricsBeforeDenial = metricsReads;
      await page.goto(base + "/control");
      await page.getByRole("heading", { name: "Acesso reservado a administradores" }).waitFor();
      if (process.env.CONTROL_SCREENSHOTS) await page.screenshot({path: `${process.env.CONTROL_SCREENSHOTS}/control-acesso-negado-${width}.png`,fullPage:true});
      assert.equal(registryReads, readsBeforeDenial);
      assert.equal(metricsReads, metricsBeforeDenial, "RPC global não pode ser chamada sem papel admin");
      await page.close();
      console.log(`Control ${width}px: navegação, acessibilidade, busca, suspensão, auditoria e acesso negado`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.kill());
