const test = require("node:test");
const assert = require("node:assert");
const { validateOrder, statusRank } = require("./orders");

test("une commande valide est acceptée et nettoyée", () => {
    assert.deepEqual(validateOrder({ product: "  Pizza ", quantity: 2, address: "" }),
        { product: "Pizza", quantity: 2, address: "Non précisée" });
});
test("produit vide ou quantité invalide sont refusés", () => {
    assert.throws(() => validateOrder({ product: " ", quantity: 1 }), /produit/);
    for (const quantity of [0, -1, 1.5, 1001]) {
        assert.throws(() => validateOrder({ product: "Pizza", quantity }), /quantité/);
    }
});
test("les statuts progressent dans l'ordre", () => {
    assert.ok(statusRank("pending") < statusRank("assigned"));
    assert.ok(statusRank("in_transit") < statusRank("delivered"));
});
