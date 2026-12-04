"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const {generate} = require("./generate");
const {features, scoreRows} = require("./runtime");
const artifact = require("./artifacts.json");
const evidence = require("./evaluation.json");
const demo = generate(2016, 5312, 260, 168);
const generated = scoreRows(demo, artifact);

// Charge les trois scripts tels qu'un navigateur les reçoit, sans CommonJS.
const context = vm.createContext({});
for (const filename of ["runtime.js", "artifacts.js", "demo.js"])
  vm.runInContext(fs.readFileSync(path.join(__dirname, filename), "utf8"), context);
assert.equal(JSON.stringify(context.FraudArtifacts), JSON.stringify(artifact));
assert.equal(JSON.stringify(context.FraudDemo), JSON.stringify(demo));
const browser = vm.runInContext("FraudModel.scoreRows(FraudDemo, FraudArtifacts)", context);
assert.deepEqual(browser.map(r => r.score).join(","), generated.map(r => r.score).join(","));
assert.equal(generated.filter(r => r.alert).length, evidence.demo.alerts);
assert.ok(generated.every(r => Number.isFinite(r.score) && r.score >= 0 && r.score <= 1));

// La cible, l'indicateur du simulateur et les soldes à l'issue de l'opération
// ne doivent influencer ni les probabilités ni les variables historiques.
const changed = demo.map(r => ({...r, isFraud: 1 - r.isFraud, isFlaggedFraud: 1,
  newbalanceOrig: -999, newbalanceDest: -999}));
assert.deepEqual(features(changed), features(demo));
assert.deepEqual(features(demo.slice(0, 900)), features(demo).slice(0, 900));
const example = demo[0];
const tied = [{...example, amount: 1, step: 1}, {...example, amount: 9, step: 1},
  {...example, amount: 4, step: 2}];
const f = features(tied);
assert.equal(f[0][3], 0);
assert.equal(f[1][3], 0);
assert.equal(f[2][3], Math.log1p(2));
assert.equal(f[2][4], Math.log1p(5));
assert.deepEqual(features([tied[1], tied[0], tied[2]]), [f[1], f[0], f[2]]);

const test = scoreRows(generate(), artifact).filter(r => r.step > 576);
for (const [name, label, alert] of [["tp", 1, true], ["tn", 0, false], ["fn", 1, false], ["fp", 0, true]])
  assert.equal(test.filter(r => r.isFraud === label && r.alert === alert).length, artifact.metrics[name]);
console.log("Vérifiés : scripts navigateur, parité numérique, historique causal, absence de fuite des cibles, seuil et matrice de confusion indépendante.");
