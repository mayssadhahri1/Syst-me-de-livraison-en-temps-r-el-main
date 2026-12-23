const test = require("node:test");
const assert = require("node:assert");
const { messageFor } = require("./messages");

test("un message par statut connu, rien sinon", () => {
    assert.match(messageFor({ orderId: 7, status: "in_transit", courier: "Sarra" }), /n°7.*Sarra/);
    assert.match(messageFor({ orderId: 7, status: "delivered" }), /livrée/);
    assert.equal(messageFor({ orderId: 7, status: "inconnu" }), null);
});
