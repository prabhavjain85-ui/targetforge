#!/usr/bin/env node
/**
 * Task 17 - can anything beat group fusion on ROC-AUC?
 *
 * Task 16 established group fusion on the 58-target panel: ROC-AUC 0.6137 to
 * 0.7333 for the best configuration, 19 of 36 comparisons surviving Holm. That
 * is the bar. Beating the ORIGINAL single-reference baseline is no longer
 * interesting, so every method here is compared against fusion as well.
 *
 * WHAT IS ACTUALLY NEW HERE
 *
 * Fusion scores a candidate by similarity to known actives and discards the
 * training decoys entirely. Each method below either uses information fusion
 * ignores, or attacks the specific difficulty a Bemis-Murcko split creates.
 *
 *   naive Bayes        - uses the NEGATIVE labels fusion throws away
 *   logistic regression- same, fitted, lambda by scaffold-grouped CV on train
 *   scaffold-stripped  - the split guarantees unseen ring systems, so score on
 *                        decoration bits with the scaffold's own bits removed
 *   reciprocal rank    - combines three descriptors by RANK; Task 15 showed
 *                        they score similarly, not that they err on the same
 *                        compounds
 *   potency-weighted   - resembling a nanomolar reference should count for more
 *                        than resembling a micromolar one
 *   hybrids            - rank-average of a supervised model with fusion, since
 *                        the two use different information
 *
 * CONSTRAINTS CARRIED FORWARD
 *
 * The split and the decoys are untouched. Supervised models see TRAINING
 * compounds only, and assertNoTestLeakage throws if any test compound reaches a
 * fitting set. Lambda is chosen by cross-validation whose folds are split by
 * Murcko scaffold, so it is not tuned against analogues of its own validation
 * actives. The single-reference baseline stays in the table so earlier numbers
 * remain reproducible.
 *
 * A KNOWN LIMIT OF THE SUPERVISED METHODS ON THIS BENCHMARK
 *
 * The decoys are property-matched and filtered by a Tanimoto ceiling. A model
 * trained to separate training actives from training decoys can learn that
 * construction rather than activity, and because the test decoys come from the
 * same process, this benchmark cannot distinguish the two. Recorded in the
 * results rather than left for a reader to notice.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { evaluateRankerMetrics } from "../../../server/benchmark/metrics.js";
import {
  BINARY_FINGERPRINTS,
  binaryFingerprint,
  tanimotoBinary,
} from "../../../server/benchmark/compoundFingerprints.js";
import {
  naiveBayesFit,
  naiveBayesScore,
  logisticFit,
  logisticScore,
  chooseLambdaByScaffoldCv,
  scaffoldStrippedFingerprint,
  reciprocalRankFusion,
  potencyWeights,
  rankAverage,
} from "../../../server/benchmark/compoundModels.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../../..");

const envPath = (name, fallback) =>
  process.env[name] ? path.resolve(REPO_ROOT, process.env[name]) : fallback;

const BENCHMARK = envPath(
  "TASK17_BENCHMARK",
  path.join(REPO_ROOT, "benchmark/docking/data/task16_expanded_benchmark.json")
);
const OUT_JSON = envPath(
  "TASK17_OUT_JSON",
  path.join(REPO_ROOT, "benchmark/docking/results/task17_roc_improvement.json")
);
const OUT_MD = envPath(
  "TASK17_OUT_MD",
  path.join(REPO_ROOT, "benchmark/docking/TASK17_ROC_IMPROVEMENT.md")
);

const N_BOOT = 20000;
const SEED = 42;
const PRIMARY = "ROC-AUC";
const SINGLE_REF = "ref_single__morgan_r2_2048";
const FUSION_BAR = "ref_fusion_max__morgan_r2_8192";

const rel = (p) => path.relative(REPO_ROOT, p).split(path.sep).join("/");

/* ---------------------------------------------------------------- stats --- */

function mulberry32(a) {
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

function sd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((p, c) => p + (c - m) ** 2, 0) / (xs.length - 1));
}

function median(xs) {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
}

