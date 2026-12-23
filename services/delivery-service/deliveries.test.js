const test = require("node:test");
const assert = require("node:assert");
const { statusFor, positionAt, courierFor } = require("./deliveries");

test("le statut suit la progression", () => {
    assert.equal(statusFor(0), "assigned");
    assert.equal(statusFor(20), "in_transit");
    assert.equal(statusFor(100), "delivered");
});
test("la position part du dépôt et reste stable pour une même commande", () => {
    assert.deepEqual(positionAt(1, 0), positionAt(2, 0));
    assert.deepEqual(positionAt(5, 60), positionAt(5, 60));
    assert.notDeepEqual(positionAt(5, 60), positionAt(5, 70));
});
test("chaque commande a un livreur", () => {
    for (let id = 1; id < 20; id++) assert.ok(courierFor(id));
});
