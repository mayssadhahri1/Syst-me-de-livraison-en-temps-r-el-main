module.exports = {
    ...require("./config"),
    ...require("./db"),
    ...require("./grpc"),
    ...require("./health"),
    ...require("./kafka"),
    ...require("./shutdown"),
    log: require("./logger"),
    metrics: require("./metrics"),
};