function panelCi(values, seed = SEED) {
  const rnd = mulberry32(seed);
  const means = [];
  for (let b = 0; b < N_BOOT; b += 1) {
    let s = 0;
    for (let i = 0; i < values.length; i += 1) {
      s += values[Math.floor(rnd() * values.length)];
    }
    means.push(s / values.length);
  }
  means.sort((a, b) => a - b);
  return [
    Number(means[Math.floor(0.025 * N_BOOT)].toFixed(4)),
    Number(means[Math.floor(0.975 * N_BOOT)].toFixed(4)),
  ];
}

/**
 * Paired bootstrap over targets. The p-value uses the add-one estimator, whose
 * floor is 2/(N_BOOT+1): configurations that are monotone transforms of the
 * comparator have an identically zero difference and must report p = 1 rather
 * than p = 0, and the floor has to stay below alpha/comparisons for a
 * multiplicity-corrected test to be able to reject at all.
 */
function pairedCi(diffs, seed = SEED) {
  const rnd = mulberry32(seed);
  const means = [];
  for (let b = 0; b < N_BOOT; b += 1) {
    let s = 0;
    for (let i = 0; i < diffs.length; i += 1) {
      s += diffs[Math.floor(rnd() * diffs.length)];
    }
    means.push(s / diffs.length);
  }
  means.sort((a, b) => a - b);
  const B = means.length;
  const nLe = means.filter((m) => m <= 0).length;
  const nGe = means.filter((m) => m >= 0).length;
  const p = Math.min(1, 2 * Math.min((1 + nLe) / (1 + B), (1 + nGe) / (1 + B)));
  return {
    delta: Number(mean(diffs).toFixed(4)),
    median_delta: Number(median(diffs).toFixed(4)),
    n_improved: diffs.filter((d) => d > 0).length,
    n_worsened: diffs.filter((d) => d < 0).length,
    sd_of_difference: Number((sd(diffs) ?? 0).toFixed(4)),
    ci_low: Number(means[Math.floor(0.025 * B)].toFixed(4)),
    ci_high: Number(means[Math.floor(0.975 * B)].toFixed(4)),
    p_value: Number(p.toFixed(5)),
  };
}

function assertBootstrapResolution(nComparisons) {
  const floor = 2 / (N_BOOT + 1);
  const threshold = 0.05 / nComparisons;
  if (floor >= threshold) {
    throw new Error(
      `bootstrap too coarse: floor ${floor.toFixed(6)} >= Holm threshold ` +
        `${threshold.toFixed(6)} for ${nComparisons} comparisons. Raise N_BOOT to at ` +
        `least ${Math.ceil((2 * nComparisons) / 0.05)}.`
    );
  }
}

function targetsNeeded(sdDiff, delta) {
  if (!sdDiff || !delta) return null;
  return Math.ceil((7.849 * sdDiff * sdDiff) / (delta * delta));
}

/* ------------------------------------------------------------- leakage --- */

/**
 * Supervised methods are the first thing here to FIT on compounds, so the
 * leakage surface is new: a test compound reaching a fitting set would be
 * scored by a model that had already seen its label. Checked by ChEMBL id and
 * canonical SMILES, and fatal rather than warned about.
 */
function assertNoTestLeakage(target, trainRows) {
  const testIds = new Set(
    (target.test_compounds || []).map((c) => c.molecule_chembl_id).filter(Boolean)
  );
  const testSmiles = new Set(
    (target.test_compounds || []).map((c) => c.smiles).filter(Boolean)
  );
  const bad = [];
  for (const row of trainRows) {
    if (row.molecule_chembl_id && testIds.has(row.molecule_chembl_id)) {
      bad.push(`${row.molecule_chembl_id} (id in held-out set)`);
    } else if (row.smiles && testSmiles.has(row.smiles)) {
      bad.push(`${row.molecule_chembl_id || "?"} (SMILES in held-out set)`);
    }
  }
  if (bad.length) {
    throw new Error(
      `LEAKAGE in ${target.target_id}: ${bad.length} training row(s) appear in the ` +
        `held-out set: ${bad.slice(0, 5).join("; ")}`
    );
  }
}

/* ------------------------------------------------------------- scoring --- */

function fpsFor(RDKit, rows, config, cache) {
  return rows.map((r) => {
    const key = `${config.key}|${r.smiles}`;
    if (!cache.has(key)) cache.set(key, binaryFingerprint(RDKit, r.smiles, config));
    return cache.get(key);
  });
}

