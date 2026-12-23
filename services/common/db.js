const { Pool } = require("pg");
const { env, envInt } = require("./config");
const log = require("./logger");
const { retry } = require("./retry");

function createPool() {
    const pool = new Pool({
        host: env("DB_HOST"),
        port: envInt("DB_PORT", 5432),
        database: env("DB_NAME"),
        user: env("DB_USER"),
        password: env("DB_PASSWORD"),
        max: envInt("DB_POOL_MAX", 5),
        connectionTimeoutMillis: 3000,
        // "require" = connexion chiffrée sans vérification du certificat
        // (équivalent de sslmode=require), utilisé avec Amazon RDS.
        ssl: env("DB_SSL", "disable") === "require" ? { rejectUnauthorized: false } : false,
    });
    pool.on("error", err => log.error("Connexion PostgreSQL perdue", err));
    return pool;
}

// Exécute le schéma SQL au démarrage. Le verrou évite que deux replicas
// ne créent les tables en même temps.
async function migrate(pool, sql) {
    await retry("PostgreSQL", async () => {
        const c = await pool.connect();
        try {
            await c.query("BEGIN");
            await c.query("SELECT pg_advisory_xact_lock(4242)");
            await c.query(sql);
            await c.query("COMMIT");
        } catch (err) {
            await c.query("ROLLBACK").catch(() => {});
            throw err;
        } finally {
            c.release();
        }
    });
}

module.exports = { createPool, migrate };
