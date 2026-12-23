const path = require("path");
const grpc = require("@grpc/grpc-js");
const protoLoader = require("@grpc/proto-loader");
const log = require("./logger");
const { grpcDuration } = require("./metrics");

const definition = protoLoader.loadSync(path.join(__dirname, "livraison.proto"), {
    keepCase: false, longs: Number, defaults: true, arrays: true,
});
const { livraison } = grpc.loadPackageDefinition(definition);

class GrpcError extends Error {
    constructor(code, message) { super(message); this.code = code; }
}

/** handlers : { CreateOrder: async (request) => reponse } */
function startGrpcServer(serviceName, handlers, port) {
    const wrapped = {};
    for (const [name, handler] of Object.entries(handlers)) {
        wrapped[name] = async (call, callback) => {
            const end = grpcDuration.startTimer({ method: name });
            try {
                const response = await handler(call.request);
                end({ code: "OK" });
                callback(null, response);
            } catch (err) {
                const known = err instanceof GrpcError;
                const code = known ? err.code : grpc.status.INTERNAL;
                if (!known) log.error(`Erreur gRPC ${name}`, err);
                end({ code: grpc.status[code] });
                callback({ code, details: known ? err.message : "Erreur interne" });
            }
        };
    }
    const server = new grpc.Server();
    server.addService(livraison[serviceName].service, wrapped);
    return new Promise((resolve, reject) => {
        server.bindAsync(`0.0.0.0:${port}`, grpc.ServerCredentials.createInsecure(), (err, bound) =>
            err ? reject(err) : resolve({ server, port: bound }));
    });
}

/** Client gRPC avec promesses, délai maximal et répartition entre les pods (round_robin). */
function createGrpcClient(serviceName, address, timeoutMs = 3000) {
    const client = new livraison[serviceName](`dns:///${address}`, grpc.credentials.createInsecure(), {
        "grpc.service_config": JSON.stringify({ loadBalancingConfig: [{ round_robin: {} }] }),
        "grpc.dns_min_time_between_resolutions_ms": 10000,
    });
    return (method, request = {}) => new Promise((resolve, reject) => {
        client[method](request, { deadline: Date.now() + timeoutMs }, (err, res) => (err ? reject(err) : resolve(res)));
    });
}

module.exports = { grpc, GrpcError, startGrpcServer, createGrpcClient };
