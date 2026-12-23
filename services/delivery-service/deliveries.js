// Logique de livraison (fonctions pures, testables).
const COURIERS = ["Ahmed", "Sarra", "Youssef", "Ines", "Karim", "Nour"];

// Trajet simulé dans Sousse : dépôt -> client.
const DEPOT = { lat: 35.8256, lng: 10.6084 };

const SCHEMA = `
    CREATE SCHEMA IF NOT EXISTS deliveries;
    CREATE TABLE IF NOT EXISTS deliveries.deliveries (
        order_id   INTEGER PRIMARY KEY,
        courier    TEXT NOT NULL,
        status     TEXT NOT NULL DEFAULT 'assigned',
        progress   INTEGER NOT NULL DEFAULT 0,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS deliveries_active ON deliveries.deliveries (updated_at) WHERE status <> 'delivered';`;

const courierFor = orderId => COURIERS[orderId % COURIERS.length];

function statusFor(progress) {
    if (progress >= 100) return "delivered";
    return progress >= 20 ? "in_transit" : "assigned";
}

// Destination déterministe à partir de l'id : même résultat sur tous les replicas.
function destinationFor(orderId) {
    const angle = (orderId * 137.5 * Math.PI) / 180;
    return { lat: DEPOT.lat + 0.03 * Math.sin(angle), lng: DEPOT.lng + 0.03 * Math.cos(angle) };
}

function positionAt(orderId, progress) {
    const dest = destinationFor(orderId);
    const ratio = Math.min(progress, 100) / 100;
    const at = (from, to) => Number((from + (to - from) * ratio).toFixed(6));
    return { lat: at(DEPOT.lat, dest.lat), lng: at(DEPOT.lng, dest.lng) };
}

const toDelivery = row => ({
    orderId: row.order_id, courier: row.courier, status: row.status, progress: row.progress,
    ...positionAt(row.order_id, row.progress), updatedAt: row.updated_at.toISOString(),
});

module.exports = { SCHEMA, courierFor, statusFor, positionAt, toDelivery };
