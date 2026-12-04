/* Moteur portable. Compatible avec un navigateur hors ligne et Node.js. */
(function (scope) {
  "use strict";
  const types = ["PAYMENT", "CASH_IN", "CASH_OUT", "TRANSFER", "DEBIT"];
  const names = ["log_montant", "part_du_solde", "solde_nul", "log_activité_antérieure",
    "log_moyenne_antérieure", "écart_log_moyenne", "heure_sin", "heure_cos", ...types];

  // Un step PaySim représente une heure. Les opérations de la même heure sont
  // scorées ensemble et ne peuvent pas alimenter mutuellement leurs variables.
  function features(rows) {
    const ordered = rows.map((r, i) => i).sort((a, b) => +rows[a].step - +rows[b].step);
    const history = new Map(), result = new Array(rows.length);
    for (let begin = 0; begin < ordered.length;) {
      let end = begin + 1;
      const step = +rows[ordered[begin]].step;
      while (end < ordered.length && +rows[ordered[end]].step === step) end++;
      for (let k = begin; k < end; k++) {
        const i = ordered[k], r = rows[i], amount = +r.amount, balance = +r.oldbalanceOrg;
        const h = history.get(r.nameOrig), mean = h ? h.sum / h.count : 0;
        const clock = ((step - 1) % 24) * Math.PI / 12;
        result[i] = [Math.log1p(amount), balance > 0 ? Math.min(3, amount / balance) : 0,
          Number(balance === 0), Math.log1p(h ? h.count : 0), Math.log1p(mean),
          h ? Math.log1p(amount) - Math.log1p(mean) : 0, Math.sin(clock), Math.cos(clock),
          ...types.map(t => Number(r.type === t))];
      }
      for (let k = begin; k < end; k++) {
        const r = rows[ordered[k]];
        const h = history.get(r.nameOrig) || {sum: 0, count: 0};
        h.sum += +r.amount; h.count++;
        history.set(r.nameOrig, h);
      }
      begin = end;
    }
    return result;
  }

  function predict(x, model) {
    if (model.kind === "logistic") {
      let logit = model.bias;
      for (let j = 0; j < x.length; j++)
        logit += model.weights[j] * (x[j] - model.mean[j]) / model.scale[j];
      return 1 / (1 + Math.exp(-logit));
    }
    let total = 0;
    for (const root of model.trees) {
      let n = root;
      while (Array.isArray(n)) n = x[n[0]] <= n[1] ? n[2] : n[3];
      total += n;
    }
    return total / model.trees.length;
  }

  function scoreRows(rows, artifact) {
    const matrix = features(rows), trained = artifact.models[artifact.selected];
    return rows.map((r, i) => {
      const score = predict(matrix[i], trained), reasons = [];
      if (matrix[i][1] >= 0.85) reasons.push("Montant proche ou supérieur au solde disponible");
      if (matrix[i][5] >= Math.log(3)) reasons.push("Montant supérieur à trois fois la moyenne habituelle");
      if (!matrix[i][3]) reasons.push("Aucun historique antérieur dans le lot");
      return {...r, score, alert: score >= artifact.threshold, reasons};
    });
  }
  const api = {features, predict, scoreRows, names, types};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  scope.FraudModel = api;
})(globalThis);
