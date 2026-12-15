/**
 * Task 11 — does a different model class beat the shipped logistic?
 *
 * The shipped progression model (Task 4's M1) is a linear logistic over
 * log1p(publication count) plus the eight Open Targets biology scores,
 * held-out ROC-AUC 0.721. This harness asks whether that number is limited by
 * the model class rather than by the data, by running three alternatives on
 * exactly the same cohort and split:
 *
 *   L_base  the committed fit, reproduced verbatim as the reference
 *   L_tuned a standardised, converged logistic whose L2 is chosen by
 *           disease-grouped CV on the training diseases
 *   GBDT    gradient-boosted decision stumps/trees, depth, rounds and
 *           learning rate chosen the same way
 *
 * PROTOCOL, and the reason this file is long:
 *
 * Every hyperparameter is selected by leave-one-disease-out CV **inside the
 * 11 training diseases**. The 11 held-out diseases are scored exactly once
 * per model, after selection is finished. Selecting on the held-out set would
 * manufacture a result, and on 258 positives it would be easy to do by
 * accident — two earlier checks in this repository had to be rewritten after
 * they measured the wrong thing.
 *
 * Rows cluster into diseases, so a pair-level bootstrap understates
 * uncertainty badly. Both intervals are reported and the disease-level one
 * governs: a model is only recommended for shipping if the disease-clustered
 * CI on the paired difference excludes zero. That is the same bar Task 8
 * applied when it declined to ship a compound-count score.
 *
 * A negative result is the expected outcome and is reported as the finding.
 *
 * Usage:  node benchmark/docking/scripts/model_class_comparison.mjs
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import {
  BIOLOGY_FEATURE_KEYS,
  biologyFeature,
  logPub,
  fitLogistic,
  evaluate,
  pairedDeltaCi,
  clusteredDeltaCi,
} from "./attention_control.mjs";
import { buildOrLoadRetrospectiveSnapshot } from "./validate_novelty_retrospective.mjs";
import { mulberry32, rocAuc } from "../../../server/benchmark/metrics.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCKING_DIR = path.resolve(__dirname, "..");
const OUT_JSON = path.join(DOCKING_DIR, "results", "task11_model_class.json");
const OUT_MD = path.join(DOCKING_DIR, "TASK11_MODEL_CLASS.md");

const LABEL_KEY = "acquired_global_from_zero";
const SEED = 42;
const N_BOOT = 2000;

const FEATURE_NAMES = ["log1p_pub_count", ...BIOLOGY_FEATURE_KEYS];
const extractX = (r) => [logPub(r) / 8.0, ...BIOLOGY_FEATURE_KEYS.map((k) => biologyFeature(r, k))];

// ---------------------------------------------------------------------------
// Standardisation. Fitted on training rows only and applied unchanged to the
// held-out rows: computing means over the whole set would leak the test
// distribution into the fit.
// ---------------------------------------------------------------------------
function fitScaler(rows) {
  const X = rows.map(extractX);
  const k = FEATURE_NAMES.length;
  const mean = new Array(k).fill(0);
  const sd = new Array(k).fill(0);
  for (const xi of X) for (let j = 0; j < k; j++) mean[j] += xi[j];
  for (let j = 0; j < k; j++) mean[j] /= X.length;
  for (const xi of X) for (let j = 0; j < k; j++) sd[j] += (xi[j] - mean[j]) ** 2;
  // A constant feature gets sd 1 so it maps to 0 rather than NaN.
  for (let j = 0; j < k; j++) sd[j] = Math.sqrt(sd[j] / X.length) || 1;
  return {
    mean,
    sd,
    transform: (r) => {
      const xi = extractX(r);
      return xi.map((v, j) => (v - mean[j]) / sd[j]);
    },
  };
}

// ---------------------------------------------------------------------------
// L_tuned: logistic on standardised features, run to a gradient-norm
// criterion rather than a fixed epoch count, class-balanced like the
// committed fit so the two are comparable.
// ---------------------------------------------------------------------------
// maxEpochs 1500 / tol 1e-6: on standardised features the gradient norm falls
// below tol in a few hundred epochs. The first version allowed 20000, which
// never triggered the tolerance and made the 66-fit CV take longer than the
// entire rest of the benchmark suite.
function fitLogisticStd(rows, scaler, { l2 = 0.02, lr = 0.5, maxEpochs = 1500, tol = 1e-6 } = {}) {
  const X = rows.map(scaler.transform);
  const y = rows.map((r) => (r[LABEL_KEY] ? 1 : 0));
  const k = FEATURE_NAMES.length;
  const nPos = y.reduce((a, b) => a + b, 0);
  const nNeg = y.length - nPos;
  const wPos = nPos ? y.length / (2 * nPos) : 1;
  const wNeg = nNeg ? y.length / (2 * nNeg) : 1;

  const w = new Array(k).fill(0);
  let b = 0;
  let epochs = 0;

  for (let e = 0; e < maxEpochs; e++) {
    epochs = e + 1;
    const gW = new Array(k).fill(0);
    let gB = 0;
    for (let i = 0; i < X.length; i++) {
      let z = b;
      for (let j = 0; j < k; j++) z += w[j] * X[i][j];
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
      const err = (p - y[i]) * (y[i] ? wPos : wNeg);
      for (let j = 0; j < k; j++) gW[j] += err * X[i][j];
      gB += err;
    }
    let norm = Math.abs(gB / X.length);
    for (let j = 0; j < k; j++) {
      const g = gW[j] / X.length + l2 * w[j];
      norm = Math.max(norm, Math.abs(g));
      w[j] -= lr * g;
    }
    b -= lr * (gB / X.length);
    if (norm < tol) break;
  }

  return {
    epochs,
    coefficients: Object.fromEntries(FEATURE_NAMES.map((n, j) => [n, Number(w[j].toFixed(4))])),
    intercept: Number(b.toFixed(4)),
    predict: (r) => {
      const xi = scaler.transform(r);
      let z = b;
      for (let j = 0; j < FEATURE_NAMES.length; j++) z += w[j] * xi[j];
      return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
    },
  };
}

// ---------------------------------------------------------------------------
// GBDT: gradient boosting on the logistic loss with small regression trees.
//
// Written out rather than pulled from a library because the benchmark
// container pins its dependencies and a new one would have to be justified;
// this is a few hundred lines of standard algorithm with no tuning knobs
// hidden inside it.
// ---------------------------------------------------------------------------
/**
 * Histogram binning, computed once per fit.
 *
 * The first version of this sorted every feature at every node, which made a
 * single grid search take longer than the whole rest of the benchmark suite.
 * Binning each feature into at most N_BINS quantile edges up front turns each
 * split search into one pass over bins instead of a sort, which is what
 * LightGBM does and is the reason this harness finishes in seconds.
 *
 * The cost is that thresholds land on bin edges rather than exact feature
 * values. With 64 bins over 8 bounded Open Targets scores plus one log count
 * that is far finer than the data's resolution.
 */
