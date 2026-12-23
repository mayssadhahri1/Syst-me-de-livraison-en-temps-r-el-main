// Test de charge k6 : fait monter le CPU pour montrer l'autoscaling.
//   kubectl -n livraison run k6 --rm -i --restart=Never --labels=sidecar.istio.io/inject=false \
//     --image=grafana/k6:1.2.3 -- run - < tests/charge.js
import http from "k6/http";
import { check, sleep } from "k6";

const BASE = __ENV.BASE_URL || "http://frontend:8080/api";

export const options = {
  stages: [
    { duration: "1m", target: 100 },
    { duration: "3m", target: 200 },
    { duration: "30s", target: 0 },
  ],
  thresholds: { http_req_failed: ["rate<0.05"], http_req_duration: ["p(95)<1500"] },
};

export default function () {
  check(http.get(`${BASE}/orders`), { "liste 200": r => r.status === 200 });
  if (Math.random() < 0.02) {
    const res = http.post(`${BASE}/orders`, JSON.stringify({ product: "Test de charge", quantity: 1 }),
      { headers: { "Content-Type": "application/json" } });
    check(res, { "création 201": r => r.status === 201 });
  }
  sleep(0.1);
}
