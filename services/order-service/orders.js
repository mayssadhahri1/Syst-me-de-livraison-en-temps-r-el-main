// Logique métier des commandes (testable sans base de données ni Kafka).
const { GrpcError, grpc } = require("@livraison/common");

const STATUS_ORDER = ["pending", "assigned", "in_transit", "delivered"];

const SCHEMA = `
    CREATE SCHEMA IF NOT EXISTS orders;
    CREATE TABLE IF NOT EXISTS orders.orders (
        id          SERIAL PRIMARY KEY,
        product     TEXT NOT NULL,
        quantity    INTEGER NOT NULL CHECK (quantity > 0),
        address     TEXT NOT NULL,
        status      TEXT NOT NULL DEFAULT 'pending',
        status_rank INTEGER NOT NULL DEFAULT 0,
        published   BOOLEAN NOT NULL DEFAULT FALSE,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS orders_unpublished ON orders.orders (id) WHERE NOT published;`;

function validateOrder({ product, quantity, address }) {
    const clean = { product: (product ?? "").trim(), quantity, address: (address ?? "").trim() || "Non précisée" };
    if (!clean.product || clean.product.length > 200) {
        throw new GrpcError(grpc.status.INVALID_ARGUMENT, "Le produit est obligatoire (200 caractères maximum)");
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) {
        throw new GrpcError(grpc.status.INVALID_ARGUMENT, "La quantité doit être un entier entre 1 et 1000");
    }
    if (clean.address.length > 300) {
        throw new GrpcError(grpc.status.INVALID_ARGUMENT, "Adresse trop longue (300 caractères maximum)");
    }
    return clean;
}

const statusRank = status => STATUS_ORDER.indexOf(status);

const toOrder = row => ({
    id: row.id, product: row.product, quantity: row.quantity, address: row.address,
    status: row.status, createdAt: row.created_at.toISOString(),
});

module.exports = { SCHEMA, validateOrder, statusRank, toOrder };
