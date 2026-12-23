#!/usr/bin/env node
/**
 * Task 20 - how badly does Morgan/Tanimoto similarity degrade on fragments?
 *
 * WHY THIS HAD TO BE MEASURED
 *
 * A fragment sets few bits in a 2048-bit radius-2 fingerprint. Tanimoto divides
 * the shared bits by the union, so when one molecule contributes 20 bits and the
 * reference contributes 60, the coefficient is bounded low whatever the chemistry
 * says. Similarity values compress toward zero and the ranking they induce gets
 * noisier. That is the textbook objection to similarity search on fragments, and
 * shipping a fragment library behind the existing similarity ranker without
 * checking it would be shipping an untested assumption.
 *
 * THE MEASUREMENT
 *
 * The Task 16 expanded panel, restricted to compounds of 300 Da or less - the
 * Rule-of-Three weight limit - so actives and decoys are both fragment-sized.
 * 19 of its 58 targets have at least 5 such actives and 10 such decoys. Each is
 * ranked twice: once on the full test set, once on the fragment-sized subset.
 * The difference is the degradation.
 *
 * Fingerprint sparsity is reported alongside, because it is the mechanism: if
 * fragments set a quarter of the bits that drug-sized molecules do, the
 * compression is not a surprise.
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
  popcount,
} from "../../../server/benchmark/compoundFingerprints.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");

const BENCHMARK = path.join(DOCKING_DIR, "data", "task16_expanded_benchmark.json");
const OUT_JSON = path.join(DOCKING_DIR, "results", "task20_fragment_similarity.json");
const OUT_MD = path.join(DOCKING_DIR, "TASK20_FRAGMENT_SIMILARITY.md");

/** The Rule-of-Three weight ceiling, so "fragment-sized" matches the library. */
const FRAGMENT_MW = 300;
const MIN_FRAG_ACTIVES = 5;
const MIN_FRAG_DECOYS = 10;
const N_BOOT = 20000;
const SEED = 42;

