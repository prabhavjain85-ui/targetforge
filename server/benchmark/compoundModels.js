/**
 * Compound-ranking methods beyond similarity to a reference set (Task 17).
 *
 * Group fusion (Task 15/16) scores a candidate by its similarity to known
 * actives. It uses only the actives and throws the training decoys away. Every
 * method here either uses information fusion ignores - the negative labels, or
 * potency, or several descriptors at once - or attacks the specific difficulty
 * a Bemis-Murcko split creates, which is that held-out actives have scaffolds
 * the references never show.
 *
 * All of it is benchmark-side. Nothing in the app calls into this file.
 */

/** Set bit indices of a packed binary fingerprint. */
export function setBits(fp) {
  const out = [];
  for (let byte = 0; byte < fp.length; byte += 1) {
    let v = fp[byte];
    if (!v) continue;
    for (let bit = 0; bit < 8; bit += 1) {
      if (v & (1 << bit)) out.push(byte * 8 + bit);
    }
  }
  return out;
}

/**
 * Laplacian-modified naive Bayes over fingerprint bits.
 *
 * The long-standing cheminformatics choice for this shape of problem - a few
 * dozen labelled compounds against a few thousand sparse binary features -
 * because the per-feature estimate is regularised toward the base rate rather
 * than fitted, so it degrades gracefully when a bit is seen two or three times.
 *
 * For bit i with A_i actives and T_i total compounds containing it, and base
 * active rate p, the corrected estimate is (A_i + 1) / (T_i + 1/p) and the bit
 * contributes log(corrected / p). A candidate scores the sum over its set bits.
 */
export function naiveBayesFit(activeFps, decoyFps, nBits) {
  const nA = activeFps.length;
  const nTotal = nA + decoyFps.length;
  if (!nA || !decoyFps.length) return null;
  const p = nA / nTotal;
  const k = 1 / p;

  const actCount = new Int32Array(nBits);
  const totCount = new Int32Array(nBits);
  for (const fp of activeFps) {
    for (const b of setBits(fp)) {
      if (b < nBits) {
        actCount[b] += 1;
        totCount[b] += 1;
      }
    }
  }
  for (const fp of decoyFps) {
    for (const b of setBits(fp)) {
      if (b < nBits) totCount[b] += 1;
    }
  }

  const weights = new Float64Array(nBits);
  for (let i = 0; i < nBits; i += 1) {
    if (!totCount[i]) continue;
    const corrected = (actCount[i] + 1) / (totCount[i] + k);
    weights[i] = Math.log(corrected / p);
  }
  return { weights, nBits, baseRate: p, nActives: nA, nDecoys: decoyFps.length };
}

export function naiveBayesScore(model, fp) {
  if (!model) return null;
  let s = 0;
  for (const b of setBits(fp)) {
    if (b < model.nBits) s += model.weights[b];
  }
  return s;
}

/**
 * L2-regularised logistic regression on fingerprint bits, plain gradient
 * descent over the sparse representation.
 *
 * With ~2048 features and ~60 labelled compounds this is firmly in the
 * p >> n regime, so lambda does the real work and is chosen by cross-validation
 * on the TRAINING side only (see chooseLambdaByScaffoldCv).
 */
export function logisticFit(samples, labels, nBits, lambda, { iters = 300, lr = 0.5 } = {}) {
  const w = new Float64Array(nBits);
  let b = 0;
  const n = samples.length;
  if (!n) return null;
  const bitLists = samples.map((fp) => setBits(fp).filter((x) => x < nBits));

  for (let it = 0; it < iters; it += 1) {
    const gradW = new Float64Array(nBits);
    let gradB = 0;
    for (let i = 0; i < n; i += 1) {
      let z = b;
      for (const bit of bitLists[i]) z += w[bit];
      const pred = 1 / (1 + Math.exp(-z));
      const err = pred - labels[i];
      for (const bit of bitLists[i]) gradW[bit] += err;
      gradB += err;
    }
    for (let j = 0; j < nBits; j += 1) {
      w[j] -= lr * (gradW[j] / n + lambda * w[j]);
    }
    b -= lr * (gradB / n);
  }
  return { w, b, nBits };
}

export function logisticScore(model, fp) {
  if (!model) return null;
  let z = model.b;
  for (const bit of setBits(fp)) {
    if (bit < model.nBits) z += model.w[bit];
  }
  return z;
}

/** ROC-AUC by rank, used only inside training-side cross-validation. */
function aucOf(scores, labels) {
  const idx = scores.map((s, i) => i).sort((a, c) => scores[a] - scores[c]);
  const ranks = new Array(scores.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && scores[idx[j + 1]] === scores[idx[i]]) j += 1;
    const r = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) ranks[idx[k]] = r;
    i = j + 1;
  }
  let sumPos = 0;
  let nPos = 0;
  for (let k = 0; k < labels.length; k += 1) {
    if (labels[k] === 1) {
      sumPos += ranks[k];
      nPos += 1;
    }
  }
  const nNeg = labels.length - nPos;
  if (!nPos || !nNeg) return null;
  return (sumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
}

