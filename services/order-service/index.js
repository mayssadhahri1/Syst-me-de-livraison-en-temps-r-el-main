// Order Service : crée les commandes, les stocke dans PostgreSQL et publie "orders.created" dans Kafka.
process.env.SERVICE_NAME ||= "order-service";
const express = require("express");
const {
    envInt, createPool, migrate, addOpsRoutes, startGrpcServer, GrpcError, grpc,
    TOPICS, createKafka, ensureTopics, createProducer, startConsumer, onShutdown, log, metrics,
} = require("@livraison/common");
const { SCHEMA, validateOrder, statusRank, toOrder } = require("./orders");

const ordersCreated = new metrics.client.Counter({ name: "orders_created_total", help: "Commandes créées" });

async function main() {
    const pool = createPool();
    const kafka = createKafka();
    let consumer, producer;

    const app = express();
    addOpsRoutes(app, {
        required: { postgres: () => pool.query("SELECT 1") },
        optional: { kafka: () => Boolean(consumer?.isConnected()) },
    });
    const http = app.listen(envInt("HTTP_PORT", 8080));

    await migrate(pool, SCHEMA);
    // Patron "outbox" : la commande est d'abord enregistrée avec published = false,
    // puis publiée. Si Kafka est en panne, elle sera publiée plus tard : rien n'est perdu.
    let publishing = false;
    async function publishPending() {
        if (publishing || !producer) return;
        publishing = true;
        try {
            const { rows } = await pool.query("SELECT * FROM orders.orders WHERE NOT published ORDER BY id LIMIT 100");
            for (const row of rows) {
                await producer.send(TOPICS.ORDER_CREATED, row.id, toOrder(row));
                await pool.query("UPDATE orders.orders SET published = TRUE WHERE id = $1", [row.id]);
            }
        } catch (err) {
            log.error("Publication Kafka différée", err);
        } finally {
            publishing = false;
        }
    }

    // gRPC démarre avant Kafka : les lectures restent possibles si Kafka est lent ou en panne.
    const { server } = await startGrpcServer("OrderService", {
        async CreateOrder(request) {
            const { product, quantity, address } = validateOrder(request);
            const { rows } = await pool.query(
                "INSERT INTO orders.orders (product, quantity, address) VALUES ($1, $2, $3) RETURNING *",
                [product, quantity, address]);
            ordersCreated.inc();
            log.info("Commande créée", { orderId: rows[0].id });
            publishPending();
            return toOrder(rows[0]);
        },
        async GetOrder({ id }) {
            const { rows } = await pool.query("SELECT * FROM orders.orders WHERE id = $1", [id]);
            if (!rows.length) throw new GrpcError(grpc.status.NOT_FOUND, "Order not found");
            return toOrder(rows[0]);
        },
        async ListOrders({ limit }) {
            const { rows } = await pool.query(
                "SELECT * FROM orders.orders ORDER BY id DESC LIMIT $1", [Math.min(limit || 50, 200)]);
            return { orders: rows.map(toOrder) };
        },
    }, envInt("GRPC_PORT", 50051));

    await ensureTopics(kafka);
    producer = await createProducer(kafka);

    const outbox = setInterval(publishPending, 1000);

    consumer = await startConsumer(kafka, "order-service", {
        // Le statut ne peut qu'avancer : un message relu ou en retard est sans effet.
        [TOPICS.DELIVERY_UPDATED]: ({ orderId, status }) => pool.query(
            "UPDATE orders.orders SET status = $2, status_rank = $3 WHERE id = $1 AND status_rank < $3",
            [orderId, status, statusRank(status)]),
    });

    log.info("Order Service démarré");
    onShutdown([
        () => new Promise(r => server.tryShutdown(r)),
        () => clearInterval(outbox), () => consumer.disconnect(), () => producer.disconnect(),
        () => http.close(), () => pool.end(),
    ]);
}

main().catch(err => { log.error("Démarrage impossible", err); process.exit(1); });