const N_BINS = 64;

function binFeatures(X, nFeat) {
  const edges = [];
  const binned = X.map(() => new Uint8Array(nFeat));
  for (let f = 0; f < nFeat; f++) {
    const vals = X.map((x) => x[f]).sort((a, b) => a - b);
    const cuts = [];
    for (let q = 1; q < N_BINS; q++) {
      const v = vals[Math.floor((q / N_BINS) * (vals.length - 1))];
      if (!cuts.length || v > cuts[cuts.length - 1]) cuts.push(v);
    }
    edges.push(cuts);
    for (let i = 0; i < X.length; i++) {
      const v = X[i][f];
      let lo = 0;
      let hi = cuts.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (v <= cuts[mid]) hi = mid;
        else lo = mid + 1;
      }
      binned[i][f] = lo;
    }
  }
  return { edges, binned };
}

function buildTree(bins, grad, hess, idx, depth, maxDepth, minChild, lambda, nFeat) {
  let G = 0;
  let H = 0;
  for (const i of idx) {
    G += grad[i];
    H += hess[i];
  }
  const leaf = { leaf: true, value: -G / (H + lambda) };
  if (depth >= maxDepth || idx.length < 2 * minChild) return leaf;

  const parentGain = (G * G) / (H + lambda);
  let best = null;
  const nb = N_BINS + 1;
  const gHist = new Float64Array(nb);
  const hHist = new Float64Array(nb);
  const cHist = new Int32Array(nb);

  for (let f = 0; f < nFeat; f++) {
    gHist.fill(0);
    hHist.fill(0);
    cHist.fill(0);
    for (const i of idx) {
      const b = bins.binned[i][f];
      gHist[b] += grad[i];
      hHist[b] += hess[i];
      cHist[b] += 1;
    }
    let gl = 0;
    let hl = 0;
    let cl = 0;
    const maxBin = bins.edges[f].length;
    for (let b = 0; b < maxBin; b++) {
      gl += gHist[b];
      hl += hHist[b];
      cl += cHist[b];
      const cr = idx.length - cl;
      if (cl < minChild || cr < minChild) continue;
      const gr = G - gl;
      const hr = H - hl;
      const gain = (gl * gl) / (hl + lambda) + (gr * gr) / (hr + lambda) - parentGain;
      if (!best || gain > best.gain) best = { gain, feature: f, bin: b };
    }
  }

  if (!best || best.gain <= 1e-9) return leaf;

  const leftIdx = [];
  const rightIdx = [];
  for (const i of idx) {
    if (bins.binned[i][best.feature] <= best.bin) leftIdx.push(i);
    else rightIdx.push(i);
  }
  if (!leftIdx.length || !rightIdx.length) return leaf;

  return {
    leaf: false,
    feature: best.feature,
    // The split is stored as a real threshold so predict() works on raw
    // (unbinned) rows at scoring time.
    threshold: bins.edges[best.feature][best.bin],
    left: buildTree(bins, grad, hess, leftIdx, depth + 1, maxDepth, minChild, lambda, nFeat),
    right: buildTree(bins, grad, hess, rightIdx, depth + 1, maxDepth, minChild, lambda, nFeat),
  };
}

