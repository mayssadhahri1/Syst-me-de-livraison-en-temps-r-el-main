"use strict";
const API = "/api";
const STATUTS = { pending: "En attente", assigned: "Livreur affecté", in_transit: "En route", delivered: "Livrée" };
const RANG = ["pending", "assigned", "in_transit", "delivered"];
const DEPOT = { lat: 35.8256, lng: 10.6084 };
const ECHELLE = 170 / 0.03; // 170 px = 0,03 degré
const $ = id => document.getElementById(id);
const commandes = new Map(); // id -> { commande + livraison }

const point = ({ lat, lng }) => ({ x: 200 + (lng - DEPOT.lng) * ECHELLE, y: 200 - (lat - DEPOT.lat) * ECHELLE });

function svg(nom, attributs, parent) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", nom);
  for (const [k, v] of Object.entries(attributs)) el.setAttribute(k, v);
  parent.append(el);
  return el;
}

function fusionner(id, maj) {
  const actuel = commandes.get(id) ?? { id, progress: 0, status: "pending" };
  // Les événements peuvent arriver dans le désordre : le statut ne recule jamais.
  if (RANG.indexOf(maj.status) < RANG.indexOf(actuel.status)) delete maj.status;
  if ((maj.progress ?? 0) < actuel.progress) delete maj.progress;
  commandes.set(id, { ...actuel, ...maj });
}

function afficher() {
  const liste = [...commandes.values()].sort((a, b) => b.id - a.id).slice(0, 50);
  $("vide").hidden = liste.length > 0;
  $("commandes").replaceChildren(...liste.map(c => {
    const tr = document.createElement("tr");
    const barre = Object.assign(document.createElement("progress"), { max: 100, value: c.progress });
    barre.setAttribute("aria-label", `Avancement de la commande ${c.id}`);
    for (const contenu of [c.id, `${c.product ?? "…"} × ${c.quantity ?? "…"}`, c.courier ?? "–", STATUTS[c.status], barre]) {
      const td = document.createElement("td");
      td.append(contenu);
      tr.append(td);
    }
    return tr;
  }));

  const actives = liste.filter(c => c.courier && c.lat && c.status !== "delivered");
  $("trajets").replaceChildren();
  for (const c of actives) {
    const { x, y } = point(c);
    svg("line", { x1: 200, y1: 200, x2: x, y2: y, class: "trajet" }, $("trajets"));
    let g = $(`livreur-${c.id}`);
    if (!g) {
      g = svg("g", { id: `livreur-${c.id}`, class: "livreur" }, $("livreurs"));
      svg("circle", { r: 8 }, g);
      svg("text", { x: 12, y: 4 }, g).textContent = `${c.courier} · n°${c.id}`;
    }
    g.style.transform = `translate(${x}px, ${y}px)`;
  }
  const ids = new Set(actives.map(c => `livreur-${c.id}`));
  [...$("livreurs").children].forEach(g => { if (!ids.has(g.id)) g.remove(); });
}

async function json(url, options) {
  const res = await fetch(API + url, options);
  const corps = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(corps.message ?? "Le service ne répond pas. Réessayez dans un instant.");
  return corps;
}

async function chargerNotifications() {
  const liste = await json("/notifications");
  $("notifications").replaceChildren(...liste.slice(0, 8).map(n =>
    Object.assign(document.createElement("li"), { textContent: n.message })));
}
let minuteur;
const notificationsBientot = () => {
  clearTimeout(minuteur);
  minuteur = setTimeout(() => chargerNotifications().catch(() => {}), 600);
};

async function charger() {
  const { data, errors } = await json("/graphql", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: "{ orders { id product quantity status delivery { courier progress lat lng } } }" }),
  });
  if (errors) throw new Error(errors[0].message);
  data.orders.forEach(({ delivery, ...o }) => fusionner(o.id, { ...o, ...delivery }));
  afficher();
  await chargerNotifications();
}

$("formulaire").addEventListener("submit", async e => {
  e.preventDefault();
  const form = e.target, bouton = form.querySelector("button"), donnees = Object.fromEntries(new FormData(form));
  $("erreur").textContent = "";
  bouton.disabled = true;
  try {
    const { order } = await json("/orders", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...donnees, quantity: Number(donnees.quantity) }),
    });
    fusionner(order.id, order);
    afficher();
    form.reset();
  } catch (err) {
    $("erreur").textContent = err.message;
  } finally {
    bouton.disabled = false;
  }
});

const flux = new EventSource(`${API}/events`);
flux.onopen = () => {
  $("connexion").textContent = "Suivi en direct";
  charger().catch(err => { $("erreur").textContent = err.message; });
};
flux.onerror = () => { $("connexion").textContent = "Reconnexion en cours…"; };
flux.addEventListener("order", e => { const o = JSON.parse(e.data); fusionner(o.id, o); afficher(); notificationsBientot(); });
flux.addEventListener("delivery", e => {
  const { orderId, updatedAt, ...d } = JSON.parse(e.data);
  const avant = commandes.get(orderId)?.status;
  fusionner(orderId, d);
  afficher();
  if (avant !== d.status) notificationsBientot();
});
