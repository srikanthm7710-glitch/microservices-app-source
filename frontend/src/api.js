// Calls go to /api on the same address; nginx (or the Ingress) forwards them to the backend.
async function request(path, options = {}) {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Request failed (${res.status})`);
  return body;
}

export const api = {
  getHealth: () => request('/health'),
  getProducts: () => request('/products'),
  createProduct: (product) => request('/products', { method: 'POST', body: JSON.stringify(product) }),
  getOrders: () => request('/orders'),
  createOrder: (productId, quantity = 1) =>
    request('/orders', { method: 'POST', body: JSON.stringify({ productId, quantity }) }),
};