function treePredict(node, xi) {
  let n = node;
  while (!n.leaf) n = xi[n.feature] <= n.threshold ? n.left : n.right;
  return n.value;
}

function fitGbdt(rows, scaler, { rounds = 120, depth = 3, lr = 0.08, lambda = 1.0, minChild = 20 } = {}) {
  const X = rows.map(scaler.transform);
  const y = rows.map((r) => (r[LABEL_KEY] ? 1 : 0));
  const nFeat = FEATURE_NAMES.length;
  const nPos = y.reduce((a, b) => a + b, 0) || 1;
  const nNeg = y.length - nPos || 1;
  // Same class balancing as the logistic, so a difference between them is
  // the model class and not the weighting.
  const wt = y.map((yi) => (yi ? y.length / (2 * nPos) : y.length / (2 * nNeg)));

  const base = Math.log((nPos + 1) / (nNeg + 1));
  const f = new Array(X.length).fill(base);
  const trees = [];
  const allIdx = X.map((_, i) => i);
  // Binned once for the whole fit, not per tree and not per node.
  const bins = binFeatures(X, nFeat);

  for (let t = 0; t < rounds; t++) {
    const grad = new Float64Array(X.length);
    const hess = new Float64Array(X.length);
    for (let i = 0; i < X.length; i++) {
      const p = 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, f[i]))));
      grad[i] = wt[i] * (p - y[i]);
      hess[i] = wt[i] * Math.max(p * (1 - p), 1e-6);
    }
    const tree = buildTree(bins, grad, hess, allIdx, 0, depth, minChild, lambda, nFeat);
    for (let i = 0; i < X.length; i++) f[i] += lr * treePredict(tree, X[i]);
    trees.push(tree);
  }

  const predictAt = (r, nRounds) => {
    const xi = scaler.transform(r);
    let z = base;
    const upto = Math.min(nRounds ?? trees.length, trees.length);
    for (let t = 0; t < upto; t++) z += lr * treePredict(trees[t], xi);
    return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, z))));
  };

  return {
    rounds,
    depth,
    lr,
    nTrees: trees.length,
    predictAt,
    predict: (r) => predictAt(r, trees.length),
  };
}

