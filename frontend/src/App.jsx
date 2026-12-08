import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

const UI_VERSION = import.meta.env.VITE_APP_VERSION || 'dev';
const money = (n) => `$${Number(n).toFixed(2)}`;

function ServiceStatus({ name, state }) {
  return (
    <span className={`pill ${state === 'up' ? 'up' : 'down'}`} title={`${name} is ${state || 'unknown'}`}>
      <span className="dot" />
      {name}
    </span>
  );
}

export default function App() {
  const [health, setHealth] = useState(null);
  const [products, setProducts] = useState([]);
  const [source, setSource] = useState(null);
  const [loadMs, setLoadMs] = useState(null);
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [buying, setBuying] = useState(null);
  const [form, setForm] = useState({ name: '', price: '', stock: '10' });
  const processedCount = useRef(-1);

  const loadProducts = useCallback(async () => {
    const started = performance.now();
    const data = await api.getProducts();
    setLoadMs(Math.round(performance.now() - started));
    setProducts(data.products);
    setSource(data.source);
  }, []);

  const loadOrders = useCallback(async () => {
    const list = await api.getOrders();
    setOrders(list);
    // When the Kafka consumer finishes an order, stock changes: reload the product list.
    const done = list.filter((o) => o.status !== 'pending').length;
    if (processedCount.current !== -1 && done !== processedCount.current) await loadProducts();
    processedCount.current = done;
  }, [loadProducts]);

  const loadHealth = useCallback(async () => setHealth(await api.getHealth()), []);

  const run = async (fn) => {
    try {
      setError('');
      await fn();
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    run(() => Promise.all([loadProducts(), loadOrders(), loadHealth()]));
    const timer = setInterval(() => {
      loadOrders().catch(() => {});
      loadHealth().catch(() => setHealth(null));
    }, 2000);
    return () => clearInterval(timer);
  }, [loadProducts, loadOrders, loadHealth]);

  const buy = (product) =>
    run(async () => {
      setBuying(product._id);
      try {
        await api.createOrder(product._id, 1);
        await loadOrders();
      } finally {
        setBuying(null);
      }
    });

  const addProduct = (e) => {
    e.preventDefault();
    run(async () => {
      await api.createProduct({ name: form.name, price: Number(form.price), stock: Number(form.stock) });
      setForm({ name: '', price: '', stock: '10' });
      await loadProducts();
    });
  };

  const services = health?.services || {};

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <h1>GitOps Store — live on AWS</h1>
          <p className="muted">A small MERN shop running on Kubernetes</p>
        </div>
        <div className="status">
          <ServiceStatus name="MongoDB" state={services.mongo} />
          <ServiceStatus name="Redis" state={services.redis} />
          <ServiceStatus name="Kafka" state={services.kafka} />
        </div>
      </header>

      <div className="meta muted">
        API pod <code>{health?.pod || '—'}</code> · API version <code>{health?.version || '—'}</code> · UI
        version <code>{UI_VERSION}</code>
      </div>

      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Products</h2>
          <div className="section-tools">
            {source && (
              <span className={`badge ${source}`} title="Where the backend got the product list">
                from {source === 'cache' ? 'Redis cache' : 'MongoDB'} · {loadMs} ms
              </span>
            )}
            <button className="secondary" onClick={() => run(loadProducts)}>
              Refresh
            </button>
          </div>
        </div>
        <div className="grid">
          {products.map((p) => (
            <article key={p._id} className="product">
              <h3>{p.name}</h3>
              <div className="price">{money(p.price)}</div>
              <div className={`stock ${p.stock === 0 ? 'out' : ''}`}>
                {p.stock === 0 ? 'Out of stock' : `${p.stock} in stock`}
              </div>
              <button disabled={p.stock === 0 || buying === p._id} onClick={() => buy(p)}>
                {buying === p._id ? 'Ordering…' : 'Buy'}
              </button>
            </article>
          ))}
          {products.length === 0 && <p className="muted">No products yet.</p>}
        </div>
      </section>

      <div className="columns">
        <section className="card">
          <h2>Add a product</h2>
          <form onSubmit={addProduct} className="form">
            <label>
              Name
              <input
                required
                maxLength={100}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </label>
            <label>
              Price ($)
              <input
                required
                type="number"
                min="0"
                step="0.01"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
              />
            </label>
            <label>
              Stock
              <input
                required
                type="number"
                min="0"
                step="1"
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
              />
            </label>
            <button type="submit">Add product</button>
          </form>
        </section>

        <section className="card">
          <h2>Recent orders</h2>
          <p className="muted small">
            “Buy” saves the order as <b>pending</b> and sends an event to Kafka. A Kafka consumer then takes the stock
            and marks it <b>processed</b>.
          </p>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Processed by</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o._id}>
                    <td>{o.productName}</td>
                    <td>{money(o.total)}</td>
                    <td>
                      <span className={`badge ${o.status}`}>{o.status}</span>
                    </td>
                    <td>
                      <code>{o.processedBy || '—'}</code>
                    </td>
                  </tr>
                ))}
                {orders.length === 0 && (
                  <tr>
                    <td colSpan="4" className="muted">
                      No orders yet. Click “Buy” on a product.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
