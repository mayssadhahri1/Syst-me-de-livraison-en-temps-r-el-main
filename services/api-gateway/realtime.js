const { metrics } = require("@livraison/common");

const clientsGauge = new metrics.client.Gauge({
    name: "realtime_clients", help: "Navigateurs connectés au flux temps réel",
});

// Diffuse les événements Kafka aux navigateurs connectés (Server-Sent Events).
function createSse(heartbeatMs = 15000) {
    const clients = new Set();
    // Un commentaire régulier empêche le Load Balancer de couper la connexion inactive.
    const heartbeat = setInterval(() => clients.forEach(res => res.write(": ping\n\n")), heartbeatMs);
    heartbeat.unref();

    return {
        subscribe(req, res) {
            res.set({
                "Content-Type": "text/event-stream", "Cache-Control": "no-cache",
                Connection: "keep-alive", "X-Accel-Buffering": "no",
            });
            res.flushHeaders();
            res.write("retry: 2000\n\n");
            clients.add(res);
            clientsGauge.set(clients.size);
            req.on("close", () => { clients.delete(res); clientsGauge.set(clients.size); });
        },
        broadcast(type, data) {
            const frame = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
            clients.forEach(res => res.write(frame));
        },
        closeAll() { clearInterval(heartbeat); clients.forEach(res => res.end()); },
    };
}

module.exports = { createSse };