// ---------------------------------------------------------------------------
// Disease-grouped CV, on the training diseases only.
// ---------------------------------------------------------------------------

/**
 * Number of folds the hyperparameter search uses.
 *
 * This was leave-one-disease-out, which was the natural choice at 11 training
 * diseases. At 151 it is not affordable: one logistic fit over the 246,906
 * training rows takes 26 seconds, so the six-value L2 search alone would be
 * 906 fits and 6.6 hours, before the GBDT grid. Measured, not estimated.
 *
 * Ten grouped folds keep the property that matters - no disease contributes
 * rows to both the fit and the evaluation of a fold, and no held-out test
 * disease enters selection at all - while costing 60 fits. Larger folds also
 * estimate each fold's AUC better than a single disease can.
 *
 * This changes only which hyperparameters get picked. The held-out comparison
 * that the task reports is fitted on all training rows and scored on all
 * held-out rows, exactly as before. Set CV_FOLDS to null to recover
 * leave-one-disease-out.
 */
const CV_FOLDS = 10;

/**
 * Assign each training disease to a fold by a hash of its id.
 *
 * By id, so the partition owes nothing to a disease's size, its number of
 * positives, or the order it happens to sit in the snapshot - any of which
 * would let the fold structure correlate with what is being measured.
 */
function foldOf(disease, nFolds) {
  const key = String(disease.disease_id || disease.disease_name || "");
  let h = 2166136261;
  for (let i = 0; i < key.length; i += 1) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h) % nFolds;
}

function groupedCvAuc(trainDiseases, fitFn, { nFolds = CV_FOLDS } = {}) {
  // Leave-one-disease-out when nFolds is null, otherwise hash-assigned folds.
  const groups = [];
  if (nFolds === null) {
    for (const d of trainDiseases) groups.push([d]);
  } else {
    const buckets = Array.from({ length: nFolds }, () => []);
    for (const d of trainDiseases) buckets[foldOf(d, nFolds)].push(d);
    for (const b of buckets) if (b.length) groups.push(b);
  }

  const perFold = [];
  for (const held of groups) {
    const heldSet = new Set(held);
    const fitRows = trainDiseases
      .filter((d) => !heldSet.has(d))
      .flatMap((d) => d.rows);
    const evalRows = held.flatMap((d) => d.rows);
    const labels = evalRows.map((r) => (r[LABEL_KEY] ? 1 : 0));
    // A fold with no positive has no defined ROC-AUC; it is skipped and the
    // count of usable folds is reported rather than quietly averaged over.
    if (!evalRows.length || labels.every((v) => v === 0) || labels.every((v) => v === 1)) continue;
    const scaler = fitScaler(fitRows);
    const model = fitFn(fitRows, scaler);
    perFold.push({
      disease: held.map((d) => d.disease_name).join(" + "),
      n_diseases: held.length,
      n: evalRows.length,
      auc: rocAuc(labels, evalRows.map(model.predict)),
    });
  }
  const mean = perFold.length ? perFold.reduce((a, f) => a + f.auc, 0) / perFold.length : null;
  return { mean, folds: perFold.length, perFold };
}

/** The training diseases grouped into the folds the search uses. */
function cvGroups(trainDiseases, nFolds = CV_FOLDS) {
  if (nFolds === null) return trainDiseases.map((d) => [d]);
  const buckets = Array.from({ length: nFolds }, () => []);
  for (const d of trainDiseases) buckets[foldOf(d, nFolds)].push(d);
  return buckets.filter((b) => b.length);
}

