"use strict";
const fs = require("node:fs");
const path = require("node:path");

function random(seed) {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = (t + Math.imul(t ^ t >>> 7, 61 | t)) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
const cents = x => Math.round(x * 100) / 100;
function generate(count = 32000, seed = 8421, accounts = 1800, hours = 720) {
  const rng = random(seed);
  const normal = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
  const customers = Array.from({length: accounts}, () => ({usual: Math.exp(7.5 + normal()), balance: Math.exp(10.7 + normal())}));
  const rows = [];
  for (let k = 0; k < count; k++) {
    const step = Math.floor(k * hours / count) + 1;
    const origin = Math.floor(rng() * accounts), holder = customers[origin];
    const dest = (origin + 1 + Math.floor(rng() * (accounts - 1))) % accounts;
    const recipient = customers[dest];
    const selector = rng();
    const type = selector < .34 ? "PAYMENT" : selector < .59 ? "CASH_OUT" :
      selector < .78 ? "CASH_IN" : selector < .96 ? "TRANSFER" : "DEBIT";
    const enabled = type === "CASH_OUT" || type === "TRANSFER";
    const isFraud = Number(enabled && rng() < .036);
    const balance = cents(holder.balance);
    let amount = holder.usual * Math.exp(normal() * .9);
    // Plusieurs scénarios se recouvrent : retraits légitimes de quasi-totalité,
    // fractionnements frauduleux et petites opérations frauduleuses.
    if (isFraud && rng() < .83) amount = balance * (.48 + rng() * .52);
    else if (enabled && rng() < .028) amount = balance * (.5 + rng() * .5);
    amount = cents(Math.max(0, type === "CASH_IN" ? amount : Math.min(amount, balance)));
    const newBalance = cents(balance + (type === "CASH_IN" ? amount : -amount));
    const oldDest = type === "CASH_IN" ? Math.max(cents(recipient.balance), amount) : cents(recipient.balance);
    const newDest = cents(oldDest + (type === "CASH_IN" ? -amount : amount));
    holder.balance = newBalance; recipient.balance = newDest;
    rows.push({txId: "TX-" + seed + "-" + String(k + 1).padStart(6, "0"), step, type,
      amount, nameOrig: "C" + (100000 + origin), oldbalanceOrg: balance,
      newbalanceOrig: newBalance, nameDest: "C" + (100000 + dest), oldbalanceDest: oldDest,
      newbalanceDest: newDest, isFraud, isFlaggedFraud: 0});
  }
  return rows;
}
function writeCsv(rows, target) {
  const cols = Object.keys(rows[0]);
  fs.writeFileSync(target, [cols.join(","), ...rows.map(r => cols.map(c => r[c]).join(","))].join("\n") + "\n");
}
if (require.main === module) {
  const count = Number(process.argv[2] || 32000), seed = Number(process.argv[4] || 8421);
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(seed))
    throw new Error("Nombre de lignes positif et graine entière requis.");
  writeCsv(generate(count, seed), process.argv[3] || path.join(__dirname, "transactions.csv"));
}
module.exports = {generate, random, writeCsv};