function fusionMaxScores(testFps, refFps, weights = null) {
  return testFps.map((fp) => {
    if (!fp) return 0;
    let best = 0;
    for (let i = 0; i < refFps.length; i += 1) {
      if (!refFps[i]) continue;
      const v = tanimotoBinary(refFps[i], fp);
      if (v === null) continue;
      const w = weights ? weights[i] : 1;
      if (v * w > best) best = v * w;
    }
    return best;
  });
}

function scoreTarget(RDKit, target, cache, foreignTrain = null) {
  const train = target.train_compounds || [];
  const test = target.test_compounds || [];
  const trainActives = train.filter((c) => c.is_active);
  const trainDecoys = train.filter((c) => !c.is_active);
  if (!trainActives.length || !trainDecoys.length || !test.length) return null;

  assertNoTestLeakage(target, train);

  const labels = test.map((c) => (c.is_active ? 1 : 0));
  const cocrystal = target.reference_smiles || target.cocrystal_smiles || null;

  const cfg2048 = { ...BINARY_FINGERPRINTS.morgan_r2_2048, key: "morgan_r2_2048" };
  const cfg8192 = { ...BINARY_FINGERPRINTS.morgan_r2_8192, key: "morgan_r2_8192" };
  const cfgAP = { ...BINARY_FINGERPRINTS.atom_pair_2048, key: "atom_pair_2048" };
  const cfgTT = { ...BINARY_FINGERPRINTS.torsion_2048, key: "torsion_2048" };

  const testFp2048 = fpsFor(RDKit, test, cfg2048, cache);
  const testFp8192 = fpsFor(RDKit, test, cfg8192, cache);
  const trainActFp2048 = fpsFor(RDKit, trainActives, cfg2048, cache);
  const trainDecFp2048 = fpsFor(RDKit, trainDecoys, cfg2048, cache);

  const cocrystalFp2048 = cocrystal
    ? binaryFingerprint(RDKit, cocrystal, cfg2048)
    : null;
  const cocrystalFp8192 = cocrystal
    ? binaryFingerprint(RDKit, cocrystal, cfg8192)
    : null;

  // References = co-crystal ligand plus TRAINING actives, never held-out ones.
  const refFp2048 = [cocrystalFp2048, ...trainActFp2048].filter(Boolean);
  const refFp8192 = [cocrystalFp8192, ...fpsFor(RDKit, trainActives, cfg8192, cache)].filter(Boolean);
  const refPchembl = [null, ...trainActives.map((c) => c.pchembl)];

  const scores = {};

  // --- comparators ---------------------------------------------------------
  scores[SINGLE_REF] = testFp2048.map((fp) =>
    fp && cocrystalFp2048 ? tanimotoBinary(cocrystalFp2048, fp) ?? 0 : 0
  );
  scores["ref_fusion_max__morgan_r2_2048"] = fusionMaxScores(testFp2048, refFp2048);
  scores[FUSION_BAR] = fusionMaxScores(testFp8192, refFp8192);

  // --- supervised, using the negative labels fusion discards ---------------
  const nb = naiveBayesFit(trainActFp2048, trainDecFp2048, 2048);
  scores["naive_bayes__morgan_r2_2048"] = testFp2048.map((fp) =>
    fp ? naiveBayesScore(nb, fp) ?? 0 : 0
  );

  const fitFps = [...trainActFp2048, ...trainDecFp2048].filter(Boolean);
  const fitLabels = [
    ...trainActFp2048.map(() => 1),
    ...trainDecFp2048.map(() => 0),
  ].slice(0, fitFps.length);
  const fitScaffolds = [
    ...trainActives.map((c) => c.murcko_scaffold || c.smiles),
    ...trainDecoys.map((c) => c.murcko_scaffold || c.smiles),
  ].slice(0, fitFps.length);
  const lambdaPick = chooseLambdaByScaffoldCv(fitFps, fitLabels, fitScaffolds, 2048);
  const lr = logisticFit(fitFps, fitLabels, 2048, lambdaPick.lambda);
  scores["logistic_l2__morgan_r2_2048"] = testFp2048.map((fp) =>
    fp ? logisticScore(lr, fp) ?? 0 : 0
  );

  // --- scaffold-stripped: score the decoration, not the ring system --------
  const stripFp = (rows, fps) =>
    rows.map((r, i) => {
      if (!fps[i]) return null;
      const scaf = r.murcko_scaffold;
      if (!scaf) return fps[i];
      const key = `scaf|${scaf}`;
      if (!cache.has(key)) cache.set(key, binaryFingerprint(RDKit, scaf, cfg2048));
      return scaffoldStrippedFingerprint(fps[i], cache.get(key));
    });
  const testStrip = stripFp(test, testFp2048);
  const refStrip = [
    cocrystalFp2048,
    ...stripFp(trainActives, trainActFp2048),
  ].filter(Boolean);
  scores["fusion_scaffold_stripped__morgan_r2_2048"] = fusionMaxScores(testStrip, refStrip);

  // --- reciprocal rank fusion over three descriptors -----------------------
  const apRefs = [
    cocrystal ? binaryFingerprint(RDKit, cocrystal, cfgAP) : null,
    ...fpsFor(RDKit, trainActives, cfgAP, cache),
  ].filter(Boolean);
  const ttRefs = [
    cocrystal ? binaryFingerprint(RDKit, cocrystal, cfgTT) : null,
    ...fpsFor(RDKit, trainActives, cfgTT, cache),
  ].filter(Boolean);
  const apScores = fusionMaxScores(fpsFor(RDKit, test, cfgAP, cache), apRefs);
  const ttScores = fusionMaxScores(fpsFor(RDKit, test, cfgTT, cache), ttRefs);
  scores["rrf_morgan_atompair_torsion"] = reciprocalRankFusion([
    scores["ref_fusion_max__morgan_r2_2048"],
    apScores,
    ttScores,
  ]);

  // --- potency-weighted fusion ---------------------------------------------
  const w = potencyWeights(refPchembl);
  scores["fusion_potency_weighted__morgan_r2_2048"] = fusionMaxScores(
    testFp2048,
    refFp2048,
    w.slice(0, refFp2048.length)
  );

  // --- hybrids: supervised plus fusion, combined by rank -------------------
  scores["hybrid_naive_bayes_plus_fusion"] = rankAverage([
    scores["naive_bayes__morgan_r2_2048"],
    scores["ref_fusion_max__morgan_r2_2048"],
  ]);
  scores["hybrid_logistic_plus_fusion"] = rankAverage([
    scores["logistic_l2__morgan_r2_2048"],
    scores["ref_fusion_max__morgan_r2_2048"],
  ]);

  // --- CONTROL: the same model class fitted on ANOTHER target -------------
  //
  // This is the experiment that decides what the supervised gain means. The
  // decoys are property-matched with a Tanimoto ceiling, so a classifier
  // separating training actives from training decoys can be learning how the
  // decoy set was BUILT rather than what binds this target. A model fitted on a
  // different target's compounds knows nothing about this target's biology, so
  // if it still ranks this target's actives above its decoys, the signal is in
  // the construction and not in the pharmacology. An AUC near 0.5 here means
  // the supervised gain is genuinely target-specific.
  if (foreignTrain && foreignTrain.length) {
    const fAct = foreignTrain.filter((c) => c.is_active);
    const fDec = foreignTrain.filter((c) => !c.is_active);
    if (fAct.length && fDec.length) {
      const fFps = [
        ...fpsFor(RDKit, fAct, cfg2048, cache),
        ...fpsFor(RDKit, fDec, cfg2048, cache),
      ];
      const fLabels = [...fAct.map(() => 1), ...fDec.map(() => 0)];
      const keep = fFps.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
      const fModel = logisticFit(
        keep.map((i) => fFps[i]),
        keep.map((i) => fLabels[i]),
        2048,
        lambdaPick.lambda
      );
      scores["control_logistic_fitted_on_foreign_target"] = testFp2048.map((fp) =>
        fp ? logisticScore(fModel, fp) ?? 0 : 0
      );
      const fNb = naiveBayesFit(
        fpsFor(RDKit, fAct, cfg2048, cache).filter(Boolean),
        fpsFor(RDKit, fDec, cfg2048, cache).filter(Boolean),
        2048
      );
      scores["control_naive_bayes_fitted_on_foreign_target"] = testFp2048.map((fp) =>
        fp ? naiveBayesScore(fNb, fp) ?? 0 : 0
      );
    }
  }

  const refsUsed = (name) => {
    if (name === SINGLE_REF) return 1;
    if (name.startsWith("naive_bayes") || name.startsWith("logistic") || name.startsWith("control_")) {
      return 0;
    }
    return refFp2048.length;
  };
  const trainFitRows = (name) =>
    name.startsWith("naive_bayes") ||
    name.startsWith("logistic") ||
    name.startsWith("hybrid") ||
    name.startsWith("control_")
      ? trainActives.length + trainDecoys.length
      : 0;

  const out = {};
  for (const [name, s] of Object.entries(scores)) {
    out[name] = {
      target_id: target.target_id,
      gene_symbol: target.gene_symbol,
      n_test: test.length,
      n_refs: refsUsed(name),
      n_train_rows_fitted: trainFitRows(name),
      lambda: name.startsWith("logistic") || name.startsWith("hybrid_logistic")
        ? lambdaPick.lambda
        : undefined,
      ...evaluateRankerMetrics(labels, s, { nBoot: 1000, seed: SEED }),
    };
  }
  return out;
}