// ---------------------------------------------------------------------------

export async function runModelClassComparison({ refresh = false } = {}) {
  const snapshot = await buildOrLoadRetrospectiveSnapshot({ refresh });

  const asCohort = (d) => ({
    disease_id: d.disease_id_2021 || d.disease_id || null,
    disease_name: d.disease_name,
    // Parent and child disease terms are not independent clusters; the
    // snapshot groups them and mergeClustersByGroup pools them.
    group: d.independence_group,
    rows: d.targets.filter((r) => r.drugCount_2021 === 0),
  });

  const trainDiseases = snapshot.diseases.filter((d) => d.split === "train").map(asCohort);
  const testDiseases = snapshot.diseases.filter((d) => d.split === "test").map(asCohort);
  const trainRows = trainDiseases.flatMap((d) => d.rows);
  const testRows = testDiseases.flatMap((d) => d.rows);
  const testLabels = testRows.map((r) => (r[LABEL_KEY] ? 1 : 0));

  // ---- selection, training diseases only -------------------------------
  const l2Grid = [0.0005, 0.002, 0.01, 0.05, 0.2, 1.0];
  const l2Search = l2Grid.map((l2) => ({
    l2,
    ...groupedCvAuc(trainDiseases, (rows, scaler) => fitLogisticStd(rows, scaler, { l2 })),
  }));
  const bestL2 = l2Search.reduce((a, b) => (b.mean > a.mean ? b : a));

  // Rounds are selected along a single boosting path rather than by refitting
  // per rounds value: one fit to MAX_ROUNDS is scored at each checkpoint, so
  // the grid costs (depths x lrs) fits instead of (depths x lrs x rounds).
  const MAX_ROUNDS = 300;
  const ROUND_CHECKPOINTS = [50, 100, 150, 200, 250, 300];
  const gbdtShapes = [];
  for (const depth of [2, 3, 4]) for (const lr of [0.05, 0.12]) gbdtShapes.push({ depth, lr });

  const gbdtSearch = [];
  const searchFolds = cvGroups(trainDiseases);
  for (const shape of gbdtShapes) {
    const sums = new Map(ROUND_CHECKPOINTS.map((c) => [c, []]));
    for (const held of searchFolds) {
      const heldSet = new Set(held);
      const fitRows = trainDiseases
        .filter((d) => !heldSet.has(d))
        .flatMap((d) => d.rows);
      const evalRows = held.flatMap((d) => d.rows);
      const labels = evalRows.map((r) => (r[LABEL_KEY] ? 1 : 0));
      if (!evalRows.length || labels.every((v) => v === 0) || labels.every((v) => v === 1)) continue;
      const sc = fitScaler(fitRows);
      const m = fitGbdt(fitRows, sc, { ...shape, rounds: MAX_ROUNDS });
      for (const c of ROUND_CHECKPOINTS) {
        sums.get(c).push(rocAuc(labels, evalRows.map((r) => m.predictAt(r, c))));
      }
    }
    for (const c of ROUND_CHECKPOINTS) {
      const aucs = sums.get(c);
      gbdtSearch.push({
        depth: shape.depth,
        lr: shape.lr,
        rounds: c,
        mean: aucs.length ? aucs.reduce((a, b) => a + b, 0) / aucs.length : null,
        folds: aucs.length,
      });
    }
  }
  const bestGbdt = gbdtSearch.reduce((a, b) => (b.mean > a.mean ? b : a));

  // ---- fit once on all training rows, score the held-out set once ------
  const scaler = fitScaler(trainRows);
  const models = {
    L_base: {
      label: "committed logistic (Task 4 M1), reproduced",
      model: (() => {
        const m = fitLogistic(trainRows, LABEL_KEY, extractX, FEATURE_NAMES);
        return { predict: m.predict };
      })(),
    },
    L_tuned: {
      label: `standardised converged logistic, L2 ${bestL2.l2} by grouped CV`,
      model: fitLogisticStd(trainRows, scaler, { l2: bestL2.l2 }),
    },
    GBDT: {
      label: `gradient-boosted trees, depth ${bestGbdt.depth} / ${bestGbdt.rounds} rounds / lr ${bestGbdt.lr} by grouped CV`,
      model: fitGbdt(trainRows, scaler, bestGbdt),
    },
  };

  const scores = {};
  const heldOut = {};
  for (const [id, m] of Object.entries(models)) {
    scores[id] = testRows.map(m.model.predict);
    heldOut[id] = { label: m.label, ...evaluate(testLabels, scores[id]) };
  }

  // ---- paired differences against the shipped model --------------------
  // Scored per disease directly: the pooled arrays are concatenated in this
  // same order, but recomputing per cluster avoids an index-offset bug that
  // would silently pair the wrong rows.
  const clusters = testDiseases
    .filter((d) => d.rows.length)
    .map((d) => ({
      disease_id: d.disease_id,
      disease_name: d.disease_name,
      // Parent and child disease terms are not independent clusters; the
      // snapshot groups them and mergeClustersByGroup pools them.
      group: d.independence_group,
      labels: d.rows.map((r) => (r[LABEL_KEY] ? 1 : 0)),
      L_base: d.rows.map(models.L_base.model.predict),
      L_tuned: d.rows.map(models.L_tuned.model.predict),
      GBDT: d.rows.map(models.GBDT.model.predict),
    }));

  const deltas = {
    L_tuned_vs_L_base: {
      pairs: pairedDeltaCi(testLabels, scores.L_base, scores.L_tuned, { nBoot: N_BOOT, seed: SEED }),
      diseases: clusteredDeltaCi(clusters, "L_base", "L_tuned", { nBoot: N_BOOT, seed: SEED }),
    },
    GBDT_vs_L_base: {
      pairs: pairedDeltaCi(testLabels, scores.L_base, scores.GBDT, { nBoot: N_BOOT, seed: SEED }),
      diseases: clusteredDeltaCi(clusters, "L_base", "GBDT", { nBoot: N_BOOT, seed: SEED }),
    },
  };

  // `includes_zero` comes from the helper itself rather than being
  // recomputed here, so the ship rule reads the same interval the report
  // prints.
  const recommendation = {};
  for (const [k, d] of Object.entries(deltas)) {
    const roc = d.diseases.roc_auc;
    const point = deltaOf(d.diseases);
    // Fail loudly rather than defaulting to "do not ship": a missing point
    // estimate means the bootstrap helper changed shape, and silently
    // answering "no" to every comparison would look exactly like a null
    // result.
    if (point === null || roc.includes_zero === null || roc.includes_zero === undefined) {
      throw new Error(
        `paired delta for ${k} is missing a point estimate or zero-crossing flag; ` +
          `got keys [${Object.keys(roc).join(", ")}]`
      );
    }
    const ship = roc.includes_zero === false && point > 0;
    recommendation[k] = {
      ship,
      reason: ship
        ? "disease-clustered CI excludes zero and the difference is positive"
        : "disease-clustered CI includes zero, so the apparent difference is not distinguishable from noise at the level the data supports",
    };
  }

  const report = {
    task: "task11_model_class_comparison",
    generated_at: new Date().toISOString(),
    question:
      "Is the shipped progression model limited by its model class, or by the data?",
    protocol: {
      cohort: "Cohort 2 — targets with drugCount_2021 === 0",
      label: LABEL_KEY,
      n_train_rows: trainRows.length,
      n_train_positives: trainRows.filter((r) => r[LABEL_KEY]).length,
      n_test_rows: testRows.length,
      n_test_positives: testLabels.reduce((a, b) => a + b, 0),
      selection:
        `${CV_FOLDS === null ? "leave-one-disease-out" : `${CV_FOLDS}-fold disease-grouped`} ` +
        `CV within the ${trainDiseases.length} training diseases; the held-out ` +
        `diseases are scored once per model after selection`,
      selection_cv: {
        scheme: CV_FOLDS === null ? "leave-one-disease-out" : "grouped k-fold",
        n_folds: CV_FOLDS === null ? trainDiseases.length : CV_FOLDS,
        fold_assignment:
          CV_FOLDS === null
            ? "one disease per fold"
            : "FNV-1a hash of the disease id, so the partition does not " +
              "correlate with disease size or positive count",
        changed_from:
          "leave-one-disease-out, which cost 6.6 hours for the L2 search " +
          "alone at 151 training diseases (26 s per fit over 246,906 rows). " +
          "Selection only; the held-out comparison is unchanged and no " +
          "held-out disease enters selection.",
      },
      ship_rule:
        "disease-clustered paired CI must exclude zero, the same bar Task 8 used when it declined to ship a compound-count score",
      n_boot: N_BOOT,
      seed: SEED,
      // Recorded so the fold structure can be checked from the artifact
      // instead of by grepping this file for a shape. Row-level CV would show
      // up here as folds that are not whole training diseases.
      train_diseases: trainDiseases.map((d) => d.disease_name),
      cv_fold_diseases: l2Search[0].perFold.map((f) => f.disease),
    },
    selection: {
      logistic_l2: { grid: l2Grid, chosen: bestL2.l2, cv: l2Search.map(({ perFold, ...r }) => r) },
      gbdt: { grid_size: gbdtSearch.length, chosen: { depth: bestGbdt.depth, rounds: bestGbdt.rounds, lr: bestGbdt.lr }, cv: gbdtSearch.map(({ perFold, ...r }) => r) },
    },
    held_out: heldOut,
    paired_deltas: deltas,
    recommendation,
  };

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUT_MD, renderMarkdown(report));
  return report;
}