const FP = { ...BINARY_FINGERPRINTS.morgan_r2_2048, key: "morgan_r2_2048" };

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
    sd_of_difference: Number((sd(diffs) ?? 0).toFixed(4)),
    ci_low: Number(means[Math.floor(0.025 * B)].toFixed(4)),
    ci_high: Number(means[Math.floor(0.975 * B)].toFixed(4)),
    p_value: Number(p.toFixed(5)),
    n_improved: diffs.filter((d) => d > 0).length,
    n_worsened: diffs.filter((d) => d < 0).length,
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
  const bench = JSON.parse(fs.readFileSync(BENCHMARK, "utf8"));
  const targets = bench.targets.filter((t) => t.passes_sanity);

  const perTarget = [];
  const onBitsFrag = [];
  const onBitsDrug = [];
  const simFrag = [];
  const simDrug = [];
  const skipped = {};

  for (const t of targets) {
    const test = t.test_compounds || [];
    const train = (t.train_compounds || []).filter((c) => c.is_active);
    const cocrystal = t.reference_smiles
      ? binaryFingerprint(RDKit, t.reference_smiles, FP)
      : null;
    const refFps = [
      cocrystal,
      ...train.map((c) => binaryFingerprint(RDKit, c.smiles, FP)),
    ].filter(Boolean);
    if (!refFps.length || !test.length) {
      skipped[t.target_id] = "no references or no test compounds";
      continue;
    }

    const rows = test.map((c) => {
      const fp = binaryFingerprint(RDKit, c.smiles, FP);
      const bits = fp ? popcount(fp) : null;
      const sim = fp ? fuseMax(fp, refFps) : 0;
      const frag = Number(c.mw) <= FRAGMENT_MW;
      if (bits !== null) (frag ? onBitsFrag : onBitsDrug).push(bits);
      (frag ? simFrag : simDrug).push(sim);
      return { label: c.is_active ? 1 : 0, sim, frag };
    });

    const fragRows = rows.filter((r) => r.frag);
    const nFragAct = fragRows.filter((r) => r.label === 1).length;
    const nFragDec = fragRows.length - nFragAct;
    if (nFragAct < MIN_FRAG_ACTIVES || nFragDec < MIN_FRAG_DECOYS) {
      skipped[t.target_id] = `${nFragAct} fragment-sized actives, ${nFragDec} decoys`;
      continue;
    }

    const full = evaluateRankerMetrics(
      rows.map((r) => r.label),
      rows.map((r) => r.sim),
      { nBoot: 200, seed: SEED }
    );
    const frag = evaluateRankerMetrics(
      fragRows.map((r) => r.label),
      fragRows.map((r) => r.sim),
      { nBoot: 200, seed: SEED }
    );

    perTarget.push({
      target_id: t.target_id,
      gene_symbol: t.gene_symbol,
      n_test: rows.length,
      n_fragment_sized: fragRows.length,
      n_fragment_actives: nFragAct,
      n_fragment_decoys: nFragDec,
      full_roc_auc: full.roc_auc,
      fragment_roc_auc: frag.roc_auc,
      full_bedroc_20: full.bedroc_20,
      fragment_bedroc_20: frag.bedroc_20,
    });
  }

  if (perTarget.length < 3) {
    throw new Error(
      `only ${perTarget.length} targets have enough fragment-sized compounds; refusing to report`
    );
  }

  const diffs = perTarget.map((t) => t.fragment_roc_auc - t.full_roc_auc);
  const paired = pairedCi(diffs);
  const q = (xs, p) => {
    const v = [...xs].sort((a, b) => a - b);
    return v.length ? v[Math.floor(p * (v.length - 1))] : null;
  };

  const report = {
    benchmark_id: "task20_fragment_similarity_degradation",
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/task20_fragment_similarity.mjs",
    source_benchmark: "data/task16_expanded_benchmark.json",
    question:
      "Does Morgan radius-2 2048-bit Tanimoto rank fragment-sized compounds as well as " +
      "it ranks drug-sized ones? The fragment library ships behind this ranker, so the " +
      "answer determines whether the similarity signal is usable there.",
    design: {
      fragment_definition: `test compounds of ${FRAGMENT_MW} Da or less, matching the Rule-of-Three weight ceiling`,
      comparison:
        "each target ranked twice by the same group-fusion similarity: once over its " +
        "whole test set, once over the fragment-sized subset only. References are " +
        "unchanged between the two, so the difference is attributable to what is being " +
        "ranked rather than to what it is ranked against.",
      min_fragment_actives: MIN_FRAG_ACTIVES,
      min_fragment_decoys: MIN_FRAG_DECOYS,
      caveat:
        "Restricting to fragment-sized compounds also shrinks the test set, and a " +
        "smaller set gives a noisier per-target AUC. Some of the spread below is that " +
        "rather than fragment chemistry, which is why the paired difference and its " +
        "interval are reported rather than the two means alone.",
    },
    n_targets: perTarget.length,
    n_skipped: Object.keys(skipped).length,
    skipped,
    fingerprint_sparsity: {
      why:
        "The mechanism behind any degradation. Tanimoto divides shared bits by the " +
        "union, so a molecule that sets few bits is bounded low against a larger " +
        "reference however appropriate the chemistry.",
      fragment_on_bits: {
        n: onBitsFrag.length,
        p25: q(onBitsFrag, 0.25),
        median: median(onBitsFrag),
        p75: q(onBitsFrag, 0.75),
        mean: Number(mean(onBitsFrag).toFixed(1)),
      },
      drug_sized_on_bits: {
        n: onBitsDrug.length,
        p25: q(onBitsDrug, 0.25),
        median: median(onBitsDrug),
        p75: q(onBitsDrug, 0.75),
        mean: Number(mean(onBitsDrug).toFixed(1)),
      },
      similarity_values: {
        fragment_median: Number(median(simFrag).toFixed(4)),
        fragment_p75: Number(q(simFrag, 0.75).toFixed(4)),
        drug_sized_median: Number(median(simDrug).toFixed(4)),
        drug_sized_p75: Number(q(simDrug, 0.75).toFixed(4)),
      },
    },
    summary: {
      full_test_set_roc_auc: Number(mean(perTarget.map((t) => t.full_roc_auc)).toFixed(4)),
      fragment_subset_roc_auc: Number(
        mean(perTarget.map((t) => t.fragment_roc_auc)).toFixed(4)
      ),
      paired_difference: paired,
      degraded: paired.ci_high < 0,
      verdict:
        paired.ci_high < 0
          ? "Similarity ranks fragments measurably worse; the interval excludes zero."
          : paired.ci_low > 0
            ? "Similarity ranks fragments better, which was not the expected direction."
            : "No degradation demonstrated: the interval spans zero. The point estimate and the sparsity figures are still reported, and the panel is small.",
    },
    per_target: perTarget,
  };

  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(`[task20] wrote ${path.relative(process.cwd(), OUT_JSON)}\n`);

  const f = (v, d = 4) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
  const sgn = (v, d = 4) => (v === null ? "—" : (v >= 0 ? "+" : "") + Number(v).toFixed(d));
  const L = [];
  L.push("# Task 20 — Similarity Degradation on Fragments");
  L.push("");
  L.push(`Generated ${report.generated_at} by \`${report.generator}\`.`);
  L.push("");
  L.push("## Question");
  L.push("");
  L.push(report.question);
  L.push("");
  L.push("## Result");
  L.push("");
  L.push(
    `Across ${report.n_targets} targets with enough fragment-sized compounds: ` +
      `**${f(report.summary.full_test_set_roc_auc)}** ROC-AUC on the full test set against ` +
      `**${f(report.summary.fragment_subset_roc_auc)}** on the fragment-sized subset, a paired ` +
      `difference of **${sgn(paired.delta)}** [${sgn(paired.ci_low)}, ${sgn(paired.ci_high)}], ` +
      `worse on ${paired.n_worsened} of ${paired.n_worsened + paired.n_improved} targets.`
  );
  L.push("");
  L.push(`**${report.summary.verdict}**`);
  L.push("");
  L.push("## Why — fingerprint sparsity");
  L.push("");
  L.push(report.fingerprint_sparsity.why);
  L.push("");
  L.push("| | n | p25 | median | p75 | mean |");
  L.push("|---|---:|---:|---:|---:|---:|");
  const fb = report.fingerprint_sparsity.fragment_on_bits;
  const db = report.fingerprint_sparsity.drug_sized_on_bits;
  L.push(`| fragment-sized on-bits | ${fb.n} | ${fb.p25} | **${fb.median}** | ${fb.p75} | ${fb.mean} |`);
  L.push(`| drug-sized on-bits | ${db.n} | ${db.p25} | **${db.median}** | ${db.p75} | ${db.mean} |`);
  L.push("");
  const sv = report.fingerprint_sparsity.similarity_values;
  L.push(
    `Similarity values compress as expected: fragment-sized compounds have a median ` +
      `similarity of ${f(sv.fragment_median)} (p75 ${f(sv.fragment_p75)}) against ` +
      `${f(sv.drug_sized_median)} (p75 ${f(sv.drug_sized_p75)}) for drug-sized ones.`
  );
  L.push("");
  L.push("## Per target");
  L.push("");
  L.push("| target | fragment actives / decoys | full ROC-AUC | fragment ROC-AUC | Δ |");
  L.push("|---|---:|---:|---:|---:|");
  for (const t of [...perTarget].sort(
    (a, b) => a.fragment_roc_auc - a.full_roc_auc - (b.fragment_roc_auc - b.full_roc_auc)
  )) {
    L.push(
      `| ${t.gene_symbol || t.target_id} | ${t.n_fragment_actives} / ${t.n_fragment_decoys} | ` +
        `${f(t.full_roc_auc)} | ${f(t.fragment_roc_auc)} | ${sgn(t.fragment_roc_auc - t.full_roc_auc)} |`
    );
  }
  L.push("");
  L.push("## What this does not establish");
  L.push("");
  L.push(report.design.caveat);
  L.push("");
  L.push("## Reproducing");
  L.push("");
  L.push("```");
  L.push("node benchmark/docking/scripts/task20_fragment_similarity.mjs");
  L.push("```");
  L.push("");
  fs.writeFileSync(OUT_MD, L.join("\n"));
  process.stderr.write(`[task20] wrote ${path.relative(process.cwd(), OUT_MD)}\n`);
}

main().catch((err) => {
  process.stderr.write(`[task20] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
