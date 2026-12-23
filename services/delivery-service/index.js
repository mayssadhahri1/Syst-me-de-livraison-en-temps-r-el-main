// Delivery Service : affecte un livreur à chaque commande, fait avancer la livraison
// (GPS simulé) et publie chaque position dans "deliveries.updated".
process.env.SERVICE_NAME ||= "delivery-service";
const express = require("express");
const {
    envInt, createPool, migrate, addOpsRoutes, startGrpcServer, GrpcError, grpc,
    TOPICS, createKafka, ensureTopics, createProducer, startConsumer, onShutdown, log, metrics,
} = require("@livraison/common");
const { SCHEMA, courierFor, statusFor, toDelivery } = require("./deliveries");

const completed = new metrics.client.Counter({ name: "deliveries_completed_total", help: "Livraisons terminées" });

async function main() {
    const tickMs = envInt("SIM_TICK_MS", 2000);
    const step = envInt("SIM_STEP", 10);
    const pool = createPool();
    const kafka = createKafka();
    let consumer;

    new metrics.client.Gauge({
        name: "deliveries_active", help: "Livraisons en cours",
        async collect() {
            try {
                const { rows } = await pool.query(
                    "SELECT count(*)::int AS n FROM deliveries.deliveries WHERE status <> 'delivered'");
                this.set(rows[0].n);
            } catch { /* base indisponible : signalé par /health/ready */ }
        },
    });

    const app = express();
    addOpsRoutes(app, {
        required: { postgres: () => pool.query("SELECT 1") },
        optional: { kafka: () => Boolean(consumer?.isConnected()) },
    });
    const http = app.listen(envInt("HTTP_PORT", 8080));

    await migrate(pool, SCHEMA);
    // gRPC démarre avant Kafka : les lectures restent possibles si Kafka est lent ou en panne.
    const { server } = await startGrpcServer("DeliveryService", {
        async GetDelivery({ id }) {
            const { rows } = await pool.query("SELECT * FROM deliveries.deliveries WHERE order_id = $1", [id]);
            if (!rows.length) throw new GrpcError(grpc.status.NOT_FOUND, "Delivery not found");
            return toDelivery(rows[0]);
        },
    }, envInt("GRPC_PORT", 50051));

    await ensureTopics(kafka);
    const producer = await createProducer(kafka);
    const publish = row => producer.send(TOPICS.DELIVERY_UPDATED, row.order_id, toDelivery(row));

    consumer = await startConsumer(kafka, "delivery-service", {
        async [TOPICS.ORDER_CREATED]({ id }) {
            // Idempotent : une commande relue ne crée pas de deuxième livraison.
            await pool.query(
                "INSERT INTO deliveries.deliveries (order_id, courier) VALUES ($1, $2) ON CONFLICT DO NOTHING",
                [id, courierFor(id)]);
            const { rows } = await pool.query("SELECT * FROM deliveries.deliveries WHERE order_id = $1", [id]);
            await publish(rows[0]);
        },
    });

    // Avance les livraisons en cours. SKIP LOCKED répartit le travail entre les replicas ;
    // la transaction n'est validée qu'après la publication dans Kafka.
    let ticking = false;
    async function tick() {
        if (ticking) return;
        ticking = true;
        const c = await pool.connect().catch(() => null);
        try {
            if (!c) return;
            await c.query("BEGIN");
            const { rows } = await c.query(
                `SELECT * FROM deliveries.deliveries
                 WHERE status <> 'delivered' AND updated_at <= now() - $1 * interval '1 millisecond'
                 ORDER BY updated_at LIMIT 100 FOR UPDATE SKIP LOCKED`, [tickMs]);
            let done = 0;
            for (const row of rows) {
                const progress = Math.min(row.progress + step, 100);
                const updated = await c.query(
                    `UPDATE deliveries.deliveries SET progress = $2, status = $3, updated_at = now()
                     WHERE order_id = $1 RETURNING *`, [row.order_id, progress, statusFor(progress)]);
                await publish(updated.rows[0]);
                if (progress === 100) done++;
            }
            await c.query("COMMIT");
            completed.inc(done);
        } catch (err) {
            await c.query("ROLLBACK").catch(() => {});
            log.error("Mise à jour des livraisons différée", err);
        } finally {
            c?.release();
            ticking = false;
        }
    }
    const timer = setInterval(tick, Math.max(200, Math.floor(tickMs / 2)));

    log.info("Delivery Service démarré");
    onShutdown([
        () => clearInterval(timer), () => new Promise(r => server.tryShutdown(r)),
        () => consumer.disconnect(), () => producer.disconnect(), () => http.close(), () => pool.end(),
    ]);
}

main().catch(err => { log.error("Démarrage impossible", err); process.exit(1); });