function f3(x) {
  return x === null || x === undefined ? "n/a" : Number(x).toFixed(3);
}
function signed(x) {
  if (x === null || x === undefined) return "n/a";
  const v = Number(x);
  return `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}`;
}
function ciText(block) {
  const ci = block && block.roc_auc;
  if (!ci || ci.ci_low === null || ci.ci_low === undefined) return "n/a";
  return `${signed(ci.ci_low)} to ${signed(ci.ci_high)}`;
}
/**
 * The two bootstrap helpers name their point estimate differently: the
 * pair-level one returns `delta`, the disease-clustered one `median_delta`.
 * Reading only `delta` silently yielded undefined for the clustered block,
 * which printed as "n/a" and — worse — made the ship rule's `delta > 0` test
 * false for every model, so a genuine winner would have been reported as a
 * null result.
 */
function deltaOf(block) {
  const roc = block && block.roc_auc;
  if (!roc) return null;
  return roc.median_delta ?? roc.delta ?? null;
}

function renderMarkdown(r) {
  const p = r.protocol;
  const lines = [];
  lines.push("# Task 11 — Does a different model class beat the shipped logistic?");
  lines.push("");
  lines.push(`Generated ${r.generated_at}`);
  lines.push("");
  lines.push(`> **Finding:** ${headline(r)}`);
  lines.push("");
  lines.push("## Protocol");
  lines.push("");
  lines.push(`- Cohort: ${p.cohort}; label \`${p.label}\`.`);
  lines.push(`- Train ${p.n_train_rows} rows / ${p.n_train_positives} positives; held out ${p.n_test_rows} rows / ${p.n_test_positives} positives.`);
  lines.push(`- ${p.selection}.`);
  lines.push(`- Ship rule: ${p.ship_rule}.`);
  lines.push(`- ${p.n_boot} bootstrap resamples, seed ${p.seed}.`);
  lines.push("");
  lines.push("## Held-out performance");
  lines.push("");
  lines.push("| Model | ROC-AUC | PR-AUC | precision@25 |");
  lines.push("| --- | ---: | ---: | ---: |");
  for (const [id, m] of Object.entries(r.held_out)) {
    lines.push(`| \`${id}\` — ${m.label} | ${f3(m.roc_auc)} | ${f3(m.pr_auc)} | ${f3(m.precision_at_25)} |`);
  }
  lines.push("");
  lines.push("## Paired difference against the shipped model");
  lines.push("");
  lines.push("| Comparison | Delta ROC-AUC | 95% CI (pairs) | 95% CI (diseases) | Ship? |");
  lines.push("| --- | ---: | ---: | ---: | --- |");
  for (const [k, d] of Object.entries(r.paired_deltas)) {
    const rec = r.recommendation[k];
    lines.push(
      `| ${k.replace(/_/g, " ")} | ${signed(deltaOf(d.diseases))} | ${ciText(d.pairs)} | ${ciText(d.diseases)} | ${rec.ship ? "**yes**" : "no"} |`
    );
  }
  lines.push("");
  lines.push("The disease-level interval governs. Rows cluster into diseases, so the pair-level interval is the optimistic one and is shown only for comparison.");
  lines.push("");
  lines.push("## Hyperparameter selection (training diseases only)");
  lines.push("");
  lines.push(`Logistic L2 grid ${JSON.stringify(r.selection.logistic_l2.grid)} — chosen **${r.selection.logistic_l2.chosen}**.`);
  lines.push("");
  lines.push("| L2 | grouped-CV mean ROC-AUC | folds |");
  lines.push("| ---: | ---: | ---: |");
  for (const row of r.selection.logistic_l2.cv) lines.push(`| ${row.l2} | ${f3(row.mean)} | ${row.folds} |`);
  lines.push("");
  lines.push(`GBDT grid of ${r.selection.gbdt.grid_size} settings — chosen depth **${r.selection.gbdt.chosen.depth}**, rounds **${r.selection.gbdt.chosen.rounds}**, lr **${r.selection.gbdt.chosen.lr}**.`);
  lines.push("");
  lines.push("| depth | rounds | lr | grouped-CV mean ROC-AUC | folds |");
  lines.push("| ---: | ---: | ---: | ---: | ---: |");
  for (const row of r.selection.gbdt.cv) {
    lines.push(`| ${row.depth} | ${row.rounds} | ${row.lr} | ${f3(row.mean)} | ${row.folds} |`);
  }
  lines.push("");
  lines.push("## Reproducing");
  lines.push("");
  lines.push("```bash");
  lines.push("node benchmark/docking/scripts/model_class_comparison.mjs");
  lines.push("```");
  lines.push("");
  return `${lines.join("\n")}\n`;
}

