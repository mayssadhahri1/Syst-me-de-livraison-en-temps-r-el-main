const SCHEMA = `
    CREATE SCHEMA IF NOT EXISTS notifications;
    CREATE TABLE IF NOT EXISTS notifications.notifications (
        id         SERIAL PRIMARY KEY,
        order_id   INTEGER NOT NULL,
        status     TEXT NOT NULL,
        message    TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (order_id, status)
    );`;

function messageFor({ orderId, status, courier }) {
    switch (status) {
        case "pending": return `Commande n°${orderId} bien reçue.`;
        case "assigned": return `${courier} prend en charge la commande n°${orderId}.`;
        case "in_transit": return `La commande n°${orderId} est en route avec ${courier}.`;
        case "delivered": return `La commande n°${orderId} est livrée.`;
        default: return null;
    }
}

module.exports = { SCHEMA, messageFor };
