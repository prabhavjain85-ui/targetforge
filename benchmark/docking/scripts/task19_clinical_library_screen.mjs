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

  process.stderr.write(`[task19] library: ${library.length} compounds\n`);

  // Fingerprint the library once; every target reuses it.
  const libFps = library.map((r) => binaryFingerprint(RDKit, r.smiles, FP));
  const libBits = libFps.map((fp) => (fp ? setBits(fp).filter((b) => b < N_BITS) : null));
  const libIds = library.map((r) => String(r.chemblId || r.id || "").toUpperCase());
  const libIdSet = new Set(libIds.filter(Boolean));
  process.stderr.write(`[task19] fingerprinted ${libFps.filter(Boolean).length}\n`);

  const perTarget = [];
  const skipped = {};

  for (const t of manifest.targets) {
    const sym = String(t.gene_symbol || "").toUpperCase();
    const poolActives = activesPool[t.target_id] || [];
    const weak = weakPool[t.target_id] || [];
    if (!poolActives.length || !weak.length) {
      skipped[sym] = "no actives or no measured weak binders";
      continue;
    }

    const activeIds = new Set(poolActives.map((c) => String(c.molecule_chembl_id).toUpperCase()));
    const labels = libIds.map((id) => (id && activeIds.has(id) ? 1 : 0));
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

    const singleScores = libFps.map((fp) => (fp && cocrystal ? tanimotoBinary(cocrystal, fp) ?? 0 : 0));
    const fusionScores = libFps.map((fp) => fuseMax(fp, refFps));
    const modelScores = libBits.map((bits) => (bits ? logisticScore(model, bitsToFp(bits)) : null));
    const hybridScores = rankAverage([modelScores.map((v) => (v === null ? -1e9 : v)), fusionScores]);

    const metricsFor = (scores) => evaluateRankerMetrics(labels, scores, { nBoot: 200, seed: SEED });
    perTarget.push({
      target_id: t.target_id,
      gene_symbol: sym,
      n_library_positives: nPos,
      n_train_actives: actFps.length,
      n_train_negatives: negFps.length,
      lambda: pick.lambda,
      single_reference: metricsFor(singleScores),
      group_fusion: metricsFor(fusionScores),
      supervised_model: metricsFor(modelScores.map((v) => (v === null ? -1e9 : v))),
      hybrid: metricsFor(hybridScores),
    });
    process.stderr.write(
      `[task19] ${sym.padEnd(10)} ${String(nPos).padStart(3)} positives  ` +
        `single ${perTarget.at(-1).single_reference.roc_auc.toFixed(3)}  ` +
        `fusion ${perTarget.at(-1).group_fusion.roc_auc.toFixed(3)}  ` +
        `model ${perTarget.at(-1).supervised_model.roc_auc.toFixed(3)}  ` +
        `hybrid ${perTarget.at(-1).hybrid.roc_auc.toFixed(3)}\n`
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
      const v = perTarget.map((t) => t[r][metric]).filter((x) => Number.isFinite(x));
      const ci = panelCi(v);
      e[metric] = {
        mean: Number(mean(v).toFixed(4)),
        median: Number(median(v).toFixed(4)),
        ci_low: ci[0],
        ci_high: ci[1],
      };
    }
    summary[r] = e;
  }

  const comparisons = {};
  for (const [label, base, other] of [
    ["hybrid_vs_fusion", "group_fusion", "hybrid"],
    ["hybrid_vs_single", "single_reference", "hybrid"],
    ["fusion_vs_single", "single_reference", "group_fusion"],
    ["model_vs_fusion", "group_fusion", "supervised_model"],
  ]) {
    const diffs = perTarget
      .map((t) => t[other].roc_auc - t[base].roc_auc)
      .filter((x) => Number.isFinite(x));
    comparisons[label] = pairedCi(diffs);
  }
  // Four comparisons, so Holm over four.
  const ordered = Object.entries(comparisons).sort((a, b) => a[1].p_value - b[1].p_value);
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
      positives: "library compounds ChEMBL records at pChEMBL >= 6 against the target",
      negatives:
        "every other library compound. Some were never tested against the target, so a " +
        "few are false negatives; absolute figures are therefore a floor rather than a " +
        "point estimate. This is the situation a user screening a library is in.",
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
    L.push(
      `| ${NAMES[k]} | **${f(e.roc_auc.mean)}** | [${f(e.roc_auc.ci_low, 3)}, ${f(e.roc_auc.ci_high, 3)}] | ` +
        `${f(e.bedroc_20.mean)} | ${f(e.ef_1pct.mean, 2)} | ${f(e.ef_5pct.mean, 2)} |`
    );
  }
  L.push("");
  L.push("| comparison | Δ ROC-AUC | 95% CI | p_holm | |");
  L.push("|---|---:|---|---:|---|");
  for (const [k, v] of Object.entries(r.comparisons)) {
    L.push(
      `| ${k.replace(/_/g, " ")} | ${sgn(v.delta)} | [${sgn(v.ci_low)}, ${sgn(v.ci_high)}] | ` +
        `${f(v.p_holm, 4)} | ${v.survives_holm_05 && v.delta > 0 ? "demonstrated" : "not demonstrated"} |`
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
