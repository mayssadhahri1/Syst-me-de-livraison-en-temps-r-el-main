const express = require("express");
const { graphql, buildSchema } = require("graphql");
const { addOpsRoutes, grpc, log, metrics } = require("@livraison/common");

const schema = buildSchema(`
    type Order { id: Int!, product: String!, quantity: Int!, address: String!, status: String!, createdAt: String!, delivery: Delivery }
    type Delivery { orderId: Int!, courier: String!, status: String!, progress: Int!, lat: Float!, lng: Float!, updatedAt: String! }
    type Notification { id: Int!, orderId: Int!, status: String!, message: String!, createdAt: String! }
    type Query {
        orders(limit: Int): [Order!]!
        order(id: Int!): Order
        notifications(orderId: Int, limit: Int): [Notification!]!
    }
    type Mutation { createOrder(product: String!, quantity: Int!, address: String): Order! }
`);

const HTTP_STATUS = {
    [grpc.status.INVALID_ARGUMENT]: 400,
    [grpc.status.NOT_FOUND]: 404,
    [grpc.status.UNAVAILABLE]: 503,
    [grpc.status.DEADLINE_EXCEEDED]: 504,
};

/**
 * services : { orders, deliveries, notifications } = clients gRPC (methode, requete) => Promise
 * sse      : diffuseur temps réel (voir realtime.js)
 */
function createApp({ services, sse, checks }) {
    const { orders, deliveries, notifications } = services;
    const app = express();
    app.disable("x-powered-by");
    app.use(express.json({ limit: "50kb" }));
    app.use(metrics.httpMetrics);
    addOpsRoutes(app, checks);

    const parseId = value => (/^\d{1,9}$/.test(value) ? Number(value) : 0);
    const orNull = promise => promise.catch(err => {
        if (err.code === grpc.status.NOT_FOUND) return null;
        throw err;
    });

    // ========================
    // REST API
    // ========================

    // POST /orders → créer une commande
    app.post("/orders", async (req, res) => {
        const { product, quantity, address } = req.body ?? {};
        if (typeof product !== "string" || !Number.isInteger(quantity) || (address != null && typeof address !== "string")) {
            return res.status(400).json({ message: "product (texte) et quantity (entier) sont obligatoires" });
        }
        const order = await orders("CreateOrder", { product, quantity, address: address ?? "" });
        res.status(201).json({ message: "Order created successfully", order });
    });

    // GET /orders → voir toutes les commandes
    app.get("/orders", async (req, res) => {
        res.json((await orders("ListOrders", { limit: 50 })).orders);
    });

    // GET /orders/:id → voir une commande
    app.get("/orders/:id", async (req, res) => {
        res.json(await orders("GetOrder", { id: parseId(req.params.id) }));
    });

    // GET /orders/:id/delivery → position du livreur
    app.get("/orders/:id/delivery", async (req, res) => {
        res.json(await deliveries("GetDelivery", { id: parseId(req.params.id) }));
    });

    // GET /notifications?orderId=1
    app.get("/notifications", async (req, res) => {
        const orderId = parseId(String(req.query.orderId ?? ""));
        res.json((await notifications("ListNotifications", { orderId, limit: 20 })).notifications);
    });

    // ========================
    // TEMPS RÉEL (Server-Sent Events)
    // ========================
    app.get("/events", (req, res) => sse.subscribe(req, res));

    // ========================
    // GRAPHQL
    // ========================
    const withDelivery = order => order && {
        ...order, delivery: () => orNull(deliveries("GetDelivery", { id: order.id })),
    };
    const rootValue = {
        orders: async ({ limit }) => (await orders("ListOrders", { limit: limit ?? 50 })).orders.map(withDelivery),
        order: async ({ id }) => withDelivery(await orNull(orders("GetOrder", { id }))),
        notifications: async ({ orderId, limit }) =>
            (await notifications("ListNotifications", { orderId: orderId ?? 0, limit: limit ?? 20 })).notifications,
        createOrder: async ({ product, quantity, address }) =>
            withDelivery(await orders("CreateOrder", { product, quantity, address: address ?? "" })),
    };
    app.post("/graphql", async (req, res) => {
        const { query, variables, operationName } = req.body ?? {};
        if (typeof query !== "string" || query.length > 5000) {
            return res.status(400).json({ errors: [{ message: "Invalid query" }] });
        }
        res.json(await graphql({ schema, source: query, rootValue, variableValues: variables, operationName }));
    });

    app.use((req, res) => res.status(404).json({ message: "Route inconnue" }));

    // Convertit les erreurs gRPC en codes HTTP
    app.use((err, req, res, next) => {
        if (res.headersSent) return next(err);
        const status = HTTP_STATUS[err.code] ?? err.status ?? 500;
        if (status >= 500) log.error(`${req.method} ${req.path}`, err);
        const message = status === 503 || status === 504 ? "Service temporairement indisponible"
            : status === 500 ? "Erreur interne" : err.details ?? err.message;
        res.status(status).json({ message });
    });
    return app;
}

module.exports = { createApp };
