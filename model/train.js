"use strict";
const fs = require("node:fs");
const path = require("node:path");
const {generate, random, writeCsv} = require("./generate");
const {features, predict, names, scoreRows} = require("./runtime");
const fold = (size, fn) => Array.from({length: size}, (_, i) => fn(i));
const sum = a => a.reduce((x, y) => x + y, 0);

function logistic(X, y, rng) {
  const d = X[0].length, n = X.length;
  const mean = fold(d, j => sum(X.map(x => x[j])) / n);
  const scale = fold(d, j => Math.sqrt(sum(X.map(x => (x[j] - mean[j]) ** 2)) / n) || 1);
  const Z = X.map(x => x.map((v, j) => (v - mean[j]) / scale[j]));
  const prevalence = sum(y) / n;
  const model = {kind: "logistic", bias: Math.log(prevalence / (1 - prevalence)),
    weights: Array(d).fill(0), mean, scale};
  const order = fold(n, i => i);
  for (let epoch = 0; epoch < 34; epoch++) {
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    const rate = .035 / Math.sqrt(1 + epoch);
    for (const i of order) {
      const x = Z[i];
      let a = model.bias;
      for (let j = 0; j < d; j++) a += x[j] * model.weights[j];
      const error = 1 / (1 + Math.exp(-a)) - y[i];
      for (let j = 0; j < d; j++) model.weights[j] -= rate * (error * x[j] + .0001 * model.weights[j]);
      model.bias -= rate * error;
    }
  }
  return model;
}

function forest(X, y, rng) {
  const trees = [], minLeaf = 14;
  function grow(ids, depth) {
    const n = ids.length, pos = sum(ids.map(i => y[i]));
    const leaf = (pos + .5) / (n + 1);
    if (depth >= 8 || n < 2 * minLeaf || pos < 3 || pos === n) return leaf;
    const candidates = new Set();
    while (candidates.size < 5) candidates.add(Math.floor(rng() * X[0].length));
    let best = null, bestCost = pos * (1 - pos / n);
    for (const j of candidates) {
      const vals = ids.map(i => i).sort((a, b) => X[a][j] - X[b][j]);
      let leftPos = 0;
      for (let k = 1; k < n; k++) {
        leftPos += y[vals[k - 1]];
        if (k < minLeaf || n - k < minLeaf || X[vals[k - 1]][j] === X[vals[k]][j]) continue;
        const rightPos = pos - leftPos;
        const cost = leftPos * (1 - leftPos / k) + rightPos * (1 - rightPos / (n - k));
        if (cost < bestCost - 1e-7) {
          bestCost = cost;
          best = {j, threshold: (X[vals[k - 1]][j] + X[vals[k]][j]) / 2};
        }
      }
    }
    if (!best) return leaf;
    const left = [], right = [];
    for (const i of ids) (X[i][best.j] <= best.threshold ? left : right).push(i);
    return [best.j, best.threshold, grow(left, depth + 1), grow(right, depth + 1)];
  }
  for (let t = 0; t < 28; t++)
    trees.push(grow(fold(X.length, () => Math.floor(rng() * X.length)), 0));
  return {kind: "forest", trees};
}

function ranked(model, X, y) {
  const pairs = X.map((x, i) => [predict(x, model), y[i]]).sort((a, b) => b[0] - a[0]);
  const positives = sum(y), negatives = y.length - positives;
  let tp = 0, fp = 0, rocAuc = 0, prAuc = 0, ap = 0, recall = 0, precision = 1, fpr = 0;
  let bestF1 = -1, threshold = 1;
  for (let i = 0; i < pairs.length;) {
    const s = pairs[i][0];
    do { if (pairs[i][1]) tp++; else fp++; i++; } while (i < pairs.length && pairs[i][0] === s);
    const r = tp / positives, p = tp / (tp + fp), f = fp / negatives;
    rocAuc += (f - fpr) * (r + recall) / 2;
    prAuc += (r - recall) * (p + precision) / 2;
    ap += (r - recall) * p;
    const f1 = 2 * tp / (2 * tp + fp + positives - tp);
    if (f1 > bestF1) {bestF1 = f1; threshold = s;}
    recall = r; precision = p; fpr = f;
  }
  return {pairs, threshold, rocAuc, prAuc, averagePrecision: ap};
}
function summarize(rank, threshold) {
  let tp = 0, fp = 0, fn = 0, tn = 0;
  for (const [s, label] of rank.pairs) {
    if (s >= threshold) {if (label) tp++; else fp++;}
    else if (label) fn++; else tn++;
  }
  return {n: tp + tn + fp + fn, positives: tp + fn, tp, fp, fn, tn,
    accuracy: (tp + tn) / rank.pairs.length, precision: tp / (tp + fp || 1),
    recall: tp / (tp + fn || 1), f1: 2 * tp / (2 * tp + fn + fp || 1),
    rocAuc: rank.rocAuc, prAuc: rank.prAuc, averagePrecision: rank.averagePrecision};
}
const rows = generate(), X = features(rows), y = rows.map(r => r.isFraud);
const startValidation = rows.findIndex(r => r.step > 432);
const startTest = rows.findIndex(r => r.step > 576);
const models = {}, evaluation = {};
for (const [name, train] of Object.entries({logistic, forest})) {
  const model = train(X.slice(0, startValidation), y.slice(0, startValidation), random(913));
  const val = ranked(model, X.slice(startValidation, startTest), y.slice(startValidation, startTest));
  const test = ranked(model, X.slice(startTest), y.slice(startTest));
  models[name] = model;
  evaluation[name] = {threshold: val.threshold, validation: summarize(val, val.threshold),
    test: summarize(test, val.threshold)};
}
const selected = evaluation.logistic.validation.prAuc > evaluation.forest.validation.prAuc ? "logistic" : "forest";
const artifact = {version: "fs-local-1", selected, threshold: evaluation[selected].threshold,
  features: names, metrics: evaluation[selected].test, evaluation, models};
const save = (name, content) => fs.writeFileSync(path.join(__dirname, name), content);
save("artifacts.json", JSON.stringify(artifact));
save("artifacts.js", "globalThis.FraudArtifacts = " + JSON.stringify(artifact) + ";\n");
const demo = generate(2016, 5312, 260, 168);
save("demo.js", "globalThis.FraudDemo = " + JSON.stringify(demo) + ";\n");
writeCsv(demo, path.join(__dirname, "demo.csv"));
const output = {selected, threshold: artifact.threshold, train: {n: startValidation,
  positives: sum(y.slice(0, startValidation))}, evaluation,
  demo: {n: demo.length, alerts: scoreRows(demo, artifact).filter(r => r.alert).length}};
save("evaluation.json", JSON.stringify(output, null, 2) + "\n");
console.log(JSON.stringify(output, null, 2));
