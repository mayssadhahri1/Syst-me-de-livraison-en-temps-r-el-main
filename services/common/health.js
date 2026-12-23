const { client } = require("./metrics");

/**
 * Ajoute /health/live, /health/ready et /metrics à une application Express.
 * live  : le processus répond (sinon Kubernetes redémarre le conteneur)
 * ready : les dépendances indispensables répondent (sinon Kubernetes retire le pod du Service)
 *
 * required : dépendances sans lesquelles le service ne peut pas répondre (PostgreSQL)
 * optional : affichées seulement. Une panne de Kafka retarde les événements mais ne doit
 *            pas couper toute l'application.
 */
function addOpsRoutes(app, { required = {}, optional = {} } = {}) {
    app.get("/health/live", (req, res) => res.json({ status: "ok" }));

    app.get("/health/ready", async (req, res) => {
        const results = {};
        await Promise.all(Object.entries({ ...required, ...optional }).map(async ([name, check]) => {
            try { results[name] = (await check()) === false ? "ko" : "ok"; } catch { results[name] = "ko"; }
        }));
        const ready = Object.keys(required).every(name => results[name] === "ok");
        res.status(ready ? 200 : 503).json({ status: ready ? "ok" : "ko", checks: results });
    });

    app.get("/metrics", async (req, res) => {
        res.set("Content-Type", client.register.contentType);
        res.end(await client.register.metrics());
    });
}

module.exports = { addOpsRoutes };
