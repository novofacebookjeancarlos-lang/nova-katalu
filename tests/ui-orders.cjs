const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const {fixture} = require("./fixtures/orders-ui-fixture.cjs");
const {capture,record,checkAccessibility} = require("./fixtures/orders-ui-evidence.cjs");

const port = process.env.ORDER_PORT || "4197";
const base = "http://127.0.0.1:" + port;
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "dev", "--host", "127.0.0.1", "--port", port, "--strictPort"], {
  env: { ...process.env, VITE_SUPABASE_URL: "https://vitrina-test.supabase.co", VITE_SUPABASE_PUBLISHABLE_KEY: "test-key" },
  stdio: "ignore",
});

(async () => {
  for (let attempt = 0; attempt < 60; attempt++) {
    if (await fetch(base).then(response => response.ok, () => false)) break;
    if (server.exitCode !== null || attempt === 59) throw Error("Servidor de pedidos indisponível.");
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE });
  try {
    const sizes = process.env.ORDER_BASELINE ? [390, 1440] : [360, 390, 768, 1024, 1440, 1920];
    const selectedSizes = process.env.ORDER_WIDTHS ? sizes.filter(width => process.env.ORDER_WIDTHS.split(",").includes(String(width))) : sizes;
    for (const width of selectedSizes) {
      const page = await browser.newPage({ viewport: { width, height: 870 }, reducedMotion: width === 360 ? "reduce" : "no-preference" });
      const { calls, productWrites,settingsWrites } = await fixture(page,base);
      if (!process.env.ORDER_BASELINE) {
        await page.goto(base + "/painel");
        const period = page.getByRole("group", { name: "Período do gráfico" });
        await period.getByRole("button", { name: "7 dias" }).waitFor();
        const stopDashboard = await record(page, width, "dashboard");
        if (process.env.ORDER_EVIDENCE && [390, 1440].includes(width)) await page.waitForTimeout(600);
        await period.getByRole("button", { name: "30 dias" }).click();
        await period.locator('[aria-pressed="true"]').getByText("30 dias").waitFor();
        await page.getByRole("group", { name: "Faturamento diário" }).getByRole("button").first().focus();
        assert.equal(await page.getByRole("group", { name: "Faturamento diário" }).getByRole("button").count(), 30);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        if (process.env.ORDER_EVIDENCE && [390, 1440].includes(width)) await page.waitForTimeout(950);
        await stopDashboard();
      }
      if (!process.env.ORDER_BASELINE) {
        if (width <= 760) {
          const menu = page.getByRole("button", { name: "Menu", exact: true });
          await menu.click();
          const navigation = page.getByRole("dialog", { name: "Navegação da loja" });
          const topics=navigation.locator(".merchant-topic-toggle");
          await topics.first().waitFor();
          assert.equal(await topics.count(),4);
          assert.deepEqual(await topics.evaluateAll(buttons=>buttons.map(button=>button.getAttribute("aria-label"))),["Gestão compartilhada","Catálogo","Loja virtual","Configurações gerais"]);
          assert.deepEqual(await topics.evaluateAll(buttons=>buttons.map(button=>button.getAttribute("aria-expanded"))),["false","false","false","false"]);
          assert.equal(await navigation.getByRole("link",{name:"Upgrades",exact:true}).count(),1);
          const group=navigation.getByRole("button",{name:"Gestão compartilhada",exact:true});
          await group.click();
          await navigation.getByRole("link", { name: "Produtos", exact: true }).waitFor();
          await page.keyboard.press("Escape");
          await navigation.waitFor({ state: "hidden" });
          await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Menu");
          await menu.click();
          await group.click();
          await navigation.getByRole("link", { name: "Produtos", exact: true }).click();
          await navigation.waitFor({ state: "hidden" });
        } else {
          const nav=page.getByRole("navigation", { name: "Operação da loja" });
          const topics=nav.locator(".merchant-topic-toggle");
          await topics.first().waitFor();
          assert.equal(await topics.count(),4);
          assert.deepEqual(await topics.evaluateAll(buttons=>buttons.map(button=>button.getAttribute("aria-label"))),["Gestão compartilhada","Catálogo","Loja virtual","Configurações gerais"]);
          assert.deepEqual(await topics.evaluateAll(buttons=>buttons.map(button=>button.getAttribute("aria-expanded"))),["false","false","false","false"]);
          const boxes=await topics.evaluateAll(buttons=>buttons.map(button=>{const r=button.getBoundingClientRect();return {y:r.y,height:r.height};}));
          assert.ok(boxes.every((box,i)=>!i||box.y-boxes[i-1].y-boxes[i-1].height<=8),"Espaço excessivo entre tópicos");
          assert.equal(await nav.getByRole("link",{name:"Upgrades",exact:true}).count(),1);
          const group=nav.getByRole("button",{name:"Gestão compartilhada",exact:true});
          await group.focus();
          await page.keyboard.press("Enter");
          await nav.getByRole("link", { name: "Produtos", exact: true }).waitFor();
          await group.click();
          assert.equal(await group.getAttribute("aria-expanded"),"false");
          await group.click();
          await nav.getByRole("link", { name: "Produtos", exact: true }).click();
        }
        const stopCatalog = await record(page, width, "catalog");
        const product = page.getByRole("rowheader", { name: /Camiseta de algodão/ });
        await product.waitFor();
        await page.getByRole("searchbox", { name: "Buscar produto" }).fill("CAM-101");
        const actions = page.getByRole("button", { name: "Ações de Camiseta de algodão" });
        await actions.focus();
        await page.keyboard.press("Enter");
        const popup = page.getByRole("menu");
        await popup.getByRole("menuitem", { name: "Editar" }).waitFor();
        await page.keyboard.press("Escape");
        await popup.waitFor({ state: "hidden" });
        await actions.click();
        await popup.getByRole("menuitem", { name: "Ocultar" }).click();
        await page.getByRole("row").filter({ hasText: "Camiseta de algodão" }).getByText("Oculto", { exact: true }).waitFor();
        assert.deepEqual(productWrites, [{ visible: false }]);
        await page.getByRole("button", { name: "Ativos", exact: true }).click();
        await page.getByText("Nenhum produto encontrado.", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Limpar filtros" }).click();
        await actions.click();
        await popup.getByRole("menuitem", { name: "Editar" }).click();
        const editor = page.getByRole("navigation", { name: "Seções do editor" });
        await editor.getByRole("button", { name: "Preços", exact: true }).click();
        await page.locator('input[name="price"]').waitFor();
        assert.equal(await page.locator('input[name="price"]').inputValue(), "99.00");
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        if([390,1440].includes(width)){
          await editor.getByRole("button",{name:"Fotos",exact:true}).click();
          await page.getByLabel("Enviar fotos",{exact:true}).setInputFiles({
            name:"teste.png",mimeType:"image/png",buffer:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3oUAAAAASUVORK5CYII=","base64")
          });
          await page.getByText("Imagem enviada.",{exact:true}).waitFor();
          await page.getByRole("button",{name:"Usar foto 2 como capa"}).click();
          assert.equal(await page.locator(".vt-photo").first().getByRole("img").getAttribute("src"),"/store-demos/moda-4-2.webp");
          await editor.getByRole("button",{name:"Informações",exact:true}).click();
          await page.getByRole("checkbox",{name:/escolher tamanho/}).check();
          await editor.getByRole("button",{name:"Variações",exact:true}).click();
          await page.getByRole("button",{name:"Adicionar Cor",exact:true}).click();
          const picker=page.getByRole("dialog",{name:"Escolher cores"});
          await picker.getByRole("searchbox",{name:"Buscar cor"}).fill("Preto");
          await picker.getByRole("button",{name:"Preto",exact:true}).click();
          await picker.getByRole("button",{name:"Confirmar",exact:true}).click();
          await picker.waitFor({state:"hidden"});
          await page.getByRole("button",{name:"Gerar combinações"}).click();
          await page.getByRole("heading",{name:/Combinações \(1\)/}).waitFor();
          await capture(page,"variacoes",width);
        }
        await stopCatalog();
        await page.goto(base + "/painel?secao=categorias");
        await page.getByRole("rowheader", { name: "Moda", exact: true }).waitFor();
        await page.getByRole("button", { name: "Nova categoria" }).click();
        const category = page.getByRole("dialog", { name: "Nova categoria" });
        await category.getByRole("textbox", { name: "Nome" }).fill("Camisetas");
        await page.keyboard.press("Escape");
        await category.waitFor({ state: "hidden" });

        await page.goto(base + "/painel?secao=estoque");
        await page.getByRole("button", { name: "Sem estoque", exact: true }).click();
        await page.getByText("Nenhuma variação corresponde à busca.", { exact: true }).waitFor();
        await page.getByRole("button", { name: "Em estoque", exact: true }).click();
        await page.getByRole("rowheader", { name: /Camiseta de algodão/ }).waitFor();
        await page.getByRole("button", { name: "Registrar movimentação" }).click();
        const inventory = page.getByRole("dialog", { name: "Movimentar estoque" });
        await inventory.getByLabel("Produto e variação").selectOption("v1");
        await inventory.getByRole("button", { name: "Cancelar" }).click();
        await inventory.waitFor({ state: "hidden" });

        await page.goto(base + "/painel?secao=importar");
        await page.getByLabel("Arquivo de backup", { exact: true }).setInputFiles({
          name: "backup-invalido.json", mimeType: "application/json", buffer: Buffer.from("{")
        });
        await page.getByRole("alert").filter({ hasText: /JSON|backup|arquivo/i }).waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      }
      if (!process.env.ORDER_BASELINE) {
        await page.goto(base + "/painel?secao=clientes");
        await page.getByRole("button", { name: "Ações de Mariana Ramos" }).click();
        await page.getByRole("menuitem", { name: "Histórico de pedidos" }).click();
        const history = page.getByRole("dialog", { name: "Histórico de pedidos" });
        await history.getByText("#KT-1098", { exact: true }).waitFor();
        await history.getByRole("button", { name: "Voltar", exact: true }).click();
        await history.waitFor({ state: "hidden" });
        await page.getByRole("button", { name: "Ações de Mariana Ramos" }).click();
        await page.getByRole("menuitem", { name: "Excluir" }).click();
        const deletion = page.getByRole("dialog", { name: "Excluir cliente" });
        await deletion.getByRole("button", { name: "Cancelar", exact: true }).click();
        await deletion.waitFor({ state: "hidden" });
      }
      if (!process.env.ORDER_BASELINE) {
        await page.goto(base + "/painel?secao=faturamento");
        await page.getByRole("rowheader", {name:"Embalagens"}).waitFor();
        await page.getByRole("button", {name:"Contas a pagar",exact:true}).click();
        await page.getByRole("button", {name:"Marcar como paga",exact:true}).click();
        const payment = page.getByRole("dialog", {name:"Confirmar pagamento"});
        await payment.getByRole("button", {name:"Confirmar pagamento",exact:true}).click();
        await payment.waitFor({state:"hidden"});
        await page.getByText("Nenhuma despesa nesta lista.",{exact:true}).waitFor();
        await page.getByRole("button", {name:"Contas pagas",exact:true}).click();
        await page.getByRole("button", {name:"Reabrir",exact:true}).click();
        const reopen=page.getByRole("dialog",{name:"Reabrir conta"});
        await reopen.getByRole("button",{name:"Reabrir conta",exact:true}).click();
        await reopen.waitFor({state:"hidden"});
        await page.getByText("Nenhuma despesa nesta lista.",{exact:true}).waitFor();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
      }
      if(!process.env.ORDER_BASELINE&&[390,1440].includes(width)){
        await page.goto(base+"/painel?secao=configuracao");
        const tabs=page.getByRole("tablist",{name:"Áreas de configuração"});
        const appearance=tabs.getByRole("tab",{name:"Aparência"});
        await appearance.waitFor();
        await appearance.focus();
        await page.keyboard.press("ArrowRight");
        const config=tabs.getByRole("tab",{name:"Dados e contatos"});
        assert.equal(await config.getAttribute("aria-selected"),"true");
        const general=page.getByRole("tabpanel",{name:"Dados e contatos"});
        await general.getByRole("heading",{name:"Dados e informações da empresa"}).waitFor();
        assert.equal(await general.getByRole("switch",{name:/Cobrar taxa de entrega/}).count(),0);
        await config.focus();await page.keyboard.press("ArrowLeft");
        assert.equal(await appearance.getAttribute("aria-selected"),"true");
        await page.goto(base+"/painel?secao=catalogo-config");
        await page.getByRole("heading",{name:"Pagamento e recebimento pelo WhatsApp",exact:true}).waitFor();
        const panel=page.locator(".merchant-settings-page");
        await panel.getByRole("switch",{name:/Cobrar taxa de entrega/}).click();
        await panel.getByLabel("Valor da taxa (R$)",{exact:true}).fill("12.50");
        const save=panel.getByRole("button",{name:"Salvar configurações"});
        await save.click();
        await panel.getByText("Não publicado. Confira o aviso.",{exact:true}).waitFor();
        await save.click();
        await panel.getByText("Publicado com sucesso",{exact:true}).waitFor();
        assert.equal(settingsWrites.at(-1).settings.footer.deliveryFeeCents,1250);
        assert.equal(settingsWrites.at(-1).settings.footer.chargeDelivery,true);
        await capture(page,"configuracao-catalogo",width);
        await page.goto(base+"/painel?secao=configuracao");
        await appearance.waitFor();
        assert.equal(await appearance.getAttribute("aria-selected"),"true");
        await page.getByRole("complementary",{name:"Prévia da vitrine"}).getByRole("button",{name:"Desktop"}).click();
        assert.equal(await page.locator(".appearance-grid").getAttribute("data-device"),"desktop");
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
        await capture(page,"personalizacao",width);
      }
      await page.goto(base + "/painel?secao=pedidos");
      const open = page.getByRole("button", { name: "Ver pedido de Mariana Ramos" });
      await open.waitFor();
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "A página não deve deslocar lateralmente.");
      if (process.env.ORDER_BASELINE) {
        await capture(page, "antes-lista", width);
        await open.click();
        await page.getByRole("dialog").waitFor();
        await capture(page, "antes-pedido", width);
        await page.close();
        continue;
      }
      await checkAccessibility(page);
      await capture(page, "depois-lista", width);
      await page.getByRole("button", { name: "Próxima página" }).click();
      await page.getByText("Página 2 de 2").waitFor();
      await page.getByRole("button", { name: "Página anterior" }).click();
      await page.getByRole("button", { name: "Total", exact: true }).click();
      assert.equal(await page.getByRole("columnheader", { name: "Total" }).getAttribute("aria-sort"), "descending");
      const pending = page.getByRole("button", { name: /^Pendentes/ });
      await pending.click();
      await page.getByText("Página 1 de 1 · 1 pedido").waitFor();
      await page.getByRole("button", { name: /^Todos os pedidos/ }).click();
      await page.getByRole("searchbox", { name: "Buscar pedido" }).fill("KT-1098");
      const stopRecording = await record(page, width);
      await open.click();
      const drawer = page.getByRole("dialog", { name: "Pedido #KT-1098" });
      await drawer.getByRole("heading", { name: "Itens do pedido" }).waitFor();
      const thumb = drawer.locator(".order-line-items .product-thumbnail img").first();
      await thumb.waitFor();
      assert.equal(await thumb.getAttribute("src"), "/store-demos/moda-4-1.webp");
      await page.waitForFunction(()=>{const image=document.querySelector(".order-line-items .product-thumbnail img");return image?.complete && image.naturalWidth>0;});
      await checkAccessibility(page);
      await page.waitForFunction(() => {
        const panel = document.querySelector(".order-drawer");
        if (!panel) return false;
        const { right, bottom } = panel.getBoundingClientRect();
        return innerWidth <= 640
          ? Math.abs(right - innerWidth) < 2 && Math.abs(bottom - innerHeight) < 2
          : Math.abs(right - (innerWidth - 12)) < 2 && bottom <= innerHeight - 10;
      });
      await capture(page, "depois-pedido", width);
      const bounds = await drawer.boundingBox();
      assert.ok(Math.abs(bounds.x + bounds.width - (width <= 640 ? width : width - 12)) < 2);
      assert.ok(width <= 640 ? bounds.width === width : bounds.y === 12);
      for (let press = 0; press < 6; press++) {
        await page.keyboard.press("Tab");
        assert.ok(await drawer.evaluate(panel => panel.contains(document.activeElement)));
      }
      await page.keyboard.press("Escape");
      await drawer.waitFor({ state: "hidden" });
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Ver pedido de Mariana Ramos");
      await open.click();
      await drawer.getByRole("button", { name: "Venda realizada" }).click();
      await drawer.getByRole("heading", { name: "Confirmar esta venda?" }).waitFor();
      await capture(page, "depois-revisao", width);
      await drawer.getByRole("button", { name: "Confirmar venda" }).click();
      await drawer.getByRole("alert").getByText("Não foi possível atualizar o pedido. Reabra os detalhes e confira a situação antes de tentar novamente.").waitFor();
      assert.equal(await drawer.getByText("Falha de confirmação para teste.").count(), 0);
      await drawer.getByRole("button", { name: "Confirmar venda" }).click();
      await drawer.getByRole("button", { name: "Salvando…" }).waitFor();
      await page.keyboard.press("Escape");
      await drawer.getByRole("heading", { name: "Venda registrada" }).waitFor();
      assert.equal(calls.length, 2);
      await capture(page, "depois-confirmacao", width);
      await drawer.waitFor({ state: "hidden" });
      await page.getByRole("row").filter({ hasText: "Mariana Ramos" }).getByText("Venda realizada").waitFor();
      await stopRecording();
      await page.close();
      console.log("Pedidos " + width + " px: tabela, foco, erro, confirmação, fechamento e lista atualizada.");
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => server.kill());
