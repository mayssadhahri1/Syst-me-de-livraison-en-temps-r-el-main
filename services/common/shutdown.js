const log = require("./logger");

// Arrêt propre sur SIGTERM (rolling update, scale down) : on ferme dans l'ordre donné.
function onShutdown(steps) {
    let stopping = false;
    const stop = async signal => {
        if (stopping) return;
        stopping = true;
        log.info(`Signal ${signal} reçu, arrêt en cours`);
        setTimeout(() => process.exit(1), 20000).unref();
        for (const step of steps) {
            try { await step(); } catch (err) { log.error("Erreur pendant l'arrêt", err); }
        }
        process.exit(0);
    };
    process.on("SIGTERM", () => stop("SIGTERM"));
    process.on("SIGINT", () => stop("SIGINT"));
}

module.exports = { onShutdown };
