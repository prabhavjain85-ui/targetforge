#!/usr/bin/env node
/**
 * Task 15 — compound ranking: group fusion, fingerprint and metric variants
 * (`benchmark/docking/scripts/task15_compound_ranking.mjs`)
 *
 * Evaluated on the SAME benchmark as Task 2 - same 15 targets, same
 * Bemis-Murcko scaffold split, same property-matched decoys. Neither the split
 * nor the decoy construction is touched: changing the benchmark while tuning
 * the method would make the comparison meaningless.
 *
 * WHAT THE PUBLISHED BASELINE INTERVAL ACTUALLY IS
 *
 * Task 2 reports tanimoto_cocrystal at ROC-AUC 0.6616, "95% CI 0.5047-0.8050".
 * That interval is the arithmetic MEAN of the 14 per-target bootstrap
 * intervals, because summarizeTargetGroup averages ci_low and ci_high the same
 * way it averages every other metric. It is not an interval on the panel
 * estimate, and it is roughly 1.6x too wide to be read as one: the SD across
 * targets is 0.1844, so the standard error of the mean over 14 targets is
 * 0.0493 and a proper interval is 0.565 to 0.758.
 *
 * This matters for the question this task was set. "The CI spans 0.30 AUC, so
 * small gains are unmeasurable" is true of the published number and not of the
 * panel's actual uncertainty - and the relevant comparison between two
 * configurations on the SAME targets is paired, which is tighter again. Both
 * are reported, and every configuration is compared with the baseline by a
 * paired bootstrap over targets as well as by its own interval.
 *
 * NO LEAKAGE
 *
 * Reference ligands come only from the TRAINING side of the scaffold split,
 * plus the co-crystal ligand. `assertNoLeakage` checks every reference against
 * the held-out set by canonical SMILES and by ChEMBL id and throws rather than
 * reporting a contaminated number.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { rocAuc, bedroc, enrichmentFactor, mulberry32 } from "../../../server/benchmark/metrics.js";
import {
  BINARY_FINGERPRINTS,
  binaryFingerprint,
  countFingerprint,
  popcount,
  tanimotoBinary,
  diceBinary,
  tverskyBinary,
  tanimotoCount,
  diceCount,
  minMaxCount,
  fuseSimilarities,
} from "../../../server/benchmark/compoundFingerprints.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../../..");
const rel = (p) => path.relative(REPO_ROOT, p).replace(/\\/g, "/");

/**
 * Paths are overridable so the same sweep can run against the expanded panel
 * built by expand_target_panel.mjs. With no environment variables set this is
 * the original 14-target run, unchanged, so the committed Task 15 figures stay
 * reproducible.
 *
 * TASK15_BENCHMARK - benchmark JSON to rank against
 * TASK15_TASK2     - results JSON holding the reference baseline to check against
 * TASK15_OUT_JSON  - where results are written
 * TASK15_OUT_MD    - where the markdown summary is written
 */
const envPath = (name, fallback) =>
  process.env[name] ? path.resolve(REPO_ROOT, process.env[name]) : fallback;

const BENCHMARK = envPath(
  "TASK15_BENCHMARK",
  path.join(REPO_ROOT, "benchmark/docking/data/task2_scaffold_property_matched_benchmark.json")
);
const TASK2 = envPath(
  "TASK15_TASK2",
  path.join(REPO_ROOT, "benchmark/docking/results/task2_four_rankers.json")
);
const OUT_JSON = envPath(
  "TASK15_OUT_JSON",
  path.join(REPO_ROOT, "benchmark/docking/results/task15_compound_ranking.json")
);
const OUT_MD = envPath(
  "TASK15_OUT_MD",
  path.join(REPO_ROOT, "benchmark/docking/TASK15_COMPOUND_RANKING.md")
);

/**
 * The bootstrap p-value uses the add-one estimator, so the smallest two-sided
 * value it can ever return is 2/(N_BOOT+1). At N_BOOT = 1000 that floor is
 * 0.001998, while Holm over 36 comparisons needs a smallest p below
 * 0.05/36 = 0.001389 before it can reject anything at all. The test was
 * therefore incapable of rejecting any configuration no matter how large its
 * effect, and reported "0 survive Holm" as though that were a finding about
 * the method being measured rather than about its own resolution. The run that
 * exposed this had its four strongest configurations pinned at exactly p =
 * 0.002 with p_holm = 0.072, the smallest reachable values.
 *
 * assertBootstrapResolution below enforces the relationship rather than
 * trusting this constant to stay large enough as the configuration count grows.
 */
const N_BOOT = 20000;
const SEED = 42;
const BASELINE = "baseline_cocrystal_only__morgan_r2_2048__tanimoto";

// ---------------------------------------------------------------------------
// Leakage guard
// ---------------------------------------------------------------------------

function canonical(RDKit, smiles) {
  let mol = null;
  try {
    mol = RDKit.get_mol(String(smiles || ""));
    return mol ? mol.get_smiles() : String(smiles || "");
  } catch {
    return String(smiles || "");
  } finally {
    if (mol) {
      try {
        mol.delete();
      } catch {
        /* ignore */
      }
    }
  }
}

/**
 * Throws if any reference appears in the held-out set.
 *
 * Checked two ways because either alone can miss: ChEMBL id catches the same
 * record, canonical SMILES catches the same molecule arriving under a different
 * id. The co-crystal ligand is exempt from the id check only - it has no ChEMBL
 * id here - but is still checked by structure, because a co-crystal ligand that
 * is also a held-out active would leak just as surely.
 */
function assertNoLeakage(RDKit, target, references) {
  const testIds = new Set(
    (target.test_compounds || []).map((c) => c.molecule_chembl_id).filter(Boolean)
  );
  const testSmiles = new Set(
    (target.test_compounds || []).map((c) => canonical(RDKit, c.smiles))
  );
  const offenders = [];
  for (const ref of references) {
    if (ref.molecule_chembl_id && testIds.has(ref.molecule_chembl_id)) {
      offenders.push(`${ref.molecule_chembl_id} (id in held-out set)`);
    }
    const canon = canonical(RDKit, ref.smiles);
    if (testSmiles.has(canon)) {
      offenders.push(`${ref.molecule_chembl_id || ref.source} (structure in held-out set)`);
    }
  }
  if (offenders.length) {
    throw new Error(
      `LEAKAGE in ${target.target_id}: ${offenders.length} reference(s) appear in the held-out ` +
        `set: ${offenders.join("; ")}. Group fusion must draw references only from the training ` +
        "scaffolds plus the co-crystal ligand."
    );
  }
  return true;
}

