// Logs JSON sur stdout : lisibles par kubectl logs et CloudWatch Logs.
function write(level, message, extra = {}) {
    const entry = { time: new Date().toISOString(), level, service: process.env.SERVICE_NAME, message, ...extra };
    process.stdout.write(JSON.stringify(entry) + "\n");
}

module.exports = {
    info: (message, extra) => write("info", message, extra),
    warn: (message, extra) => write("warn", message, extra),
    error: (message, err) => write("error", message, { error: err?.message ?? String(err) }),
};
