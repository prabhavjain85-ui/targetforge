#!/usr/bin/env node
/**
 * Task 19 - does the shipped ranker work on the library it actually screens?
 *
 * THE GAP THIS CLOSES
 *
 * Every figure behind the shipped ranker was measured on ChEMBL compounds:
 * ChEMBL actives against property-matched decoys (Task 16) or against ChEMBL
 * weak binders (Task 18). The library screen runs against ~9,400 clinical and
 * investigational drugs, a different chemical population, and nothing measured
 * so far says how a model with ~834 fitted weights behaves there. That was
 * recorded as the largest untested assumption in the shipped ranker; this
 * measures it.
 *
 * THE DESIGN
 *
 * For each target, every compound present in the clinical library is removed
 * from the model's training data, and the model is refitted. The whole library
 * is then ranked. Positives are the library compounds ChEMBL records as potent
 * (pChEMBL >= 6) against that target; everything else is a negative.
 *
 * Refitting is the point. The shipped models train on the 40 most potent known
 * actives, and clinical drugs are often among them, so scoring the library with
 * the shipped weights would be scoring compounds the model was fitted on. Only
 * 139 positives across 53 targets survive as untrained under the shipped
 * weights; refitting makes every clinical positive held out.
 *
 * WHAT THE NEGATIVES ARE, HONESTLY
 *
 * Library compounds with no recorded potent activity against the target. Some
 * will never have been tested against it, so a few are false negatives. That is
 * inherent to a virtual screen and is exactly the situation a user is in, but it
 * means absolute figures here are a floor rather than a point estimate.
 *
 * EF@1% is finally meaningful: 1% of 9,409 compounds is 94, against 0.68 on the
 * benchmark panels where the metric had to be discarded.
 */

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { murckoScaffoldSmiles } from "../../../server/evolution/evolutionMurcko.js";
import { evaluateRankerMetrics } from "../../../server/benchmark/metrics.js";
import {
  BINARY_FINGERPRINTS,
  binaryFingerprint,
  tanimotoBinary,
} from "../../../server/benchmark/compoundFingerprints.js";
import {
  logisticFit,
  logisticScore,
  chooseLambdaByScaffoldCv,
  setBits,
  rankAverage,
} from "../../../server/benchmark/compoundModels.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");
const ROOT = path.resolve(__dirname, "../../..");

const LIBRARY = path.join(ROOT, "server", "data", "clinicalLibrary.json");
const MANIFEST = path.join(DOCKING_DIR, "manifests", "enrichment_expanded_targets.json");
const ACTIVES_POOL = path.join(DOCKING_DIR, "data", "chembl_15_targets_actives_pool.json");
const WEAK_POOL = path.join(DOCKING_DIR, "data", "chembl_60_targets_weak_binder_pool.json");
/**
 * The whole batch: actives and negatives for every reference-pack target that
 * has both, keyed by gene symbol. The 60-target manifest pools above are kept
 * as a fallback so this still runs before those fetches exist.
 */
const PACK_ACTIVES = path.join(DOCKING_DIR, "data", "pack_actives_extended.json.gz");
const PACK_WEAK = path.join(DOCKING_DIR, "data", "pack_weak_binders.json.gz");
const REF_PACK = path.join(ROOT, "server", "data", "reference-ligands.json.gz");
/**
 * The COMPLETE set of library compounds ChEMBL records as potent per target.
 *
 * The extended pool caps at the 160 most potent ligands, and EVERY screened
 * target is capped - the median has 2,628 recorded actives, the worst 22,422.
 * Taking positives from that cap left roughly 2,400 recorded actives per target
 * in the NEGATIVE set, penalising any ranker that correctly surfaced them.
 */
const LIBRARY_ACTIVES = path.join(DOCKING_DIR, "data", "library_actives_complete.json.gz");
/**
 * Library compounds MEASURED AND FOUND INACTIVE against each target.
 *
 * The main evaluation's negatives are "no recorded potent activity", which
 * includes compounds nobody tested. These were put in front of the target and
 * did not bind, so scoring against them answers the question a user actually
 * has. Expect lower numbers: it is a harder test, not a kinder one.
 */
const LIBRARY_INACTIVES = path.join(DOCKING_DIR, "data", "library_inactives_measured.json.gz");
const OUT_JSON = path.join(DOCKING_DIR, "results", "task19_clinical_library_screen.json");
const OUT_MD = path.join(DOCKING_DIR, "TASK19_CLINICAL_LIBRARY.md");

