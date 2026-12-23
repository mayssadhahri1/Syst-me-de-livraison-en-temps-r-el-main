const log = require("./logger");

// Réessaie indéfiniment : au démarrage, PostgreSQL ou Kafka peuvent arriver après nous.
// Pendant ce temps /health/ready répond 503 et le pod ne reçoit aucun trafic.
async function retry(name, fn, delayMs = 2000) {
    for (;;) {
        try {
            return await fn();
        } catch (err) {
            log.warn(`${name} indisponible, nouvel essai`, { error: err.message });
            await new Promise(r => setTimeout(r, delayMs));
        }
    }
}

module.exports = { retry };
