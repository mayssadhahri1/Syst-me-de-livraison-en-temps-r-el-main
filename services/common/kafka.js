const { Kafka, logLevel } = require("kafkajs");
const { env, envInt } = require("./config");
const log = require("./logger");
const { retry } = require("./retry");
const { kafkaProduced, kafkaConsumed } = require("./metrics");

const TOPICS = { ORDER_CREATED: "orders.created", DELIVERY_UPDATED: "deliveries.updated" };

function createKafka() {
    return new Kafka({
        clientId: env("SERVICE_NAME"),
        brokers: env("KAFKA_BROKERS").split(","),
        ssl: env("KAFKA_SSL", "false") === "true",
        logLevel: logLevel.ERROR,
    });
}

async function ensureTopics(kafka) {
    await retry("Kafka", async () => {
        const admin = kafka.admin();
        try {
            await admin.connect();
            const existing = await admin.listTopics();
            const missing = Object.values(TOPICS).filter(t => !existing.includes(t));
            if (missing.length) {
                await admin.createTopics({
                    waitForLeaders: true,
                    topics: missing.map(topic => ({
                        topic,
                        numPartitions: envInt("KAFKA_PARTITIONS", 3),
                        replicationFactor: envInt("KAFKA_REPLICATION", 1),
                    })),
                });
            }
        } finally {
            await admin.disconnect().catch(() => {});
        }
    });
}

async function createProducer(kafka) {
    const producer = kafka.producer({ allowAutoTopicCreation: false });
    await retry("Kafka (producteur)", () => producer.connect());
    return {
        // La clé = id de commande : tous les événements d'une commande
        // vont dans la même partition et restent donc ordonnés.
        async send(topic, key, value) {
            await producer.send({ topic, messages: [{ key: String(key), value: JSON.stringify(value) }] });
            kafkaProduced.inc({ topic });
        },
        disconnect: () => producer.disconnect(),
    };
}

/** handlers : { topic: async (event) => {} }. Livraison "au moins une fois" : les handlers sont idempotents. */
async function startConsumer(kafka, groupId, handlers, { fromBeginning = true } = {}) {
    const consumer = kafka.consumer({ groupId, allowAutoTopicCreation: false, maxWaitTimeInMs: 300 });
    let connected = false;
    consumer.on(consumer.events.GROUP_JOIN, () => { connected = true; });
    consumer.on(consumer.events.DISCONNECT, () => { connected = false; });
    consumer.on(consumer.events.CRASH, e => {
        connected = false;
        log.error("Consommateur Kafka arrêté", e.payload.error);
        // Erreur définitive : on quitte, Kubernetes redémarre le conteneur.
        if (!e.payload.restart) process.exit(1);
    });

    await retry("Kafka (consommateur)", async () => {
        await consumer.connect();
        await consumer.subscribe({ topics: Object.keys(handlers), fromBeginning });
    });
    await consumer.run({
        eachMessage: async ({ topic, message }) => {
            let event;
            try {
                event = JSON.parse(message.value.toString());
            } catch (err) {
                // Message illisible : on l'ignore pour ne pas bloquer la partition.
                kafkaConsumed.inc({ topic, result: "invalide" });
                return log.error("Message Kafka illisible", err);
            }
            try {
                await handlers[topic](event);
                kafkaConsumed.inc({ topic, result: "ok" });
            } catch (err) {
                kafkaConsumed.inc({ topic, result: "erreur" });
                log.error(`Échec du traitement ${topic}`, err);
                throw err; // kafkajs relit le message
            }
        },
    });
    return { isConnected: () => connected, disconnect: () => consumer.disconnect() };
}

module.exports = { TOPICS, createKafka, ensureTopics, createProducer, startConsumer };