/**
 * Choose lambda by grouped cross-validation on the training compounds, with
 * folds split by Murcko scaffold.
 *
 * Splitting folds randomly would let analogues of a held-out fold's actives sit
 * in the fitting folds, which is the same leakage the benchmark's own
 * Bemis-Murcko split exists to remove; lambda would then be tuned for a problem
 * easier than the real one. Nothing outside the training side is touched.
 */
export function chooseLambdaByScaffoldCv(
  fps,
  labels,
  scaffolds,
  nBits,
  lambdas = [0.3, 0.1, 0.03, 0.01, 0.003],
  nFolds = 5
) {
  const uniq = [...new Set(scaffolds)];
  if (uniq.length < nFolds) return { lambda: lambdas[0], cv: null, reason: "too few scaffolds for CV" };
  const foldOf = new Map();
  uniq.forEach((s, i) => foldOf.set(s, i % nFolds));

  let best = { lambda: lambdas[0], auc: -Infinity };
  const table = [];
  for (const lambda of lambdas) {
    const scores = [];
    const labs = [];
    for (let f = 0; f < nFolds; f += 1) {
      const trIdx = [];
      const teIdx = [];
      for (let i = 0; i < fps.length; i += 1) {
        (foldOf.get(scaffolds[i]) === f ? teIdx : trIdx).push(i);
      }
      if (!teIdx.length || !trIdx.length) continue;
      const trLabels = trIdx.map((i) => labels[i]);
      if (!trLabels.some((x) => x === 1) || !trLabels.some((x) => x === 0)) continue;
      const model = logisticFit(
        trIdx.map((i) => fps[i]),
        trLabels,
        nBits,
        lambda,
        { iters: 150 }
      );
      for (const i of teIdx) {
        scores.push(logisticScore(model, fps[i]));
        labs.push(labels[i]);
      }
    }
    const auc = aucOf(scores, labs);
    table.push({ lambda, cv_auc: auc === null ? null : Number(auc.toFixed(4)) });
    if (auc !== null && auc > best.auc) best = { lambda, auc };
  }
  return { lambda: best.lambda, cv: table, reason: null };
}

/**
 * Bits a molecule carries that its Bemis-Murcko scaffold does not - the
 * decoration, with the ring system removed.
 *
 * A scaffold split guarantees that held-out actives have ring systems the
 * references never show, so plain similarity is penalised for exactly the
 * generalisation the split is testing. Removing the scaffold's own bits leaves
 * substituents and linkers, which may transfer across scaffolds where the core
 * cannot. Implemented as a bit-level set difference because MinimalLib exposes
 * no atom deletion.
 */
export function scaffoldStrippedFingerprint(molFp, scaffoldFp) {
  if (!molFp) return null;
  if (!scaffoldFp) return molFp;
  const out = new Uint8Array(molFp.length);
  for (let i = 0; i < molFp.length; i += 1) {
    out[i] = molFp[i] & ~scaffoldFp[i];
  }
  return out;
}

/**
 * Reciprocal rank fusion over several rankings of the same candidates.
 *
 * Task 15 measured each descriptor separately and found little between them.
 * That is not the same as asking whether they are wrong about DIFFERENT
 * compounds, which is what combining them by rank tests. Rank-based combination
 * needs no score calibration between descriptors, which is why it is used here
 * rather than averaging raw similarities.
 */
export function reciprocalRankFusion(rankings, k = 60) {
  const n = rankings[0] ? rankings[0].length : 0;
  const out = new Array(n).fill(0);
  for (const scores of rankings) {
    const order = scores.map((s, i) => i).sort((a, b) => scores[b] - scores[a]);
    order.forEach((idx, pos) => {
      out[idx] += 1 / (k + pos + 1);
    });
  }
  return out;
}

/**
 * Potency-weighted fusion: a candidate's similarity to each reference is scaled
 * by that reference's potency before the maximum is taken, so resembling a
 * nanomolar ligand counts for more than resembling a micromolar one. Weights
 * are min-max normalised across the reference set and floored, so a target
 * whose references are all equally potent reduces to ordinary fusion.
 */
export function potencyWeights(pchembls, floor = 0.5) {
  const vals = pchembls.map((x) => (Number.isFinite(x) ? x : null));
  const known = vals.filter((x) => x !== null);
  if (known.length < 2) return vals.map(() => 1);
  const lo = Math.min(...known);
  const hi = Math.max(...known);
  if (hi - lo < 1e-9) return vals.map(() => 1);
  return vals.map((x) => (x === null ? 1 : floor + (1 - floor) * ((x - lo) / (hi - lo))));
}

/** Average of per-ranking ranks, for combining two scores of different scale. */
export function rankAverage(rankings) {
  const n = rankings[0] ? rankings[0].length : 0;
  const out = new Array(n).fill(0);
  for (const scores of rankings) {
    const order = scores.map((s, i) => i).sort((a, b) => scores[b] - scores[a]);
    order.forEach((idx, pos) => {
      out[idx] -= pos;
    });
  }
  return out.map((v) => v / rankings.length);
}

export const __testing = { aucOf };
