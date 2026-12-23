// Tests de la gateway avec de faux services gRPC.
const test = require("node:test");
const assert = require("node:assert");
const { grpc } = require("@livraison/common");
const { createApp } = require("./app");

const order = { id: 1, product: "Pizza", quantity: 2, address: "Sousse", status: "pending", createdAt: "2026-01-01T00:00:00.000Z" };
const notFound = () => Object.assign(new Error("nf"), { code: grpc.status.NOT_FOUND, details: "Order not found" });
const services = {
    orders: async (method, req) => {
        if (method === "CreateOrder") return { ...order, ...req };
        if (method === "ListOrders") return { orders: [order] };
        if (req.id !== 1) throw notFound();
        return order;
    },
    deliveries: async () => { throw notFound(); },
    notifications: async () => { throw Object.assign(new Error("ko"), { code: grpc.status.UNAVAILABLE }); },
};

let base, server, ready = false;
test.before(async () => {
    server = createApp({ services, sse: {}, checks: { required: { test: () => ready }, optional: { kafka: () => false } } }).listen(0);
    await new Promise(r => server.once("listening", r));
    base = `http://127.0.0.1:${server.address().port}`;
});
test.after(() => server.close());
const post = (path, body) => fetch(base + path, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

test("REST : création, liste et lecture", async () => {
    const created = await post("/orders", { product: "Pizza", quantity: 2 });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).order.product, "Pizza");
    assert.equal((await (await fetch(`${base}/orders`)).json()).length, 1);
    assert.equal((await fetch(`${base}/orders/1`)).status, 200);
});
test("REST : erreurs 400, 404 et 503", async () => {
    assert.equal((await post("/orders", { product: "Pizza", quantity: "2" })).status, 400);
    assert.equal((await fetch(`${base}/orders/99`)).status, 404);
    assert.equal((await fetch(`${base}/orders/abc`)).status, 404);
    assert.equal((await fetch(`${base}/notifications`)).status, 503);
});
test("GraphQL : requête, livraison absente = null", async () => {
    const res = await (await post("/graphql", { query: "{ order(id: 1) { product delivery { courier } } }" })).json();
    assert.deepEqual(res.data.order, { product: "Pizza", delivery: null });
});
test("santé et métriques", async () => {
    assert.equal((await fetch(`${base}/health/live`)).status, 200);
    assert.equal((await fetch(`${base}/health/ready`)).status, 503);
    ready = true;
    assert.equal((await fetch(`${base}/health/ready`)).status, 200);
    assert.match(await (await fetch(`${base}/metrics`)).text(), /http_request_duration_seconds_bucket\{.*route="\/orders\/:id"/);
});
