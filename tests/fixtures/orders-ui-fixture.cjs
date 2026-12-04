// Deterministic orders, editor, image and billing responses used by the merchant journey.
const assert = require("node:assert/strict");

const fixtureOrder = {
  id: "order-a", customer_id: "customer-a", order_code: "KT-1098", channel: "whatsapp", status: "requested", buyer: "Mariana Ramos",
  buyer_phone: "5562999990000", total_cents: 19800, created_at: new Date(Date.now() - 86400000).toISOString(), confirmed_at: null,
  items: [{ variant: "v1", name: "Camiseta de algodão", label: "Preto · M", quantity: 2, price_cents: 9900 }],
  catalog_checkout: { payment: "pix", fulfillment: "pickup", pickup_address: "Rua das Flores, 120" },
};
async function fixture(page, base) {
  const orders = [structuredClone(fixtureOrder), ...Array.from({ length: 13 }, (_, i) => ({
    ...fixtureOrder, id: "other-" + i, buyer: "Cliente " + (i + 1), order_code: "KT-" + (i + 1),
    channel: "online", status: "paid", created_at: new Date(Date.now() - (i < 8 ? 2 : 12) * 86400000).toISOString(),
  }))];
  const products = [{ id: "item-a", name: "Camiseta de algodão", sku: "CAM-101", barcode: null, category_id: "clothes", visible: true,
    price_cents: 9900, sale_price_cents: 7900, photos: ["/store-demos/moda-4-1.webp"], variants: [{ id: "v1", name: "Padrão", label: "Padrão", stock: 12 }] }];
  const expense = {id:"expense-a",description:"Embalagens",amount_cents:2500,due_date:"2026-12-12",paid_date:null};
  const productWrites = [];
  const calls = [];
  const settingsWrites=[];
  let publishAttempts=0;
  const store = { id: "demo-shop", slug: "demo-shop", draft: { name: "Ateliê Exemplo" }, onboarding_step: 7 };
  let fail = true;
  await page.addInitScript(() => localStorage.setItem("sb-vitrina-test-auth-token", JSON.stringify({
    access_token: "test-token", token_type: "bearer", refresh_token: "test", expires_at: Math.floor(Date.now() / 1000) + 3600,
    user: { id: "demo-user", aud: "authenticated", email: "demo@example.test" },
  })));
  await page.route("https://vitrina-test.supabase.co/**", async route => {
    const key = new URL(route.request().url()).pathname.split("/").at(-1);
    if(key==="control_account_allowed")return route.fulfill({json:true});
    if(key==="stores"&&route.request().method()==="PATCH"){
      const body=route.request().postDataJSON();
      assert.equal(new URL(route.request().url()).searchParams.get("id"),"eq.demo-shop");
      settingsWrites.push(body.draft);
      Object.assign(store,body);
      return route.fulfill({status:204});
    }
    if(key==="publish_store"){
      assert.deepEqual(route.request().postDataJSON(),{shop:store.id});
      publishAttempts++;
      if(publishAttempts===1)return route.fulfill({status:400,json:{message:"Falha de publicação simulada."}});
      return route.fulfill({json:null});
    }
    if (key === "confirm_whatsapp_order") {
      calls.push(route.request().postDataJSON());
      assert.deepEqual(calls.at(-1), { shop: store.id, order_id: fixtureOrder.id });
      if (fail) {
        fail = false;
        return route.fulfill({ status: 400, json: { message: "Falha de confirmação para teste." } });
      }
      await new Promise(resolve => setTimeout(resolve, 450));
      orders[0].confirmed_at = "2026-12-02T14:00:00Z";
      return route.fulfill({ json: null });
    }
    if (key === "products" && route.request().method() === "PATCH") {
      const filters = new URL(route.request().url()).searchParams;
      assert.equal(filters.get("store_id"), "eq.demo-shop");
      assert.equal(filters.get("id"), "in.(item-a)");
      const update = route.request().postDataJSON();
      productWrites.push(update);
      Object.assign(products[0], update);
      return route.fulfill({ status: 204 });
    }
    if (key === "catalog_expenses") {
      const filters = new URL(route.request().url()).searchParams;
      assert.equal(filters.get("store_id"), "eq.demo-shop");
      if (route.request().method() === "PATCH") {
        assert.equal(filters.get("id"), "eq.expense-a");
        Object.assign(expense, route.request().postDataJSON());
        return route.fulfill({ json: {id:expense.id} });
      }
      const paid = filters.get("paid_date");
      return route.fulfill({json: paid === "is.null" && expense.paid_date || paid === "not.is.null" && !expense.paid_date ? [] : [expense]});
    }
    if (key === "catalog_finance_summary") return route.fulfill({
      json:{revenue_cents:9900,sale_count:1,paid_expenses_cents:expense.paid_date?2500:0,open_cents:expense.paid_date?0:2500,overdue_cents:0}
    });
    const tables = { products, customers: [{ id: "customer-a", name: "Mariana Ramos", phone: null, email: null }], categories: [{id: "clothes", name: "Moda"}], stores: [store], subscriptions: [{ store_id: store.id, status: "active", paid_until: "2099-01-01" }], merchant_paid_access: true, orders };
    return route.fulfill({ json: tables[key] ?? [] });
  });
  await page.route(base+"/api/media",route=>{
    assert.equal(route.request().method(),"POST");
    assert.equal(route.request().headers()["x-shop"],store.id);
    return route.fulfill({json:{url:"/store-demos/moda-4-2.webp"}});
  });
  return { calls, productWrites,settingsWrites };
}


module.exports = {fixture};