/* ---------------------------------------------------------------- main --- */

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load.");

  const bench = JSON.parse(fs.readFileSync(BENCHMARK, "utf8"));
  const targets = bench.targets.filter((t) => t.passes_sanity);
  process.stderr.write(`[task17] ${targets.length} sanity-passing targets\n`);

  const cache = new Map();
  const perConfig = {};
  for (let ti = 0; ti < targets.length; ti += 1) {
    const t = targets[ti];
    // The foreign target is the next one in the panel, which pairs each target
    // with a different protein deterministically.
    const foreign = targets[(ti + 1) % targets.length];
    const res = scoreTarget(
      RDKit,
      t,
      cache,
      foreign.target_id === t.target_id ? null : foreign.train_compounds || []
    );
    if (!res) continue;
    for (const [name, row] of Object.entries(res)) {
      (perConfig[name] ||= []).push(row);
    }
  }
  const names = Object.keys(perConfig);
  process.stderr.write(`[task17] scored ${names.length} configurations\n`);

  const byTarget = (rows, metric) => rows.map((r) => r[metric]);

  const summary = {};
  for (const name of names) {
    const rows = perConfig[name];
    const e = {};
    for (const metric of ["roc_auc", "bedroc_20", "ef_5pct", "pr_auc"]) {
      const v = byTarget(rows, metric).filter((x) => Number.isFinite(x));
      const ci = panelCi(v);
      e[metric] = {
        mean: Number(mean(v).toFixed(4)),
        median: Number(median(v).toFixed(4)),
        sd_across_targets: Number((sd(v) ?? 0).toFixed(4)),
        ci_low: ci[0],
        ci_high: ci[1],
      };
    }
    e.mean_references = Number(mean(byTarget(rows, "n_refs")).toFixed(1));
    e.mean_train_rows_fitted = Number(
      mean(byTarget(rows, "n_train_rows_fitted")).toFixed(1)
    );
    summary[name] = e;
  }

  // Paired comparisons against BOTH references: the original single-reference
  // baseline for continuity, and group fusion, which is the bar that matters.
  const comparisons = {};
  for (const ref of [SINGLE_REF, FUSION_BAR]) {
    const refRows = perConfig[ref];
    const idx = new Map(refRows.map((r, i) => [r.target_id, i]));
    for (const metric of ["roc_auc", "bedroc_20"]) {
      const refVals = byTarget(refRows, metric);
      const tests = [];
      for (const name of names) {
        if (name === ref) continue;
        if (name.startsWith("control_")) continue;
        const diffs = perConfig[name]
          .map((r) => {
            const i = idx.get(r.target_id);
            return i === undefined ? null : r[metric] - refVals[i];
          })
          .filter((x) => x !== null && Number.isFinite(x));
        if (!diffs.length) continue;
        tests.push({ name, ...pairedCi(diffs) });
      }
      assertBootstrapResolution(tests.length);
      tests.sort((a, b) => a.p_value - b.p_value);
      let maxSoFar = 0;
      for (let i = 0; i < tests.length; i += 1) {
        const adj = Math.min(1, tests[i].p_value * (tests.length - i));
        maxSoFar = Math.max(maxSoFar, adj);
        tests[i].p_holm = Number(maxSoFar.toFixed(5));
        tests[i].survives_holm_05 = maxSoFar < 0.05;
      }
      comparisons[`${metric}__vs__${ref}`] = {
        reference: ref,
        metric,
        n_comparisons: tests.length,
        bootstrap_resamples: N_BOOT,
        p_value_floor: Number((2 / (N_BOOT + 1)).toFixed(6)),
        holm_threshold_at_05: Number((0.05 / tests.length).toFixed(6)),
        test_can_reject: 2 / (N_BOOT + 1) < 0.05 / tests.length,
        n_intervals_excluding_zero: tests.filter((t) => t.p_value < 0.05).length,
        n_surviving_holm: tests.filter((t) => t.survives_holm_05).length,
        tests,
      };
    }
  }

  const rocDiffSds = comparisons[`roc_auc__vs__${FUSION_BAR}`].tests
    .map((t) => t.sd_of_difference)
    .filter((x) => x > 0);
  const medSd = median(rocDiffSds);

  const report = {
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/task17_roc_improvement.mjs",
    benchmark: rel(BENCHMARK),
    benchmark_id: bench.benchmark_id || null,
    split_method: bench.split_method || null,
    decoy_method: bench.decoy_method || null,
    n_targets_evaluated: perConfig[SINGLE_REF].length,
    primary_metric: PRIMARY,
    protocol: {
      single_reference_baseline: SINGLE_REF,
      fusion_bar: FUSION_BAR,
      note:
        "Group fusion is already demonstrated on this panel, so the question is " +
        "whether anything beats IT. Deltas are reported against both the original " +
        "single-reference baseline and the fusion bar; the second is the one that " +
        "decides whether a method is worth anything.",
      leakage_control:
        "Supervised models fit on training compounds only. assertNoTestLeakage " +
        "throws if any training row matches a held-out compound by ChEMBL id or " +
        "canonical SMILES. Logistic lambda is chosen by cross-validation whose " +
        "folds are split by Murcko scaffold, so it is not tuned against analogues " +
        "of its own validation actives.",
      supervised_caveat:
        "Decoys are property-matched with a Tanimoto ceiling. A model trained to " +
        "separate training actives from training decoys may learn that " +
        "construction rather than activity, and since test decoys come from the " +
        "same process this benchmark cannot tell the two apart. Any gain from a " +
        "supervised method here is an upper bound on what it would deliver " +
        "against a library that was not built as a decoy set.",
    },
    power_roc_auc_vs_fusion: {
      median_sd_of_difference: medSd === null ? null : Number(medSd.toFixed(4)),
      n_for_delta_0_02: targetsNeeded(medSd, 0.02),
      n_for_delta_0_05: targetsNeeded(medSd, 0.05),
      panel: perConfig[SINGLE_REF].length,
      note:
        "Beating an already-strong comparator means the effect to detect is small, " +
        "so the relevant question is the panel needed for a few points of AUC " +
        "rather than ten.",
    },
    controls: (() => {
      const out = {};
      for (const name of names.filter((n) => n.startsWith("control_"))) {
        const v = perConfig[name].map((r) => r.roc_auc).filter(Number.isFinite);
        const ci = panelCi(v);
        out[name] = {
          roc_auc_mean: Number(mean(v).toFixed(4)),
          ci_low: ci[0],
          ci_high: ci[1],
          n_targets: v.length,
          interpretation:
            ci[0] > 0.5
              ? "ABOVE CHANCE: a model that has never seen this target still ranks its " +
                "actives above its decoys, so part of the supervised gain is the decoy " +
                "construction rather than target-specific activity."
              : "At or below chance, so the supervised gain is target-specific rather " +
                "than an artefact of how the decoys were built.",
        };
      }
      return out;
    })(),
    comparisons,
    summary,
    per_target: perConfig,
  };

  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(`[task17] wrote ${rel(OUT_JSON)}\n`);
  fs.writeFileSync(OUT_MD, renderMarkdown(report));
  process.stderr.write(`[task17] wrote ${rel(OUT_MD)}\n`);
  return report;
}

