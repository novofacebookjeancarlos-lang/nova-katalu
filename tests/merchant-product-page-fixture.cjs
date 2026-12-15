function matchesProduct(product, category, visibility, term, variants) {
  if (category != null && product.category_id !== category) return false;
  if (visibility === "archived" ? product.archived_at == null : product.archived_at != null) return false;
  if (visibility === "visible" && product.visible !== true) return false;
  if (visibility === "hidden" && product.visible !== false) return false;
  return term === "" || [product.name, product.sku, product.barcode, ...variants.map(v => v.sku)]
    .some(value => value?.toLowerCase().includes(term));
}

function merchantProductPageFixture(route, fixtures, accountAllowed, userId) {
  const request = route.request();
  const { shop, page_offset: offset, category, visibility, sort_by: sort, phrase } = request.postDataJSON();
  const owner = fixtures.stores.some(store => store.id === shop && store.owner_id === userId);
  if (!accountAllowed || !owner || request.headers().authorization !== "Bearer test-token") {
    return route.fulfill({ status: 403, json: { code: "42501", message: "MERCHANT_PRODUCT_PAGE_ACCESS_DENIED" } });
  }

  const term = (phrase ?? "").toLowerCase();
  if (!Number.isInteger(offset) || offset < 0 || offset > 100000 || [...term].length > 250) {
    return route.fulfill({ status: 400, json: { code: "22023", message: "MERCHANT_PRODUCT_PAGE_INVALID_FILTER" } });
  }

  const rows = fixtures.products.filter(product => product.store_id === shop)
    .map(product => ({
      product,
      variants: fixtures.variants.filter(v => v.store_id === shop && v.product_id === product.id),
    }))
    .filter(({ product, variants }) => matchesProduct(product, category, visibility, term, variants))
    .sort(({ product: a }, { product: b }) =>
      (sort === "price" ? a.price_cents - b.price_cents : a.name.localeCompare(b.name, "en")) ||
      a.id.localeCompare(b.id))
    .slice(offset, offset + 51)
    .map(({ product, variants }) => {
      const { id, name, price_cents, photos, visible } = product;
      return {
        id, name, price_cents, photos, visible,
        category_id: product.category_id ?? null,
        sale_price_cents: product.sale_price_cents ?? null,
        archived_at: product.archived_at ?? null,
        sku: product.sku ?? null,
        variants: variants.sort((a, b) => a.id.localeCompare(b.id))
          .map(v => ({ stock: v.stock, photo: v.photo ?? null })),
      };
    });

  return route.fulfill({ json: rows });
}

module.exports = { merchantProductPageFixture };
