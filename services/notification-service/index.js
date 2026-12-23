// Notification Service : transforme les événements Kafka en notifications pour le client.
process.env.SERVICE_NAME ||= "notification-service";
const express = require("express");
const {
    envInt, createPool, migrate, addOpsRoutes, startGrpcServer,
    TOPICS, createKafka, ensureTopics, startConsumer, onShutdown, log, metrics,
} = require("@livraison/common");
const { SCHEMA, messageFor } = require("./messages");

const sent = new metrics.client.Counter({
    name: "notifications_sent_total", help: "Notifications créées", labelNames: ["status"],
});

async function main() {
    const pool = createPool();
    const kafka = createKafka();
    let consumer;

    const app = express();
    addOpsRoutes(app, {
        required: { postgres: () => pool.query("SELECT 1") },
        optional: { kafka: () => Boolean(consumer?.isConnected()) },
    });
    const http = app.listen(envInt("HTTP_PORT", 8080));

    await migrate(pool, SCHEMA);
    // gRPC démarre avant Kafka : les lectures restent possibles si Kafka est lent ou en panne.
    const { server } = await startGrpcServer("NotificationService", {
        async ListNotifications({ orderId, limit }) {
            const { rows } = await pool.query(
                `SELECT * FROM notifications.notifications WHERE $1 = 0 OR order_id = $1
                 ORDER BY id DESC LIMIT $2`, [orderId, Math.min(limit || 20, 100)]);
            return {
                notifications: rows.map(r => ({
                    id: r.id, orderId: r.order_id, status: r.status, message: r.message,
                    createdAt: r.created_at.toISOString(),
                })),
            };
        },
    }, envInt("GRPC_PORT", 50051));

    await ensureTopics(kafka);

    // Une seule notification par commande et par statut (contrainte UNIQUE).
    async function notify(event) {
        const message = messageFor(event);
        if (!message) return;
        const { rowCount } = await pool.query(
            `INSERT INTO notifications.notifications (order_id, status, message) VALUES ($1, $2, $3)
             ON CONFLICT DO NOTHING`, [event.orderId, event.status, message]);
        if (rowCount) sent.inc({ status: event.status });
    }
    consumer = await startConsumer(kafka, "notification-service", {
        [TOPICS.ORDER_CREATED]: order => notify({ orderId: order.id, status: "pending" }),
        [TOPICS.DELIVERY_UPDATED]: notify,
    });

    log.info("Notification Service démarré");
    onShutdown([
        () => new Promise(r => server.tryShutdown(r)), () => consumer.disconnect(),
        () => http.close(), () => pool.end(),
    ]);
}

main().catch(err => { log.error("Démarrage impossible", err); process.exit(1); });
