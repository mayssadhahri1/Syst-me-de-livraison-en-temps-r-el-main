// Lecture de la configuration : uniquement des variables d'environnement.
function env(name, fallback) {
    const value = process.env[name];
    if (value !== undefined && value !== "") return value;
    if (fallback !== undefined) return fallback;
    throw new Error(`Variable d'environnement obligatoire manquante : ${name}`);
}

function envInt(name, fallback) {
    const value = Number(env(name, fallback));
    if (!Number.isInteger(value)) throw new Error(`${name} doit être un entier`);
    return value;
}

module.exports = { env, envInt };
