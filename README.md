# microservices-app-source

The **GitOps Store**: a small MERN shop used to demonstrate a full CI/CD pipeline.

| Part | Tech | What it shows |
|---|---|---|
| `frontend/` | React (Vite), served by nginx | product list, "Buy", add product, live status of each service |
| `backend/` | Node.js + Express | REST API, Prometheus metrics at `/metrics`, health checks |
| MongoDB | official `mongo` image | products and orders |
| Redis | official `redis` image | caches the product list (the page shows "from Redis cache" or "from MongoDB") |
| Kafka | official `apache/kafka` image | "Buy" publishes an `order-created` event; a consumer takes the stock and marks the order processed |

Deployment (Helm chart, Argo CD, Terraform, Ansible) lives in
[gitops-infrastructure](https://github.com/srikanthm7710-glitch/gitops-infrastructure).

## Run it on your PC

```powershell
docker compose up --build -d     # then open http://localhost:8080
docker compose down              # stop (add -v to also delete the data)
```

## API

| Method | Path | |
|---|---|---|
| GET | `/api/health` | status of MongoDB, Redis, Kafka; which pod answered; version |
| GET | `/api/health/live`, `/api/health/ready` | Kubernetes probes |
| GET | `/api/products` | list (`source` says cache or database) |
| POST | `/api/products` | `{ "name", "price", "stock" }` |
| GET | `/api/orders` | latest 15 orders |
| POST | `/api/orders` | `{ "productId", "quantity" }` → `202`, processed via Kafka |
| GET | `/metrics` | Prometheus metrics |

## CI/CD (`.github/workflows/ci.yaml`)

On every push to `main`:
1. **Test**: backend unit tests (Jest), frontend build.
2. **Images**: build both images, scan with Trivy (fails on fixable CRITICAL issues), push to
   `ghcr.io/srikanthm7710-glitch/gitops-store-{backend,frontend}` tagged with the commit.
3. **Deploy**: write the new tag into `gitops-infrastructure/helm/gitops-store/values-eks.yaml`.
   Argo CD in the cluster applies it.

Pull requests run steps 1–2 without pushing anything.

## Notes

- `backend/src/kafkajsPatch.js` fixes a CPU bug in kafkajs 2.2.4 (an idle 1 ms timer loop that
  kept every backend pod busy and stopped the autoscaler from scaling down).
- Product names are unique, so several backend pods starting at once add the sample products only once.