function renderMarkdown(r) {
  const S = r.summary;
  const f = (v, d = 4) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
  const sgn = (v, d = 4) => (v === null ? "—" : (v >= 0 ? "+" : "") + Number(v).toFixed(d));
  const code = (x) => "`" + x + "`";
  const L = [];

  const vsFusion = r.comparisons[`roc_auc__vs__${r.protocol.fusion_bar}`];
  const vsBase = r.comparisons[`roc_auc__vs__${r.protocol.single_reference_baseline}`];
  const beat = vsFusion.tests.filter((t) => t.survives_holm_05 && t.delta > 0);

  L.push("# Task 17 — Can anything beat group fusion on ROC-AUC?");
  L.push("");
  L.push(`Generated ${r.generated_at} by ${code(r.generator)}.`);
  L.push("");
  L.push(
    `${r.n_targets_evaluated} sanity-passing targets, split ${code(r.split_method)}, ` +
      `decoys ${code(r.decoy_method)}. Neither was changed.`
  );
  L.push("");
  // The control decides what the supervised numbers mean, so it belongs in the
  // headline rather than in a caveats section further down.
  const ctrl = (r.controls || {}).control_logistic_fitted_on_foreign_target || null;
  const artefact = ctrl ? ctrl.roc_auc_mean - 0.5 : null;
  const bestAdv = beat.length ? Math.max(...beat.map((t) => t.delta)) : 0;
  const artefactDominates = artefact !== null && ctrl.ci_low > 0.5 && artefact >= bestAdv;

  L.push("## Headline");
  L.push("");
  if (beat.length) {
    L.push(
      `On the benchmark as written, ${beat.length} method(s) beat group fusion on ` +
        `ROC-AUC and survive Holm correction: ` +
        beat.map((t) => `${code(t.name)} ${sgn(t.delta)}`).join(", ") + "."
    );
    L.push("");
  } else {
    L.push(
      "**Nothing beats group fusion on ROC-AUC.** No method here clears the fusion " +
        "bar with an interval excluding zero after Holm correction over " +
        `${vsFusion.n_comparisons} comparisons.`
    );
    L.push("");
  }
  if (artefactDominates) {
    L.push(
      `**But that gain is not demonstrated to be pharmacological.** A model of the ` +
        `same class fitted on a DIFFERENT target - one whose biology it has never ` +
        `seen - still reaches ROC-AUC ${f(ctrl.roc_auc_mean)} [${f(ctrl.ci_low)}, ` +
        `${f(ctrl.ci_high)}] on this panel, which is ${sgn(artefact)} above chance with ` +
        `an interval excluding 0.5. That artefact is LARGER than the best measured ` +
        `advantage over fusion (${sgn(bestAdv)}), so this benchmark cannot establish ` +
        `that supervised ranking beats fusion for reasons that would survive contact ` +
        `with a real library.`
    );
    L.push("");
    L.push(
      "The mechanism is not subtle. The decoys are property-matched with a Tanimoto " +
        "ceiling, which makes \"decoy\" a learnable construction. Fusion never trains " +
        "on decoys and so cannot exploit it; any method that fits on the negative " +
        "labels can. The comparison is therefore not symmetric, and the asymmetry " +
        "favours the supervised methods."
    );
    L.push("");
  }
  L.push(
    `Fusion itself remains far above the original single-reference baseline ` +
      `(${f(S[r.protocol.single_reference_baseline].roc_auc.mean)} to ` +
      `${f(S[r.protocol.fusion_bar].roc_auc.mean)}), so the ceiling being hit is fusion's, ` +
      "not the baseline's."
  );
  L.push("");
  L.push("## ROC-AUC, every method");
  L.push("");
  L.push(
    "| method | ROC-AUC | Δ vs single-ref | Δ vs fusion bar | p_holm vs fusion | refs | train rows fitted |"
  );
  L.push("|---|---:|---|---|---:|---:|---:|");
  const dOf = (block, name) => block.tests.find((t) => t.name === name);
  for (const [name, e] of Object.entries(S).sort(
    (a, b) => b[1].roc_auc.mean - a[1].roc_auc.mean
  )) {
    const db = dOf(vsBase, name);
    const df = dOf(vsFusion, name);
    const isControl = name.startsWith("control_");
    const cell = (t, selfLabel) =>
      t ? `${sgn(t.delta)} [${sgn(t.ci_low)}, ${sgn(t.ci_high)}]` : selfLabel;
    L.push(
      `| ${code(name)} | **${f(e.roc_auc.mean)}** | ` +
        cell(db, isControl ? "_(control, outside the family)_" : "_(reference)_") +
        " | " +
        cell(df, isControl ? "_(control)_" : "_(bar)_") +
        " | " +
        (df ? f(df.p_holm, 4) : "—") +
        ` | ${e.mean_references} | ${e.mean_train_rows_fitted} |`
    );
  }
  L.push("");
  L.push(
    `Against the fusion bar: ${vsFusion.n_intervals_excluding_zero} of ` +
      `${vsFusion.n_comparisons} intervals exclude zero, ${vsFusion.n_surviving_holm} ` +
      `survive Holm. The bootstrap used ${vsFusion.bootstrap_resamples} resamples, a ` +
      `p-value floor of ${vsFusion.p_value_floor} against a Holm threshold of ` +
      `${vsFusion.holm_threshold_at_05}, so the test could reject.`
  );
  L.push("");
  L.push("## What each method was testing, and what happened");
  L.push("");
  for (const t of [...vsFusion.tests].sort((a, b) => b.delta - a.delta)) {
    L.push(
      `- ${code(t.name)} — ${sgn(t.delta)} ROC-AUC against fusion ` +
        `[${sgn(t.ci_low)}, ${sgn(t.ci_high)}], p_holm ${f(t.p_holm, 4)}, ` +
        `better on ${t.n_improved} of ${t.n_improved + t.n_worsened} targets.`
    );
  }
  L.push("");
  L.push("## Power");
  L.push("");
  const pw = r.power_roc_auc_vs_fusion;
  L.push(pw.note);
  L.push("");
  L.push(
    `Median paired SD of the ROC-AUC difference against fusion is ` +
      `${f(pw.median_sd_of_difference)}, so detecting +0.02 would need about ` +
      `${pw.n_for_delta_0_02} targets and +0.05 about ${pw.n_for_delta_0_05}. The panel ` +
      `has ${pw.panel}.`
  );
  L.push("");
  L.push("## The cross-target control");
  L.push("");
  L.push(
    "Each supervised model was refitted on another target's training compounds and " +
      "used to rank this target's held-out set. A model that has never seen a target " +
      "knows nothing about what binds it, so anything above chance here is the decoy " +
      "construction showing through."
  );
  L.push("");
  L.push("| control | ROC-AUC | 95% CI | above chance |");
  L.push("|---|---:|---|---:|");
  for (const [name, c] of Object.entries(r.controls || {})) {
    L.push(
      `| ${code(name)} | **${f(c.roc_auc_mean)}** | [${f(c.ci_low)}, ${f(c.ci_high)}] | ` +
        `${sgn(c.roc_auc_mean - 0.5)} |`
    );
  }
  L.push("");
  if (ctrl) {
    const own = S["logistic_l2__morgan_r2_2048"];
    if (own) {
      const share = ((ctrl.roc_auc_mean - 0.5) / (own.roc_auc.mean - 0.5)) * 100;
      L.push(
        `Put another way, ${share.toFixed(1)}% of the supervised model's above-chance ` +
          `performance on this panel is reachable without knowing which protein is ` +
          `being screened.`
      );
      L.push("");
    }
  }
  L.push("## Limits of the supervised methods on this benchmark");
  L.push("");
  L.push(r.protocol.supervised_caveat);
  L.push("");
  L.push("## Leakage control");
  L.push("");
  L.push(r.protocol.leakage_control);
  L.push("");
  L.push("## Reproducing");
  L.push("");
  L.push("```");
  L.push("node benchmark/docking/scripts/task17_roc_improvement.mjs");
  L.push("```");
  L.push("");
  return L.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    process.stderr.write(`[task17] FAILED: ${err.stack || err}\n`);
    process.exit(1);
  });
}
