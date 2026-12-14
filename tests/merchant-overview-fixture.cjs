function merchantOverviewFixture({ products = [], orders = [], categories = [] } = {}) {
  const sold = orders.filter(order => order.status === "paid" || (order.status === "requested" && order.confirmed_at));
  const visible = products.filter(product => product.visible);
  return {
    orders: orders.length,
    pending: orders.filter(order => order.status === "requested" && !order.confirmed_at).length,
    sold: sold.length,
    revenue: sold.reduce((sum, order) => sum + order.total_cents, 0),
    products: products.length,
    visible: visible.length,
    categories: categories.length,
    daily: [],
    recent: orders.slice(0,6).map(order => ({ order_code: null, confirmed_at: null, ...order })),
    featured: visible.slice(0,3).map(product => ({ id: product.id, name: product.name, photo: product.photos?.[0] ?? null })),
  };
}
module.exports = { merchantOverviewFixture };
