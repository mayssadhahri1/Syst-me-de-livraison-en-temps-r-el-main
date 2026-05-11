const express = require("express");
const bodyParser = require("body-parser");

const app = express();
const PORT = 3000;

// Middleware
app.use(bodyParser.json());

// ========================
// 🟢 DONNÉES SIMPLES (simulation DB)
// ========================
let orders = [];

// ========================
// 🔵 REST API
// ========================

// POST /orders → créer une commande
app.post("/orders", (req, res) => {
    const { product, quantity } = req.body;

    const newOrder = {
        id: orders.length + 1,
        product,
        quantity,
        status: "pending"
    };

    orders.push(newOrder);
    console.log("Order created:", newOrder);

    res.json({
        message: "Order created successfully",
        order: newOrder
    });
});

// GET /orders → voir toutes les commandes
app.get("/orders", (req, res) => {
    res.json(orders);
});

// GET /orders/:id → voir une commande
app.get("/orders/:id", (req, res) => {
    const order = orders.find(o => o.id == req.params.id);

    if (!order) {
        return res.status(404).json({ message: "Order not found" });
    }

    res.json(order);
});

// ========================
// 🟣 GRAPHQL (simple simulation)
// ========================
app.post("/graphql", (req, res) => {
    const { query } = req.body;

    console.log("GraphQL query received:", query);

    if (query.includes("order")) {
        return res.json({
            data: {
                order: {
                    id: 1,
                    status: "pending"
                }
            }
        });
    }

    res.json({ message: "Invalid query" });
});

// ========================
// 🔴 gRPC (simulation placeholder)
// ========================
function callOrderServiceGRPC() {
    console.log("Calling Order Service via gRPC...");
}

// ========================
// 🚀 START SERVER
// ========================
app.listen(PORT, () => {
    console.log(`🚀 API Gateway running on http://localhost:${PORT}`);
}); // ← accolade et parenthèse manquantes ajoutées ici