const client = require("prom-client");

client.collectDefaultMetrics();

const httpDuration = new client.Histogram({
    name: "http_request_duration_seconds",
    help: "Durée des requêtes HTTP",
    labelNames: ["method", "route", "status"],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
});
const grpcDuration = new client.Histogram({
    name: "grpc_server_duration_seconds",
    help: "Durée des appels gRPC côté serveur",
    labelNames: ["method", "code"],
    buckets: [0.001, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
});
const kafkaProduced = new client.Counter({
    name: "kafka_messages_produced_total", help: "Messages Kafka publiés", labelNames: ["topic"],
});
const kafkaConsumed = new client.Counter({
    name: "kafka_messages_consumed_total", help: "Messages Kafka consommés", labelNames: ["topic", "result"],
});

// Middleware Express : le label "route" utilise le modèle (/orders/:id),
// jamais l'URL réelle, pour garder un nombre de séries borné.
function httpMetrics(req, res, next) {
    const end = httpDuration.startTimer();
    res.on("finish", () => {
        if (req.path === "/metrics" || req.path.startsWith("/health")) return;
        end({ method: req.method, route: req.route?.path ?? "inconnue", status: res.statusCode });
    });
    next();
}

module.exports = { client, httpMetrics, grpcDuration, kafkaProduced, kafkaConsumed };