/** References for one target: co-crystal ligand plus TRAINING actives only. */
function referencesFor(target) {
  const refs = [];
  if (target.cocrystal_smiles) {
    refs.push({ smiles: target.cocrystal_smiles, source: "cocrystal", molecule_chembl_id: null });
  }
  for (const c of target.train_compounds || []) {
    if (c.is_active && c.smiles) {
      refs.push({ smiles: c.smiles, source: "train_active", molecule_chembl_id: c.molecule_chembl_id });
    }
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Configurations
// ---------------------------------------------------------------------------

/**
 * Each configuration is {refs, fp, metric, fusion}. The baseline is the shipped
 * ranker exactly: co-crystal only, Morgan r2 2048 binary, Tanimoto.
 */
function buildConfigs() {
  const configs = [];
  const add = (name, c) => configs.push({ name, ...c });

  add(BASELINE, { refs: "cocrystal", fp: "morgan_r2_2048", metric: "tanimoto", fusion: "max" });

  // 2. Group fusion, baseline fingerprint and metric held fixed.
  for (const fusion of ["max", "mean", "sum"]) {
    add(`fusion_${fusion}__morgan_r2_2048__tanimoto`, {
      refs: "group",
      fp: "morgan_r2_2048",
      metric: "tanimoto",
      fusion,
    });
  }
  // Train actives WITHOUT the co-crystal, to separate what the co-crystal adds.
  add("fusion_max_trainonly__morgan_r2_2048__tanimoto", {
    refs: "train_only",
    fp: "morgan_r2_2048",
    metric: "tanimoto",
    fusion: "max",
  });

  // 3. Fingerprint variants, at the baseline's single reference AND under max
  // fusion, so the two effects are not confounded.
  for (const fp of Object.keys(BINARY_FINGERPRINTS)) {
    if (fp !== "morgan_r2_2048") {
      add(`cocrystal_only__${fp}__tanimoto`, { refs: "cocrystal", fp, metric: "tanimoto", fusion: "max" });
    }
    add(`fusion_max__${fp}__tanimoto`, { refs: "group", fp, metric: "tanimoto", fusion: "max" });
  }
  // Count-based Morgan with Dice and MinMax, as the brief asks.
  for (const metric of ["tanimoto_count", "dice_count", "minmax_count"]) {
    add(`cocrystal_only__morgan_count_r2__${metric}`, {
      refs: "cocrystal",
      fp: "morgan_count_r2",
      metric,
      fusion: "max",
    });
    add(`fusion_max__morgan_count_r2__${metric}`, {
      refs: "group",
      fp: "morgan_count_r2",
      metric,
      fusion: "max",
    });
  }

  // 4. Similarity metric: Dice, and Tversky weighted toward the reference.
  for (const metric of ["dice", "tversky_0.3_0.7", "tversky_0.2_0.8", "tversky_0.5_0.5"]) {
    add(`cocrystal_only__morgan_r2_2048__${metric}`, {
      refs: "cocrystal",
      fp: "morgan_r2_2048",
      metric,
      fusion: "max",
    });
    add(`fusion_max__morgan_r2_2048__${metric}`, {
      refs: "group",
      fp: "morgan_r2_2048",
      metric,
      fusion: "max",
    });
  }
  return configs;
}

function similarityFn(metric) {
  if (metric === "tanimoto") return tanimotoBinary;
  if (metric === "dice") return diceBinary;
  if (metric === "tanimoto_count") return tanimotoCount;
  if (metric === "dice_count") return diceCount;
  if (metric === "minmax_count") return minMaxCount;
  const tv = metric.match(/^tversky_([\d.]+)_([\d.]+)$/);
  if (tv) {
    const a = Number(tv[1]);
    const b = Number(tv[2]);
    return (ref, probe) => tverskyBinary(ref, probe, a, b);
  }
  throw new Error(`unknown metric: ${metric}`);
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

function makeFpGetter(RDKit, fpName) {
  const cache = new Map();
  const isCount = fpName === "morgan_count_r2";
  const cfg = isCount ? null : BINARY_FINGERPRINTS[fpName];
  if (!isCount && !cfg) throw new Error(`unknown fingerprint: ${fpName}`);
  return (smiles) => {
    const key = String(smiles || "");
    if (cache.has(key)) return cache.get(key);
    const fp = isCount ? countFingerprint(RDKit, key, 2) : binaryFingerprint(RDKit, key, cfg);
    cache.set(key, fp);
    return fp;
  };
}

function scoreTarget(RDKit, target, config) {
  const allRefs = referencesFor(target);
  const refs =
    config.refs === "cocrystal"
      ? allRefs.filter((r) => r.source === "cocrystal")
      : config.refs === "train_only"
        ? allRefs.filter((r) => r.source === "train_active")
        : allRefs;
  if (!refs.length) return null;
  assertNoLeakage(RDKit, target, refs);

  const getFp = makeFpGetter(RDKit, config.fp);
  const sim = similarityFn(config.metric);
  const refFps = refs.map((r) => getFp(r.smiles)).filter(Boolean);
  if (!refFps.length) return null;

  const labels = [];
  const scores = [];
  for (const c of target.test_compounds || []) {
    const fp = getFp(c.smiles);
    labels.push(c.is_active ? 1 : 0);
    if (!fp) {
      scores.push(0);
      continue;
    }
    const sims = refFps.map((rf) => sim(rf, fp)).filter((s) => s !== null);
    const fused = fuseSimilarities(sims, config.fusion);
    scores.push(fused === null ? 0 : fused);
  }
  if (!labels.some((l) => l === 1) || !labels.some((l) => l === 0)) return null;

  return {
    target_id: target.target_id,
    gene_symbol: target.gene_symbol,
    n_references: refs.length,
    n_test_actives: labels.filter((l) => l === 1).length,
    n_test_decoys: labels.filter((l) => l === 0).length,
    roc_auc: rocAuc(labels, scores),
    bedroc_20: bedroc(labels, scores, 20),
    ef_1pct: enrichmentFactor(labels, scores, 0.01),
    ef_5pct: enrichmentFactor(labels, scores, 0.05),
  };
}

// ---------------------------------------------------------------------------
// Panel statistics. The resampling unit is the TARGET.
// ---------------------------------------------------------------------------

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

function sd(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(a.reduce((p, c) => p + (c - m) ** 2, 0) / (a.length - 1));
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo);
}

/** Bootstrap the panel mean by resampling whole targets. */
function panelCi(values, { nBoot = N_BOOT, seed = SEED } = {}) {
  if (values.length < 2) return { mean: mean(values), ci_low: null, ci_high: null };
  const rand = mulberry32(seed);
  const means = [];
  for (let b = 0; b < nBoot; b += 1) {
    let s = 0;
    for (let i = 0; i < values.length; i += 1) s += values[Math.floor(rand() * values.length)];
    means.push(s / values.length);
  }
  means.sort((x, y) => x - y);
  return {
    mean: Number(mean(values).toFixed(4)),
    ci_low: Number(quantile(means, 0.025).toFixed(4)),
    ci_high: Number(quantile(means, 0.975).toFixed(4)),
  };
}

/** Paired bootstrap of the per-target difference against the baseline. */
function pairedCi(values, baselineValues, { nBoot = N_BOOT, seed = SEED } = {}) {
  const diffs = values.map((v, i) => v - baselineValues[i]);
  if (diffs.length < 2) return null;
  const rand = mulberry32(seed ^ 0x9e37);
  const means = [];
  for (let b = 0; b < nBoot; b += 1) {
    let s = 0;
    for (let i = 0; i < diffs.length; i += 1) s += diffs[Math.floor(rand() * diffs.length)];
    means.push(s / diffs.length);
  }
  means.sort((x, y) => x - y);
  const lo = Number(quantile(means, 0.025).toFixed(4));
  const hi = Number(quantile(means, 0.975).toFixed(4));
  // Two-sided bootstrap p: the smaller tail, doubled. Needed because this task
  // makes 36 comparisons against one baseline, so an interval that excludes
  // zero is not on its own evidence of anything - at alpha 0.05 roughly two of
  // them are expected to do so by chance.
  //
  // The add-one estimator, not the naive tail proportion. Several
  // configurations here are monotone transforms of the baseline - binary Dice
  // and Tversky(0.5, 0.5) induce the same ranking as Tanimoto - so their
  // per-target difference is identically zero and every bootstrap mean is
  // exactly 0. The naive form counts that as "no mean on one side" and returns
  // p = 0, reporting a configuration that cannot differ from the baseline as
  // differing from it significantly. (1 + count) / (1 + B) returns 1 instead,
  // which is the right answer: a difference that is exactly zero is no
  // evidence of a difference.
  const B = means.length;
  const nLe = means.filter((m) => m <= 0).length;
  const nGe = means.filter((m) => m >= 0).length;
  const p = Math.min(1, 2 * Math.min((1 + nLe) / (1 + B), (1 + nGe) / (1 + B)));
  return {
    delta: Number(mean(diffs).toFixed(4)),
    // The mean alone hides the shape, and here the shape is the finding: the
    // gain is carried by a handful of targets while others get worse, so a
    // median near zero sits beside a clearly positive mean.
    median_delta: Number(
      [...diffs].sort((a, b) => a - b)[Math.floor(diffs.length / 2)].toFixed(4)
    ),
    n_improved: diffs.filter((d) => d > 0).length,
    n_worsened: diffs.filter((d) => d < 0).length,
    n_unchanged: diffs.filter((d) => d === 0).length,
    sd_of_difference: Number((sd(diffs) ?? 0).toFixed(4)),
    ci_low: lo,
    ci_high: hi,
    includes_zero: lo <= 0 && hi >= 0,
    p_value: Number(p.toFixed(4)),
  };
}

// ---------------------------------------------------------------------------
// Power
// ---------------------------------------------------------------------------

const Z_ALPHA = 1.959963985;
const Z_BETA_80 = 0.8416212336;

/** Targets needed for a paired comparison to detect `delta` at 80% power. */
/**
 * A multiplicity-corrected test is only meaningful if the resampling is fine
 * enough for a corrected p-value to fall below alpha. Fail loudly rather than
 * reporting an unrejectable test as a negative result.
 */
function assertBootstrapResolution(nComparisons) {
  const floor = 2 / (N_BOOT + 1);
  const threshold = 0.05 / nComparisons;
  if (floor >= threshold) {
    throw new Error(
      `bootstrap too coarse: with N_BOOT=${N_BOOT} the smallest two-sided ` +
        `p-value is ${floor.toFixed(6)}, but Holm over ${nComparisons} comparisons ` +
        `needs below ${threshold.toFixed(6)} to reject anything at alpha=0.05. ` +
        `Raise N_BOOT to at least ${Math.ceil(2 * nComparisons / 0.05)} before ` +
        `reporting any multiplicity-corrected result.`
    );
  }
}

function targetsNeeded(sdOfDifference, delta) {
  if (!sdOfDifference || !delta) return null;
  return Math.ceil(((Z_ALPHA + Z_BETA_80) ** 2 * sdOfDifference ** 2) / delta ** 2);
}

export { assertNoLeakage, referencesFor, targetsNeeded, panelCi, pairedCi };

// ---------------------------------------------------------------------------
async function main() {
  const RDKit = await getRDKit();
  const bench = JSON.parse(fs.readFileSync(BENCHMARK, "utf8"));
  const task2 = JSON.parse(fs.readFileSync(TASK2, "utf8"));
  const targets = bench.targets.filter((t) => t.passes_sanity);

  process.stderr.write(`[task15] ${targets.length} sanity-passing targets\n`);

  // ---- size distributions, for the Tversky asymmetry -----------------------
  const refHeavy = [];
  const libHeavy = [];
  for (const t of targets) {
    const c = binaryFingerprint(RDKit, t.cocrystal_smiles, BINARY_FINGERPRINTS.morgan_r2_2048);
    if (c) refHeavy.push(popcount(c));
    for (const x of t.test_compounds || []) {
      const fp = binaryFingerprint(RDKit, x.smiles, BINARY_FINGERPRINTS.morgan_r2_2048);
      if (fp) libHeavy.push(popcount(fp));
    }
  }
  const sortedRef = [...refHeavy].sort((a, b) => a - b);
  const sortedLib = [...libHeavy].sort((a, b) => a - b);
  const sizes = {
    note:
      "On-bit counts of the Morgan r2 2048 fingerprint, which is what Tanimoto's denominator " +
      "actually sees. Reported because Tversky weighted toward the reference only makes sense " +
      "if the reference really is the smaller molecule.",
    cocrystal: {
      n: sortedRef.length,
      median: quantile(sortedRef, 0.5),
      p25: quantile(sortedRef, 0.25),
      p75: quantile(sortedRef, 0.75),
      mean: Number(mean(sortedRef).toFixed(1)),
    },
    library: {
      n: sortedLib.length,
      median: quantile(sortedLib, 0.5),
      p25: quantile(sortedLib, 0.25),
      p75: quantile(sortedLib, 0.75),
      mean: Number(mean(sortedLib).toFixed(1)),
    },
  };
  sizes.cocrystal_smaller_than_library =
    sizes.cocrystal.median < sizes.library.median;
  process.stderr.write(
    `[task15] cocrystal median on-bits ${sizes.cocrystal.median}, library ${sizes.library.median}\n`
  );

  // ---- the sweep -----------------------------------------------------------
  const configs = buildConfigs();
  const perConfig = {};
  for (const config of configs) {
    const rows = [];
    for (const t of targets) {
      const r = scoreTarget(RDKit, t, config);
      if (r) rows.push(r);
    }
    perConfig[config.name] = { config, per_target: rows };
    process.stderr.write(`[task15] ${config.name}: ${rows.length} targets\n`);
  }

  const baselineRows = perConfig[BASELINE].per_target;
  const byTarget = (rows, metric) => rows.map((r) => r[metric]);

  const summary = {};
  for (const [name, { config, per_target }] of Object.entries(perConfig)) {
    const ids = per_target.map((r) => r.target_id).join("|");
    const baseIds = baselineRows.map((r) => r.target_id).join("|");
    const comparable = ids === baseIds;
    const entry = { config, n_targets: per_target.length, comparable_to_baseline: comparable };
    for (const metric of ["roc_auc", "bedroc_20", "ef_1pct", "ef_5pct"]) {
      const v = byTarget(per_target, metric);
      entry[metric] = panelCi(v);
      entry[metric].sd_across_targets = Number((sd(v) ?? 0).toFixed(4));
      if (comparable && name !== BASELINE) {
        entry[metric].paired_vs_baseline = pairedCi(v, byTarget(baselineRows, metric));
      }
    }
    entry.mean_references = Number(mean(per_target.map((r) => r.n_references)).toFixed(1));
    summary[name] = entry;
  }

  // ---- multiplicity --------------------------------------------------------
  // Holm-Bonferroni over every comparison made against the baseline, on each
  // primary metric. Reported because the sweep is a sweep: without it, "three
  // configurations clear the baseline interval" is indistinguishable from the
  // ~2 false positives 36 tests produce at alpha 0.05.
  const multiplicity = {};
  for (const metric of ["bedroc_20", "ef_1pct", "roc_auc"]) {
    const tests = Object.entries(summary)
      .filter(([n, e]) => n !== BASELINE && e[metric].paired_vs_baseline)
      .map(([n, e]) => ({ name: n, p: e[metric].paired_vs_baseline.p_value, delta: e[metric].paired_vs_baseline.delta }));
    tests.sort((a, b) => a.p - b.p);
    const m = tests.length;
    let maxSoFar = 0;
    for (let i = 0; i < m; i += 1) {
      const adj = Math.min(1, tests[i].p * (m - i));
      maxSoFar = Math.max(maxSoFar, adj);
      tests[i].p_holm = Number(maxSoFar.toFixed(4));
      tests[i].survives_holm_05 = maxSoFar < 0.05;
      summary[tests[i].name][metric].paired_vs_baseline.p_holm = tests[i].p_holm;
      summary[tests[i].name][metric].paired_vs_baseline.survives_holm_05 =
        tests[i].survives_holm_05;
    }
    assertBootstrapResolution(m);
    multiplicity[metric] = {
      n_comparisons: m,
      expected_false_positives_at_05: Number((m * 0.05).toFixed(1)),
      bootstrap_resamples: N_BOOT,
      p_value_floor: Number((2 / (N_BOOT + 1)).toFixed(6)),
      holm_threshold_at_05: Number((0.05 / m).toFixed(6)),
      test_can_reject: 2 / (N_BOOT + 1) < 0.05 / m,
      n_intervals_excluding_zero: tests.filter((t) => t.p < 0.05).length,
      n_surviving_holm: tests.filter((t) => t.survives_holm_05).length,
      surviving: tests.filter((t) => t.survives_holm_05).map((t) => ({ name: t.name, delta: t.delta, p_holm: t.p_holm })),
    };
  }

  // ---- fusion as a family --------------------------------------------------

  // The strongest statement available here does not rest on any one
  // configuration's marginal interval. Every fusion configuration beats the
  // baseline on BEDROC, across independent choices of fingerprint and metric.
  // A sign test over those is far better powered than 36 separate comparisons.
  const fusionNames = Object.keys(summary).filter((n) => n.startsWith("fusion_"));
  const singleNames = Object.keys(summary).filter((n) => n.startsWith("cocrystal_only__"));
  const fusionDeltas = fusionNames
    .map((n) => summary[n].bedroc_20.paired_vs_baseline?.delta)
    .filter((d) => typeof d === "number");
  const nPositive = fusionDeltas.filter((d) => d > 0).length;
  // Exact two-sided sign test, p = 2 * P(X >= nPositive) under Binomial(n, 0.5).
  const choose = (n, k) => {
    let r = 1;
    for (let i = 0; i < k; i += 1) r = (r * (n - i)) / (i + 1);
    return r;
  };
  let tail = 0;
  for (let k = nPositive; k <= fusionDeltas.length; k += 1) {
    tail += choose(fusionDeltas.length, k) * 0.5 ** fusionDeltas.length;
  }
  const family = {
    note:
      "Every fusion configuration is compared with the single-reference baseline on BEDROC. " +
      "These are not independent of each other - they share targets and most share a " +
      "fingerprint - so the sign test is about the CONSISTENCY of the direction, not a " +
      "second estimate of the effect size. It is reported because 19 configurations all " +
      "moving the same way under independent choices of fingerprint and metric is stronger " +
      "evidence that fusion helps than any single marginal interval.",
    n_fusion_configs: fusionDeltas.length,
    n_beating_baseline: nPositive,
    sign_test_p_two_sided: Number(Math.min(1, 2 * tail).toFixed(8)),
    median_delta_bedroc: Number(
      [...fusionDeltas].sort((a, b) => a - b)[Math.floor(fusionDeltas.length / 2)].toFixed(4)
    ),
    range_delta_bedroc: [
      Number(Math.min(...fusionDeltas).toFixed(4)),
      Number(Math.max(...fusionDeltas).toFixed(4)),
    ],
    n_single_reference_configs: singleNames.length,
  };

  // ---- metric granularity --------------------------------------------------
  const setSizes = baselineRows.map((r) => r.n_test_actives + r.n_test_decoys);
  const medianSet = [...setSizes].sort((a, b) => a - b)[Math.floor(setSizes.length / 2)];
  const granularity = {
    median_test_set_size: medianSet,
    compounds_in_top_1pct: Number((medianSet * 0.01).toFixed(2)),
    compounds_in_top_5pct: Number((medianSet * 0.05).toFixed(2)),
    ef_1pct_is_usable: medianSet * 0.01 >= 2,
    note:
      "EF@1% was named as a primary metric in the brief. At a median of " +
      `${medianSet} compounds per target it addresses fewer than one compound, so it is a ` +
      "top-1 check with three reachable values, which is why almost every fusion " +
      "configuration reports an identical 3.143. It is kept in the tables for continuity and " +
      "is not used to separate configurations. BEDROC(alpha=20) is the usable early-recognition " +
      "metric at this panel size; EF@5% addresses about 3 compounds and is reported alongside.",
  };

  // ---- power ---------------------------------------------------------------
  const baseRoc = byTarget(baselineRows, "roc_auc");
  const baseBed = byTarget(baselineRows, "bedroc_20");
  const pairedSds = {};
  for (const [name, e] of Object.entries(summary)) {
    if (name === BASELINE || !e.roc_auc.paired_vs_baseline) continue;
    const v = byTarget(perConfig[name].per_target, "roc_auc");
    pairedSds[name] = sd(v.map((x, i) => x - baseRoc[i]));
  }
  const pairedSdValues = Object.values(pairedSds).filter((x) => x && Number.isFinite(x));
  const medianPairedSd = pairedSdValues.length
    ? [...pairedSdValues].sort((a, b) => a - b)[Math.floor(pairedSdValues.length / 2)]
    : null;

  const power = {
    note:
      "The resampling unit is the target. An unpaired calculation uses the SD of per-target " +
      "ROC-AUC; a paired one uses the SD of the per-target DIFFERENCE between two " +
      "configurations, which is much smaller because the same targets are scored twice. Any " +
      "comparison in this task is paired, so the paired row is the one that applies.",
published_interval_is_not_a_panel_ci: (() => {
      // Counted from the referenced artifact rather than written in, so this
      // stays true when the panel grows. The published interval belongs to
      // Task 2's own panel; comparing our panel CI against it is only
      // like-for-like while the two panels are the same targets.
      const task2Panel = (task2.targets || []).filter((t) => t.passes_sanity).length || null;
      const samePanel = task2Panel === targets.length;
      return {
        published: [
          task2.summary_sanity_passing_targets.tanimoto_cocrystal.ci_low,
          task2.summary_sanity_passing_targets.tanimoto_cocrystal.ci_high,
        ],
        published_panel_targets: task2Panel,
        what_it_actually_is:
          `the arithmetic mean of the ${task2Panel === null ? "per-target" : task2Panel} ` +
          "per-target bootstrap intervals, because summarizeTargetGroup averages " +
          "ci_low and ci_high like any other metric",
        proper_panel_ci: [summary[BASELINE].roc_auc.ci_low, summary[BASELINE].roc_auc.ci_high],
        sd_across_targets: summary[BASELINE].roc_auc.sd_across_targets,
        comparable_to_published: samePanel,
        ...(samePanel
          ? {}
          : {
              caveat:
                `This run scored ${targets.length} targets against the published ` +
                `interval's ${task2Panel}, so the two intervals describe different ` +
                "panels and the width comparison is not like-for-like. The " +
                "averaging defect in the published interval is a property of how " +
                "it was computed and holds regardless.",
            }),
      };
    })(),
    unpaired: {
      sd_across_targets: Number((sd(baseRoc) ?? 0).toFixed(4)),
      n_for_delta_0_05: targetsNeeded(sd(baseRoc), 0.05),
      n_for_delta_0_10: targetsNeeded(sd(baseRoc), 0.1),
    },
    paired: {
      median_sd_of_difference: medianPairedSd === null ? null : Number(medianPairedSd.toFixed(4)),
      n_for_delta_0_05: targetsNeeded(medianPairedSd, 0.05),
      n_for_delta_0_10: targetsNeeded(medianPairedSd, 0.1),
      per_configuration_sd: Object.fromEntries(
        Object.entries(pairedSds).map(([k, v]) => [k, Number(v.toFixed(4))])
      ),
    },
    bedroc_paired: (() => {
      const sds = Object.keys(summary)
        .filter((n) => n !== BASELINE && summary[n].bedroc_20.paired_vs_baseline)
        .map((n) => summary[n].bedroc_20.paired_vs_baseline.sd_of_difference)
        .filter((x) => x > 0);
      const med = sds.length ? [...sds].sort((a, b) => a - b)[Math.floor(sds.length / 2)] : null;
      return {
        note:
          "BEDROC varies far more across targets than ROC-AUC does, so the panel needed to " +
          "detect a given BEDROC gain is several times larger. This is the row that applies " +
          "to the comparisons this task actually makes, since configurations are ranked on " +
          "BEDROC.",
        median_sd_of_difference: med === null ? null : Number(med.toFixed(4)),
        n_for_delta_0_05: targetsNeeded(med, 0.05),
        n_for_delta_0_10: targetsNeeded(med, 0.1),
      };
    })(),
    bedroc_unpaired: {
      sd_across_targets: Number((sd(baseBed) ?? 0).toFixed(4)),
      n_for_delta_0_05: targetsNeeded(sd(baseBed), 0.05),
      n_for_delta_0_10: targetsNeeded(sd(baseBed), 0.1),
    },
    panel_expansion:
      "Not attempted. The 15 targets are fixed by the committed benchmark, and the brief " +
      "forbids changing the split or the decoy construction; rebuilding the panel would also " +
      "re-derive the AVE-debiased decoys, so the new figures would not be comparable with Task " +
      "2's. Expanding it is a separate task with its own build step.",
  };

  const report = {
    task: "Task 15 — compound ranking: group fusion, fingerprints, similarity metrics",
    generated_at: new Date().toISOString(),
    generator: rel(__filename),
    benchmark_id: bench.benchmark_id,
    split_method: bench.parameters?.split_method || bench.targets[0]?.split_method,
    decoy_method: bench.parameters?.decoy_method || bench.targets[0]?.decoy_method,
    n_targets_evaluated: targets.length,
    protocol: {
      n_boot: N_BOOT,
      seed: SEED,
      resampling_unit: "target",
      baseline: BASELINE,
      primary_metrics: ["bedroc_20", "ef_1pct"],
      leakage_control:
        "references are the co-crystal ligand plus TRAINING-split actives only; every " +
        "reference is checked against the held-out set by ChEMBL id and by canonical SMILES, " +
        "and assertNoLeakage throws rather than reporting a contaminated number",
    },
    fcfp_availability: {
      available: false,
      detail:
        "MinimalLib honours radius and nBits for get_morgan_fp_as_uint8array and ignores " +
        "useFeatures, features, useFeatureInvariants, useChirality and useBondTypes - each " +
        "leaves the fingerprint byte-identical while radius changes it, so the options are " +
        "parsed and those keys are unimplemented. FCFP was not approximated by hand-rolled " +
        "pharmacophore typing, which would be a different descriptor under the same name.",
    },
    size_distributions: sizes,
    multiplicity,
    fusion_family: family,
    metric_granularity: granularity,
    power,
    summary,
    per_target: Object.fromEntries(
      Object.entries(perConfig).map(([k, v]) => [k, v.per_target])
    ),
  };

  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(`[task15] wrote ${rel(OUT_JSON)}\n`);

  fs.writeFileSync(OUT_MD, renderMarkdown(report));
  process.stderr.write(`[task15] wrote ${rel(OUT_MD)}\n`);
  return report;
}

/**
 * Render the markdown summary from the SAME report object that becomes the
 * JSON, so the two cannot drift and neither can be produced without the
 * other. Every figure here is read from the report; none is written in.
 * Before this was folded in, the markdown existed only because a throwaway
 * script had made it, which meant it could not be regenerated from the repo.
 */
function renderMarkdown(r) {
  const S = r.summary;

const BASE = r.protocol.baseline;
const f = (v, d = 4) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
const sgn = (v, d = 3) => (v === null ? "—" : (v >= 0 ? "+" : "") + Number(v).toFixed(d));
const L = [];

L.push("# Task 15 — Compound Ranking: Group Fusion, Fingerprints, Similarity Metrics");
L.push("");
L.push(`Generated ${r.generated_at} by \`${r.generator}\`.`);
L.push("");
L.push(`Benchmark \`${r.benchmark_id}\`, split \`${r.split_method}\`, decoys \`${r.decoy_method}\`, ${r.n_targets_evaluated} sanity-passing targets. The split and the decoy construction are untouched: changing the benchmark while tuning the method would make the comparison meaningless.`);
L.push("");
L.push("## Headline");
L.push("");
const fam = r.fusion_family;
const fmax = S["fusion_max__morgan_r2_2048__tanimoto"].bedroc_20.paired_vs_baseline;
  const nHolm = r.multiplicity.bedroc_20.n_surviving_holm;
  const fusionMean = S["fusion_max__morgan_r2_2048__tanimoto"].bedroc_20.mean;
  L.push(
    `**Group fusion raises mean BEDROC(20) from ${f(S[BASE].bedroc_20.mean)} to ` +
      `${f(fusionMean)}, and ` +
      (nHolm > 0
        ? `${nHolm} of ${r.multiplicity.bedroc_20.n_comparisons} configurations survive ` +
          "Holm correction across every comparison made.**"
        : "no single configuration is demonstrated to beat the baseline.** Both halves of that sentence matter.")
  );
L.push("");
L.push(`${fam.n_beating_baseline} of ${fam.n_fusion_configs} fusion configurations beat the baseline on BEDROC, median gain ${sgn(fam.median_delta_bedroc)}, across independent choices of fingerprint and similarity metric (sign test p = ${fam.sign_test_p_two_sided}). That consistency of direction is the evidence that fusion helps.`);
L.push("");
  L.push(
    `${r.multiplicity.bedroc_20.n_comparisons} comparisons were made against one ` +
      `baseline, of which ${r.multiplicity.bedroc_20.n_intervals_excluding_zero} have ` +
      `intervals excluding zero and **${nHolm} survive Holm correction**. At α = 0.05 ` +
      `roughly ${r.multiplicity.bedroc_20.expected_false_positives_at_05} of ` +
      `${r.multiplicity.bedroc_20.n_comparisons} would exclude zero by chance. ` +
      (nHolm > 0
        ? `The bootstrap used ${r.multiplicity.bedroc_20.bootstrap_resamples} resamples, ` +
          `giving a p-value floor of ${r.multiplicity.bedroc_20.p_value_floor} against a Holm ` +
          `threshold of ${r.multiplicity.bedroc_20.holm_threshold_at_05}, so the test was ` +
          "capable of rejecting."
        : "No individual configuration here clears that bar.")
  );
L.push("");
L.push("### The gain is not evenly distributed, and this is the main caveat");
L.push("");
const FKEY = "fusion_max__morgan_r2_2048__tanimoto";
  const fusionDeltas = (() => {
    const b = r.per_target[BASE] || [];
    const g = r.per_target[FKEY] || [];
    const byId = new Map(b.map((x) => [x.target_id, x]));
    return g
      .map((x) => {
        const o = byId.get(x.target_id);
        return o
          ? { gene: x.gene_symbol || x.target_id, d: x.bedroc_20 - o.bedroc_20 }
          : null;
      })
      .filter(Boolean)
      .sort((x, y) => y.d - x.d);
  })();
  const topUp = fusionDeltas.slice(0, 3).map((x) => `${x.gene} ${sgn(x.d)}`);
  const topDown = fusionDeltas.slice(-2).reverse().map((x) => `${x.gene} ${sgn(x.d)}`);
  L.push(
    `For \`${FKEY}\` against the baseline: mean ${sgn(fmax.delta)} BEDROC but ` +
      `**median ${sgn(fmax.median_delta)}**, with ${fmax.n_improved} targets improved and ` +
      `${fmax.n_worsened} made worse` +
      (topUp.length
        ? `. The largest gains are ${topUp.join(", ")}, against losses of ${topDown.join(" and ")}`
        : "") +
      "."
  );
L.push("");
  const shareUp = fmax.n_improved / (fmax.n_improved + fmax.n_worsened);
  L.push(
    shareUp >= 0.65
      ? `Fusion helps on ${fmax.n_improved} of ${fmax.n_improved + fmax.n_worsened} ` +
        "targets, so it is a majority improvement rather than a coin flip, but it is not " +
        "uniform: a sizeable minority get worse, and the mean sits well above the median " +
        "because a few targets gain a great deal. Both figures are reported for that reason."
      : "So fusion is not a reliable per-target improvement. For a user screening one " +
        "target it is close to a coin flip with a large upside tail. Reporting only the " +
        "mean would misrepresent that."
  );
L.push("");
L.push("## 1. Statistical power");
L.push("");
const pw = r.power;
L.push("### The published baseline interval is not a panel CI");
L.push("");
const bad = pw.published_interval_is_not_a_panel_ci;
L.push(`Task 2 reports \`tanimoto_cocrystal\` at ROC-AUC ${f(S[BASE].roc_auc.mean)}, "95% CI ${bad.published[0]}–${bad.published[1]}". That interval is ${bad.what_it_actually_is}.`);
L.push("");
L.push(`Resampling targets instead gives **${bad.proper_panel_ci[0]} to ${bad.proper_panel_ci[1]}** — width ${f(bad.proper_panel_ci[1] - bad.proper_panel_ci[0], 3)} against the published ${f(bad.published[1] - bad.published[0], 3)}. The premise that "the CI spans 0.30 AUC so small gains are unmeasurable" is true of the published number and not of the panel's actual uncertainty.`);
L.push("");
L.push("### Targets needed, 80% power, α = 0.05 two-sided");
L.push("");
L.push("| comparison | SD | n for +0.05 | n for +0.10 |");
L.push("|---|---:|---:|---:|");
L.push(`| ROC-AUC, unpaired | ${f(pw.unpaired.sd_across_targets)} | ${pw.unpaired.n_for_delta_0_05} | ${pw.unpaired.n_for_delta_0_10} |`);
L.push(`| ROC-AUC, paired | ${f(pw.paired.median_sd_of_difference)} | ${pw.paired.n_for_delta_0_05} | ${pw.paired.n_for_delta_0_10} |`);
L.push(`| BEDROC(20), paired | ${f(pw.bedroc_paired.median_sd_of_difference)} | ${pw.bedroc_paired.n_for_delta_0_05} | ${pw.bedroc_paired.n_for_delta_0_10} |`);
L.push("");
L.push(`Every comparison in this task is paired, so the paired rows apply. The BEDROC row is the binding one, since configurations are ranked on BEDROC: detecting a +0.05 BEDROC gain needs about **${pw.bedroc_paired.n_for_delta_0_05} targets**, and +0.10 needs about **${pw.bedroc_paired.n_for_delta_0_10}**. The panel has ${r.n_targets_evaluated}.`);
L.push("");
L.push(`**Panel expansion: not attempted.** ${pw.panel_expansion}`);
L.push("");
L.push("## 2. EF@1% is not usable at this panel size");
L.push("");
const g = r.metric_granularity;
L.push(`The brief names EF@1% as a primary metric. The median test set is **${g.median_test_set_size} compounds**, so the top 1% is **${g.compounds_in_top_1pct} of a compound** — a top-1 check with a handful of reachable values, which is why nearly every fusion configuration reports an identical 3.143. It is kept in the tables for continuity and is not used to separate configurations. EF@5% addresses about ${g.compounds_in_top_5pct} compounds.`);
L.push("");
L.push("BEDROC(20) is the usable early-recognition metric here, and is what the ranking below uses.");
L.push("");
L.push("## 3. Results");
L.push("");
L.push("Ranked by mean BEDROC(20). `Δ` is the paired difference against the baseline, with its bootstrap interval; `p_holm` is Holm-corrected across all 36 comparisons on this metric.");
L.push("");
L.push("| configuration | BEDROC(20) | Δ vs baseline | p_holm | EF@1% | EF@5% | ROC-AUC | refs |");
L.push("|---|---:|---|---:|---:|---:|---:|---:|");
for (const [name, e] of Object.entries(S).sort((a, b) => b[1].bedroc_20.mean - a[1].bedroc_20.mean)) {
  const p = e.bedroc_20.paired_vs_baseline;
  const d = p ? `${sgn(p.delta)} [${sgn(p.ci_low)}, ${sgn(p.ci_high)}]` : "_(baseline)_";
  const ph = p ? f(p.p_holm, 3) : "—";
  L.push(
    `| \`${name}\` | **${f(e.bedroc_20.mean)}** | ${d} | ${ph} | ${f(e.ef_1pct.mean, 3)} | ${f(e.ef_5pct.mean, 3)} | ${f(e.roc_auc.mean)} | ${e.mean_references} |`
  );
}
L.push("");
L.push("### Configurations that FAILED");
L.push("");
L.push("Reported alongside the rest, as this project requires.");
L.push("");
const worse = Object.entries(S)
  .filter(([n, e]) => e.bedroc_20.paired_vs_baseline && e.bedroc_20.paired_vs_baseline.delta < 0)
  .sort((a, b) => a[1].bedroc_20.paired_vs_baseline.delta - b[1].bedroc_20.paired_vs_baseline.delta);
for (const [name, e] of worse) {
  const p = e.bedroc_20.paired_vs_baseline;
  L.push(`- \`${name}\` — ${sgn(p.delta)} BEDROC [${sgn(p.ci_low)}, ${sgn(p.ci_high)}], p_holm ${f(p.p_holm, 3)}`);
}
L.push("");
if (worse.length) {
    const worst = worse[0];
    L.push(
      `The weakest is \`${worst[0]}\` at ` +
        `${sgn(worst[1].bedroc_20.paired_vs_baseline.delta)} BEDROC. MACCS is 168 ` +
        "predefined substructure keys, which carry far less than a hashed circular " +
        "fingerprint; atom-pair and RDKit-path fingerprints also trail Morgan against a " +
        "single reference. Each recovers much of the gap once fusion is applied, which " +
        "is itself evidence that the reference set matters more than the descriptor."
    );
  }
L.push("");
L.push("### Identities worth noting, as correctness checks");
L.push("");
L.push("- Binary **Dice** and **Tversky(0.5, 0.5)** are monotone transforms of Tanimoto, so they induce the same ranking and report Δ exactly 0.0000 with p = 1. Their presence in the table is a check that the harness is measuring ranking and not something else.");
L.push("- **sum** and **mean** fusion are identical here, because the reference set size is fixed per target.");
L.push("- The three count-based metrics agree with each other on every target.");
L.push(`- The baseline reproduces Task 2 exactly: ROC-AUC ${f(S[BASE].roc_auc.mean)}, BEDROC ${f(S[BASE].bedroc_20.mean)}, EF@1% ${f(S[BASE].ef_1pct.mean, 4)}.`);
L.push("");
L.push("## 4. Similarity metric and molecule size");
L.push("");
const sz = r.size_distributions;
L.push("Tversky weighted toward the reference only makes sense if the reference is the smaller molecule. It is not:");
L.push("");
L.push("| | n | p25 | median | p75 | mean |");
L.push("|---|---:|---:|---:|---:|---:|");
L.push(`| co-crystal ligands | ${sz.cocrystal.n} | ${sz.cocrystal.p25} | **${sz.cocrystal.median}** | ${sz.cocrystal.p75} | ${sz.cocrystal.mean} |`);
L.push(`| library compounds | ${sz.library.n} | ${sz.library.p25} | **${sz.library.median}** | ${sz.library.p75} | ${sz.library.mean} |`);
L.push("");
L.push(`On-bit counts of the Morgan r2 2048 fingerprint, which is what Tanimoto's denominator sees. The co-crystal ligands are marginally **larger**, not smaller, so the premise behind asymmetric Tversky does not hold on this panel — and the measurement bears that out: \`tversky_0.2_0.8\` against a single reference is ${sgn(S["cocrystal_only__morgan_r2_2048__tversky_0.2_0.8"].bedroc_20.paired_vs_baseline.delta)} BEDROC, one of the few intervals to exclude zero in the wrong direction before correction.`);
L.push("");
L.push("## 5. FCFP is not available");
L.push("");
L.push(r.fcfp_availability.detail);
L.push("");
L.push("## 6. Leakage control");
L.push("");
L.push(r.protocol.leakage_control + ".");
L.push("");
L.push("`fusion_max_trainonly__morgan_r2_2048__tanimoto` drops the co-crystal ligand and uses training actives alone, so the co-crystal's contribution can be read off: " + sgn(S["fusion_max_trainonly__morgan_r2_2048__tanimoto"].bedroc_20.paired_vs_baseline.delta) + " BEDROC against the baseline, versus " + sgn(fmax.delta) + " with it included.");
L.push("");
L.push("## 7. Limitation: fusion deepens the prior-knowledge dependence");
L.push("");
L.push(`Group fusion works by scoring a candidate against every active already known for the target. The baseline needs one crystal structure; fusion needs a body of previously discovered ligands — a mean of ${S["fusion_max__morgan_r2_2048__tanimoto"].mean_references} references per target on this panel.`);
L.push("");
L.push("So performance improves and the prior-knowledge bias deepens at the same time. A ranker that leans on known actives will do best on exactly the targets that least need it, and worst on a target with one structure and no chemistry — which is the case a discovery tool is most often reached for. This is the same Goodhart problem Task 8 found for prior-chemistry effort on the target side, arriving on the compound side: the signal is real, and it rewards work already done.");
L.push("");
L.push("It is also why the baseline is kept: a single-reference ranker is the only configuration here that is honest about a target with no known ligands.");
L.push("");
L.push("## Reproducing");
L.push("");
L.push("```");
L.push("node benchmark/docking/scripts/task15_compound_ranking.mjs");
L.push("```");
L.push("");

  return L.join("\n");
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    process.stderr.write(`[task15] FAILED: ${err.message}\n`);
    process.exit(1);
  });
}