function headline(r) {
  const shipped = Object.entries(r.recommendation).filter(([, v]) => v.ship);
  if (!shipped.length) {
    return (
      "No alternative model class beats the shipped logistic by a margin the data can support. " +
      "Every disease-clustered interval on the paired difference includes zero, so the shipped " +
      `model stays. The limit here is the data — ${r.protocol.n_test_positives} held-out ` +
      `positives clustered in ${r.deltas.GBDT_vs_L_base.diseases.n_clusters} independence ` +
      `groups — ` +
      "not the choice of linear model."
    );
  }
  return `${shipped.map(([k]) => k).join(", ")} beats the shipped model with a disease-clustered interval excluding zero.`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isMain) {
  runModelClassComparison({ refresh: process.argv.includes("--refresh") })
    .then((r) => {
      console.log(headline(r));
      for (const [id, m] of Object.entries(r.held_out)) {
        console.log(`  ${id.padEnd(8)} ROC-AUC ${f3(m.roc_auc)}  PR-AUC ${f3(m.pr_auc)}`);
      }
      for (const [k, d] of Object.entries(r.paired_deltas)) {
        console.log(`  ${k}: delta ${signed(deltaOf(d.diseases))}, diseases CI ${ciText(d.diseases)}`);
      }
      console.log(`\nWrote ${path.relative(process.cwd(), OUT_JSON)} and ${path.relative(process.cwd(), OUT_MD)}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
