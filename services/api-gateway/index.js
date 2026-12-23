// API Gateway : point d'entrée unique. REST + GraphQL vers les microservices en gRPC,
// et suivi en temps réel (Kafka → navigateur).
process.env.SERVICE_NAME ||= "api-gateway";
const os = require("os");
const {
    env, envInt, createGrpcClient, TOPICS, createKafka, ensureTopics, startConsumer, onShutdown, log,
} = require("@livraison/common");
const { createApp } = require("./app");
const { createSse } = require("./realtime");

async function main() {
    const PORT = envInt("PORT", 3000);
    const services = {
        orders: createGrpcClient("OrderService", env("ORDER_SERVICE_ADDR")),
        deliveries: createGrpcClient("DeliveryService", env("DELIVERY_SERVICE_ADDR")),
        notifications: createGrpcClient("NotificationService", env("NOTIFICATION_SERVICE_ADDR")),
    };
    const sse = createSse();
    let consumer;
    const app = createApp({ services, sse, checks: { optional: { kafka: () => Boolean(consumer?.isConnected()) } } });
    const server = app.listen(PORT, () => log.info(`API Gateway démarrée sur le port ${PORT}`));

    const kafka = createKafka();
    await ensureTopics(kafka);
    // Un groupe par pod : chaque replica reçoit tous les événements pour ses propres navigateurs.
    consumer = await startConsumer(kafka, `api-gateway-${os.hostname()}`, {
        [TOPICS.ORDER_CREATED]: async order => sse.broadcast("order", order),
        [TOPICS.DELIVERY_UPDATED]: async delivery => sse.broadcast("delivery", delivery),
    }, { fromBeginning: false });

    onShutdown([
        () => sse.closeAll(), () => new Promise(r => server.close(r)), () => consumer.disconnect(),
    ]);
}

main().catch(err => { log.error("Démarrage impossible", err); process.exit(1); });
