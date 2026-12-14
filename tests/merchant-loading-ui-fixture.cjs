const assert = require("node:assert/strict");

async function checkCategoriesDuringProductLoad(page, fixture, origin) {
 let releaseProducts;
 const pendingProducts = new Promise(resolve => { releaseProducts = resolve; });
 let rejectCategories = true;
 let orderRequests = 0;
 const productsRoute = "https://vitrina-test.supabase.co/rest/v1/products?**";
 const categoriesRoute = "https://vitrina-test.supabase.co/rest/v1/categories?**";
 const ordersRoute = "https://vitrina-test.supabase.co/rest/v1/orders?**";
 await page.route(ordersRoute, route => {
  if (route.request().method() !== "GET") return route.fallback();
  orderRequests++;
  assert.equal(new URL(route.request().url()).searchParams.get("limit"),"300");
  return route.fulfill({json:fixture.orders});
 });
 await page.route(productsRoute, async route => {
  await pendingProducts;
  await route.fulfill({json:fixture.products});
 });
 await page.route(categoriesRoute, route => rejectCategories
  ? route.fulfill({status:400,json:{code:"57014",message:"category statement timeout"}})
  : route.fulfill({json:fixture.categories}));
 try {
  await page.goto(origin+"/painel?secao=categorias",{waitUntil:"domcontentloaded"});
  await page.locator(".katalu-admin[data-kind=merchant]").waitFor();
  await page.locator(".katalu-admin[data-kind=merchant]").waitFor();
  const alert = page.getByRole("alert").filter({hasText:"Não foi possível carregar as categorias."});
  await alert.waitFor({timeout:15000});
  rejectCategories = false;
  await alert.getByRole("button",{name:"Tentar novamente"}).click();
  const row = page.getByRole("row").filter({hasText:"Camisas"});
  await row.getByRole("button",{name:"Gerenciar Camisas"}).waitFor({timeout:5000});
  assert.equal(await row.getByLabel("Contagem indisponível").count(),1);
  assert.equal(await page.getByRole("status",{name:"Carregando dados da loja",exact:true}).count(),0);
  releaseProducts();
  await row.getByRole("cell",{name:"1",exact:true}).waitFor({timeout:5000});
  assert.equal(orderRequests,0);
  await page.goto(origin+"/painel?secao=produtos",{waitUntil:"domcontentloaded"});
  await page.locator(".vt-product-list tbody tr").first().waitFor();
  assert.equal(orderRequests,0);
  await page.goto(origin+"/painel?secao=pedidos",{waitUntil:"domcontentloaded"});
  await page.getByRole("button",{name:/Ver pedido de Carla Teste/}).waitFor();
  assert.equal(orderRequests,1);
  console.log("CATEGORIES_INDEPENDENT_LOADING OK");
  console.log("ORDERS_ON_DEMAND OK");
 } finally {
  releaseProducts();
  await page.unroute(productsRoute);
  await page.unroute(categoriesRoute);
  await page.unroute(ordersRoute);
 }
}
module.exports = { checkCategoriesDuringProductLoad };