const FP = { ...BINARY_FINGERPRINTS.morgan_r2_2048, key: "morgan_r2_2048" };
const N_BITS = 2048;
const MIN_LIBRARY_POSITIVES = 5;
const MIN_TRAIN_ACTIVES = 8;
const MIN_TRAIN_NEGATIVES = 15;
const N_BOOT = 20000;
const SEED = 42;

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};
function sd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((p, c) => p + (c - m) ** 2, 0) / (xs.length - 1));
}

function mulberry32(a) {
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function panelCi(values, seed = SEED) {
  const rnd = mulberry32(seed);
  const means = [];
  for (let b = 0; b < N_BOOT; b += 1) {
    let s = 0;
    for (let i = 0; i < values.length; i += 1) s += values[Math.floor(rnd() * values.length)];
    means.push(s / values.length);
  }
  means.sort((a, b) => a - b);
  return [
    Number(means[Math.floor(0.025 * N_BOOT)].toFixed(4)),
    Number(means[Math.floor(0.975 * N_BOOT)].toFixed(4)),
  ];
}

function pairedCi(diffs, seed = SEED) {
  const rnd = mulberry32(seed);
  const means = [];
  for (let b = 0; b < N_BOOT; b += 1) {
    let s = 0;
    for (let i = 0; i < diffs.length; i += 1) s += diffs[Math.floor(rnd() * diffs.length)];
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

function fuseMax(fp, refFps) {
  if (!fp) return 0;
  let best = 0;
  for (const r of refFps) {
    const v = tanimotoBinary(r, fp);
    if (v !== null && v > best) best = v;
  }
  return best;
}

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load.");

  const libRaw = JSON.parse(fs.readFileSync(LIBRARY, "utf8"));
  const library = (Array.isArray(libRaw) ? libRaw : Object.values(libRaw).find((v) => Array.isArray(v)))
    .filter((r) => r && r.smiles);
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const activesPool = JSON.parse(fs.readFileSync(ACTIVES_POOL, "utf8"));
  const weakPool = JSON.parse(fs.readFileSync(WEAK_POOL, "utf8")).pool || {};

  // Prefer the whole-batch pools keyed by gene symbol; fall back to the
  // 60-target manifest when they are not present.
  const readGz = (p) =>
    JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString("utf8"));
  const packActives = fs.existsSync(PACK_ACTIVES) ? readGz(PACK_ACTIVES).pool || {} : {};
  const completeActives = fs.existsSync(LIBRARY_ACTIVES)
    ? readGz(LIBRARY_ACTIVES).pool || {}
    : {};
  const haveComplete = Object.keys(completeActives).length > 0;
  const measuredInactives = fs.existsSync(LIBRARY_INACTIVES)
    ? readGz(LIBRARY_INACTIVES).pool || {}
    : {};
  const haveInactives = Object.keys(measuredInactives).length > 0;
  const packWeak = fs.existsSync(PACK_WEAK) ? readGz(PACK_WEAK).pool || {} : {};
  const wholeBatch = Object.keys(packActives).length > 0;

  // Each entry is { key, gene_symbol, reference_smiles, actives, weak }, with
  // compounds normalised to { molecule_chembl_id, smiles, pchembl }.
  const norm = (rows) =>
    rows.map((r) =>
      Array.isArray(r)
        ? { molecule_chembl_id: r[0], smiles: r[1], pchembl: r[2] }
        : { molecule_chembl_id: r.molecule_chembl_id, smiles: r.smiles, pchembl: r.pchembl }
    );

  const bySymbolRef = new Map();
  for (const t of manifest.targets) {
    const sym = String(t.gene_symbol || "").toUpperCase();
    if (sym && t.reference_smiles) bySymbolRef.set(sym, t.reference_smiles);
  }

  const targetsToScreen = [];
  if (wholeBatch) {
    const refPack = fs.existsSync(REF_PACK) ? readGz(REF_PACK) : { bySymbol: {} };
    for (const sym of Object.keys(packActives)) {
      const weak = packWeak[sym] || [];
      if (!weak.length) continue;
      targetsToScreen.push({
        key: sym,
        gene_symbol: sym,
        // A co-crystal reference exists only for manifest targets. Elsewhere the
        // single-reference ranker has nothing to rank by, which is reported
        // rather than substituted with a stand-in ligand.
        reference_smiles: bySymbolRef.get(sym) || null,
        actives: norm(packActives[sym]),
        weak: norm(weak),
        pack_actives: (refPack.bySymbol?.[sym] || []).length,
      });
    }
  } else {
    for (const t of manifest.targets) {
      targetsToScreen.push({
        key: t.target_id,
        gene_symbol: String(t.gene_symbol || "").toUpperCase(),
        reference_smiles: t.reference_smiles || null,
        actives: norm(activesPool[t.target_id] || []),
        weak: norm(weakPool[t.target_id] || []),
        pack_actives: null,
      });
    }
  }
  process.stderr.write(
    `[task19] ${wholeBatch ? "whole batch" : "manifest"}: ${targetsToScreen.length} candidate targets\n`
  );

  process.stderr.write(`[task19] library: ${library.length} compounds\n`);

  // Fingerprint the library once; every target reuses it.
  const libFps = library.map((r) => binaryFingerprint(RDKit, r.smiles, FP));
  const libBits = libFps.map((fp) => (fp ? setBits(fp).filter((b) => b < N_BITS) : null));
  const libIds = library.map((r) => String(r.chemblId || r.id || "").toUpperCase());
  const libIdSet = new Set(libIds.filter(Boolean));
  process.stderr.write(`[task19] fingerprinted ${libFps.filter(Boolean).length}\n`);

  const perTarget = [];
  const skipped = {};

  for (const t of targetsToScreen) {
    const sym = t.gene_symbol;
    const poolActives = t.actives;
    const weak = t.weak;
    if (!poolActives.length || !weak.length) {
      skipped[sym] = "no actives or no measured weak binders";
      continue;
    }

    // Positives come from the complete scan where it exists, falling back to the
    // capped pool so this still runs before that fetch. Everything the complete
    // scan adds was previously scored as a negative.
    const cappedIds = new Set(
      poolActives.map((c) => String(c.molecule_chembl_id).toUpperCase())
    );
    const completeIds = new Set(
      (completeActives[sym] || []).map((x) => String(x).toUpperCase())
    );
    const activeIds = completeIds.size ? new Set([...cappedIds, ...completeIds]) : cappedIds;
    const labels = libIds.map((id) => (id && activeIds.has(id) ? 1 : 0));
    const nFromCap = libIds.filter((id) => id && cappedIds.has(id)).length;
    const nPos = labels.filter((x) => x === 1).length;
    if (nPos < MIN_LIBRARY_POSITIVES) {
      skipped[sym] = `${nPos} library positives, need ${MIN_LIBRARY_POSITIVES}`;
      continue;
    }

    // Everything the library contains is removed from training, so every
    // positive scored below is genuinely held out.
    const trainActives = poolActives.filter(
      (c) => !libIdSet.has(String(c.molecule_chembl_id).toUpperCase())
    );
    const trainNegatives = weak.filter(
      (c) => !libIdSet.has(String(c.molecule_chembl_id).toUpperCase())
    );
    if (trainActives.length < MIN_TRAIN_ACTIVES || trainNegatives.length < MIN_TRAIN_NEGATIVES) {
      skipped[sym] =
        `after removing library compounds: ${trainActives.length} actives, ` +
        `${trainNegatives.length} weak binders`;
      continue;
    }

    const actFps = trainActives.map((c) => binaryFingerprint(RDKit, c.smiles, FP)).filter(Boolean);
    const negFps = trainNegatives.map((c) => binaryFingerprint(RDKit, c.smiles, FP)).filter(Boolean);
    const fitFps = [...actFps, ...negFps];
    const fitLabels = [...actFps.map(() => 1), ...negFps.map(() => 0)];
    const fitScaf = [...trainActives, ...trainNegatives].slice(0, fitFps.length).map((c) => {
      try {
        const m = murckoScaffoldSmiles(RDKit, c.smiles);
        return m && m.ok && m.smiles ? m.smiles : c.smiles;
      } catch {
        return c.smiles;
      }
    });
    const pick = chooseLambdaByScaffoldCv(fitFps, fitLabels, fitScaf, N_BITS);
    const model = logisticFit(fitFps, fitLabels, N_BITS, pick.lambda);
    if (!model) {
      skipped[sym] = "fit failed";
      continue;
    }

    const cocrystal = t.reference_smiles ? binaryFingerprint(RDKit, t.reference_smiles, FP) : null;
    const refFps = [cocrystal, ...actFps].filter(Boolean);

    // Most reference-pack targets have no staged structure, so there is no
    // co-crystal ligand to rank by. Scoring every compound zero would report a
    // ROC-AUC of 0.5 for a ranker that did not run, which would drag its mean
    // toward chance and read as a measurement. Recorded as absent instead.
    const singleScores = cocrystal
      ? libFps.map((fp) => (fp ? tanimotoBinary(cocrystal, fp) ?? 0 : 0))
      : null;
    const fusionScores = libFps.map((fp) => fuseMax(fp, refFps));
    const modelScores = libBits.map((bits) => (bits ? logisticScore(model, bitsToFp(bits)) : null));
    const hybridScores = rankAverage([modelScores.map((v) => (v === null ? -1e9 : v)), fusionScores]);

    const metricsFor = (scores) => evaluateRankerMetrics(labels, scores, { nBoot: 200, seed: SEED });

    // Measured-negative evaluation: keep only compounds with a definite call in
    // either direction, so every untested compound drops out instead of being
    // scored as a negative the ranker is penalised for surfacing.
    const inactiveIds = new Set(
      (measuredInactives[sym] || []).map((x) => String(x).toUpperCase())
    );
    const definiteIdx = [];
    for (let i = 0; i < libIds.length; i += 1) {
      const id = libIds[i];
      if (!id) continue;
      if (activeIds.has(id) || inactiveIds.has(id)) definiteIdx.push(i);
    }
    const definiteLabels = definiteIdx.map((i) => labels[i]);
    const nMeasuredNeg = definiteLabels.filter((x) => x === 0).length;
    const nMeasuredPos = definiteLabels.length - nMeasuredNeg;
    const metricsMeasured = (scores) => {
      if (nMeasuredPos < 3 || nMeasuredNeg < 5) return null;
      return evaluateRankerMetrics(definiteLabels, definiteIdx.map((i) => scores[i]), {
        nBoot: 200,
        seed: SEED,
      });
    };
    perTarget.push({
      target_id: t.key,
      gene_symbol: sym,
      n_library_positives: nPos,
      n_positives_from_capped_pool: nFromCap,
      n_positives_added_by_complete_scan: nPos - nFromCap,
      n_train_actives: actFps.length,
      n_train_negatives: negFps.length,
      lambda: pick.lambda,
      has_cocrystal: Boolean(cocrystal),
      single_reference: singleScores ? metricsFor(singleScores) : null,
      group_fusion: metricsFor(fusionScores),
      supervised_model: metricsFor(modelScores.map((v) => (v === null ? -1e9 : v))),
      hybrid: metricsFor(hybridScores),
      measured_negatives: {
        n_compounds: definiteIdx.length,
        n_positives: nMeasuredPos,
        n_negatives: nMeasuredNeg,
        single_reference: singleScores ? metricsMeasured(singleScores) : null,
        group_fusion: metricsMeasured(fusionScores),
        supervised_model: metricsMeasured(
          modelScores.map((v) => (v === null ? -1e9 : v))
        ),
        hybrid: metricsMeasured(hybridScores),
      },
    });
    const last = perTarget.at(-1);
    const show = (block) =>
      block && Number.isFinite(block.roc_auc) ? block.roc_auc.toFixed(3) : "  -  ";
    process.stderr.write(
      `[task19] ${sym.padEnd(10)} ${String(nPos).padStart(3)} positives  ` +
        `single ${show(last.single_reference)}  ` +
        `fusion ${show(last.group_fusion)}  ` +
        `model ${show(last.supervised_model)}  ` +
        `hybrid ${show(last.hybrid)}\n`
    );
  }

  if (perTarget.length < 3) {
    throw new Error(
      `only ${perTarget.length} targets have enough held-out clinical positives to screen; ` +
        "refusing to report a panel this small as a result."
    );
  }

  const RANKERS = ["single_reference", "group_fusion", "supervised_model", "hybrid"];
  const summary = {};
  for (const r of RANKERS) {
    const e = {};
    for (const metric of ["roc_auc", "bedroc_20", "ef_1pct", "ef_5pct"]) {
      const v = perTarget
        .map((t) => (t[r] ? t[r][metric] : null))
        .filter((x) => Number.isFinite(x));
      if (!v.length) {
        e[metric] = { mean: null, median: null, ci_low: null, ci_high: null, n: 0 };
        continue;
      }
      const ci = panelCi(v);
      e[metric] = {
        mean: Number(mean(v).toFixed(4)),
        median: Number(median(v).toFixed(4)),
        ci_low: ci[0],
        ci_high: ci[1],
        n: v.length,
      };
    }
    summary[r] = e;
  }

  const measuredSummary = (() => {
    const out = { available: haveInactives };
    if (!haveInactives) return out;
    const usable = perTarget.filter((t) => t.measured_negatives?.group_fusion);
    out.n_targets = usable.length;
    out.median_negatives = usable.length
      ? median(usable.map((t) => t.measured_negatives.n_negatives))
      : null;
    for (const r of RANKERS) {
      const v = usable
        .map((t) => t.measured_negatives[r]?.roc_auc)
        .filter(Number.isFinite);
      out[r] = v.length
        ? { n: v.length, roc_auc_mean: Number(mean(v).toFixed(4)) }
        : { n: 0, roc_auc_mean: null };
    }
    const diffs = usable
      .map((t) =>
        Number.isFinite(t.measured_negatives.group_fusion?.roc_auc) &&
        Number.isFinite(t.measured_negatives.single_reference?.roc_auc)
          ? t.measured_negatives.group_fusion.roc_auc -
            t.measured_negatives.single_reference.roc_auc
          : null
      )
      .filter((x) => x !== null);
    out.fusion_vs_single =
      diffs.length >= 3 ? { n_targets: diffs.length, ...pairedCi(diffs) } : null;
    return out;
  })();

  const comparisons = {};
  for (const [label, base, other] of [
    ["hybrid_vs_fusion", "group_fusion", "hybrid"],
    ["hybrid_vs_single", "single_reference", "hybrid"],
    ["fusion_vs_single", "single_reference", "group_fusion"],
    ["model_vs_fusion", "group_fusion", "supervised_model"],
  ]) {
    // A comparison against the single-reference ranker only uses targets where
    // that ranker could run at all.
    const diffs = perTarget
      .map((t) => (t[other] && t[base] ? t[other].roc_auc - t[base].roc_auc : null))
      .filter((x) => x !== null && Number.isFinite(x));
    if (diffs.length < 3) {
      comparisons[label] = { n_targets: diffs.length, skipped: "fewer than 3 paired targets" };
      continue;
    }
    comparisons[label] = { n_targets: diffs.length, ...pairedCi(diffs) };
  }
  // Four comparisons, so Holm over four.
  const ordered = Object.entries(comparisons)
    .filter(([, v]) => Number.isFinite(v.p_value))
    .sort((a, b) => a[1].p_value - b[1].p_value);
  let worst = 0;
  ordered.forEach(([k, v], i) => {
    const adj = Math.min(1, v.p_value * (ordered.length - i));
    worst = Math.max(worst, adj);
    comparisons[k].p_holm = Number(worst.toFixed(5));
    comparisons[k].survives_holm_05 = worst < 0.05;
  });

  const report = {
    benchmark_id: "task19_clinical_library_screen",
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/task19_clinical_library_screen.mjs",
    library: {
      path: "server/data/clinicalLibrary.json",
      n_compounds: library.length,
      n_fingerprinted: libFps.filter(Boolean).length,
    },
    design: {
      positives:
        "library compounds ChEMBL records at pChEMBL >= 6 against the target, from " +
        (haveComplete
          ? "a COMPLETE paginated scan of that target's activities"
          : "the 160-deep extended pool; the complete scan is absent from this build"),
      positives_fix: haveComplete
        ? "Earlier runs took positives from the 160-deep pool while every target has " +
          "far more recorded actives, so thousands of known actives per target were " +
          "scored as negatives. They are now positives."
        : "Not applied: run fetch_library_actives.mjs.",
      negatives:
        "every library compound with no recorded potent activity against the target. " +
        "Known actives are no longer among them. They are still not MEASURED " +
        "inactives: a compound with no record may never have been tested against this " +
        "target, so absolute figures remain a floor.",
      negatives_limit:
        "Restricting negatives to library compounds measured and found weak was tried " +
        "and is not viable: the clinical library holds a mean of 3.6 such compounds " +
        "per target and several have none, so a per-target AUC over roughly 8 " +
        "positives and 3 negatives would be noise. Reported rather than worked around.",
      holdout:
        "every compound present in the library is removed from the model's training data " +
        "and the model refitted, so no positive was trained on. Reference ligands for " +
        "fusion are likewise the training actives only.",
      ef_note:
        "EF@1% is meaningful here: 1% of " + library.length + " compounds is " +
        Math.round(library.length * 0.01) + ", against 0.68 on the benchmark panels where " +
        "the metric had to be discarded.",
    },
    n_targets: perTarget.length,
    n_skipped: Object.keys(skipped).length,
    skipped,
    summary,
    measured_negative_evaluation: measuredSummary,
    comparisons,
    per_target: perTarget,
  };

  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(`[task19] wrote ${path.relative(ROOT, OUT_JSON)}\n`);
  fs.writeFileSync(OUT_MD, renderMd(report));
  process.stderr.write(`[task19] wrote ${path.relative(ROOT, OUT_MD)}\n`);
}

function bitsToFp(bits) {
  const fp = new Uint8Array(N_BITS / 8);
  for (const b of bits) fp[b >> 3] |= 1 << (b & 7);
  return fp;
}

function renderMd(r) {
  const f = (v, d = 4) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
  const sgn = (v, d = 4) => (v === null ? "—" : (v >= 0 ? "+" : "") + Number(v).toFixed(d));
  const L = [];
  const NAMES = {
    single_reference: "single reference",
    group_fusion: "group fusion",
    supervised_model: "supervised model",
    hybrid: "hybrid (shipped)",
  };
  L.push("# Task 19 — The Shipped Ranker on the Library It Actually Screens");
  L.push("");
  L.push(`Generated ${r.generated_at} by \`${r.generator}\`.`);
  L.push("");
  L.push("## Why");
  L.push("");
  L.push(
    "Every figure behind the shipped ranker was measured on ChEMBL compounds. The library " +
      `screen runs against ${r.library.n_compounds} clinical and investigational drugs, a ` +
      "different chemical population, and nothing measured so far said how a fitted model " +
      "behaves there. That was the largest untested assumption in what shipped."
  );
  L.push("");
  L.push("## Result");
  L.push("");
  L.push(`${r.n_targets} targets with at least 5 held-out clinical positives.`);
  L.push("");
  L.push("| ranker | ROC-AUC | 95% CI | BEDROC(20) | EF@1% | EF@5% |");
  L.push("|---|---:|---|---:|---:|---:|");
  for (const k of ["single_reference", "group_fusion", "supervised_model", "hybrid"]) {
    const e = r.summary[k];
    const n = e.roc_auc.n;
    L.push(
      `| ${NAMES[k]}${n && n !== r.n_targets ? ` (${n} targets)` : ""} | ` +
        `**${f(e.roc_auc.mean)}** | ` +
        `${e.roc_auc.ci_low === null ? "—" : `[${f(e.roc_auc.ci_low, 3)}, ${f(e.roc_auc.ci_high, 3)}]`} | ` +
        `${f(e.bedroc_20.mean)} | ${f(e.ef_1pct.mean, 2)} | ${f(e.ef_5pct.mean, 2)} |`
    );
  }
  L.push("");
  L.push("| comparison | Δ ROC-AUC | 95% CI | p_holm | |");
  L.push("|---|---:|---|---:|---|");
  for (const [k, v] of Object.entries(r.comparisons)) {
    if (v.skipped) {
      L.push(`| ${k.replace(/_/g, " ")} | — | — | — | ${v.skipped} |`);
      continue;
    }
    L.push(
      `| ${k.replace(/_/g, " ")}${v.n_targets ? ` (${v.n_targets})` : ""} | ${sgn(v.delta)} | ` +
        `[${sgn(v.ci_low)}, ${sgn(v.ci_high)}] | ${f(v.p_holm, 4)} | ` +
        `${v.survives_holm_05 ? (v.delta > 0 ? "demonstrated" : "the reverse is demonstrated") : "not demonstrated"} |`
    );
  }
  L.push("");
  L.push("## How positives and negatives were defined");
  L.push("");
  L.push(`**Positives:** ${r.design.positives}`);
  L.push("");
  L.push(`**Negatives:** ${r.design.negatives}`);
  L.push("");
  L.push(`**Hold-out:** ${r.design.holdout}`);
  L.push("");
  L.push(r.design.ef_note);
  L.push("");
  if (r.n_skipped) {
    L.push(`## ${r.n_skipped} targets skipped`);
    L.push("");
    const counts = {};
    for (const reason of Object.values(r.skipped)) {
      const k = String(reason).replace(/\d+/g, "N");
      counts[k] = (counts[k] || 0) + 1;
    }
    for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
      L.push(`- ${v} — ${k}`);
    }
    L.push("");
  }
  L.push("## Reproducing");
  L.push("");
  L.push("```");
  L.push("node benchmark/docking/scripts/task19_clinical_library_screen.mjs");
  L.push("```");
  L.push("");
  return L.join("\n");
}

main().catch((err) => {
  process.stderr.write(`[task19] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
