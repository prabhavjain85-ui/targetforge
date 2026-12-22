#!/usr/bin/env node
/**
 * Task 18 - scaffold-split benchmark over MEASURED weak binders.
 *
 * WHY THIS EXISTS
 *
 * Neither existing benchmark can measure whether a supervised ranker improved,
 * because each removes one artefact and keeps the other:
 *
 *   Task 1  - negatives are weak binders measured at pChEMBL < 5, so there is
 *             no decoy construction to learn (a model fitted on a FOREIGN
 *             target scores 0.5494 [0.4457, 0.6608], which includes chance).
 *             But it splits on an MD5 of the molecule id, and 58.5% of its test
 *             actives share a Bemis-Murcko scaffold with a training active.
 *             Everything scores high: group fusion reaches 0.9041 there.
 *
 *   Task 2  - splits by Bemis-Murcko scaffold, and 0 of 956 test actives share a
 *             scaffold with training (measured). But its decoys are
 *             property-matched with a Tanimoto ceiling, which makes "decoy" a
 *             learnable construction: a model fitted on a FOREIGN target still
 *             scores 0.5875 [0.5446, 0.6305] there, excluding chance. That
 *             artefact is +0.0875 above chance, wider than the +0.0545 the
 *             supervised model gains over fusion, so the gain cannot be
 *             attributed to pharmacology.
 *
 * This combines the halves: Task 1's measured weak binders, split by scaffold.
 *
 * WHAT IS DELIBERATELY NOT DONE
 *
 * No Tanimoto ceiling between negatives and actives. Task 2 applies one to keep
 * constructed decoys from looking too much like actives. Real weak binders
 * legitimately resemble potent ones - that is what an activity cliff is - and
 * filtering them out would rebuild the very construction this benchmark exists
 * to remove. The maximum negative-to-active similarity is REPORTED instead, so
 * a reader can see how hard the negatives are rather than have them pruned.
 *
 * No property matching either. The negatives are whatever was measured and
 * found weak. Drug-likeness is still checked as a sanity bias, so a panel where
 * a Lipinski filter alone separates the classes is flagged rather than shipped.
 *
 * Expect scores to FALL against Task 2. That is the point: a number that drops
 * once an artefact is removed was never a capability.
 */

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { murckoScaffoldSmiles } from "../../../server/evolution/evolutionMurcko.js";
import { scoreOne } from "../../../server/scoreCandidates.js";
import { evaluateRankerMetrics } from "../../../server/benchmark/metrics.js";
import { tanimotoBits } from "../../../server/structuralSimilarity.js";
import { computeAveBias } from "./build_task2_benchmark.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");

const TASK1 = path.join(DOCKING_DIR, "data", "task1_chembl_weak_binder_benchmark.json");
/**
 * Actives come from the extended pool Task 2 already fetched (160 per target)
 * rather than from Task 1's ~36.
 *
 * A scaffold split followed by the cross-split analogue ceiling is expensive in
 * actives: on Task 1's pool alone it left 3-18 per side against a floor of 15,
 * so no target survived. The negatives still come from Task 1, because its
 * measured weak binders are the whole point of this benchmark.
 */
const ACTIVES_POOL = path.join(DOCKING_DIR, "data", "chembl_15_targets_actives_pool.json");
/**
 * Measured weak binders for every target in the expanded manifest, fetched by
 * fetch_weak_binders.mjs. Task 1 only ever covered 15 targets, which is why the
 * first build of this panel had 7 usable ones: the limit was which targets had
 * been fetched, not anything about the method.
 */
const WEAK_POOL = path.join(DOCKING_DIR, "data", "chembl_60_targets_weak_binder_pool.json");
const MANIFEST = path.join(DOCKING_DIR, "manifests", "enrichment_expanded_targets.json");
const OUT_BENCH = path.join(DOCKING_DIR, "data", "task18_scaffold_weak_binder_benchmark.json");
const OUT_MD = path.join(DOCKING_DIR, "TASK18_SCAFFOLD_WEAK_BINDER.md");

/** Share of actives aimed at the training side, matching Task 1's train_frac. */
const TRAIN_ACTIVE_FRACTION = 0.55;

/** Same floors Task 2 uses, so the two panels are judged by one standard. */
const MIN_TEST_ACTIVES = 15;
const MIN_TEST_NEGATIVES = 30;
const MIN_NEGATIVE_RATIO = 1.5;
const MAX_ABS_AVE_BIAS = 0.25;
const MAX_DRUGLIKENESS_BIAS = 0.15;

/**
 * Maximum Tanimoto allowed between a test active and any training active.
 *
 * A Murcko scaffold split removes shared ring systems but not near-analogues:
 * two compounds can differ in scaffold and still sit at 0.6 Tanimoto, and the
 * first build of this panel showed mean nearest-neighbour similarity from test
 * actives to training actives of 0.54-0.67, driving AVE bias to ~0.5. Task 2
 * applies the same ceiling for the same reason.
 *
 * This is NOT the negative-to-active ceiling Task 2 also applies and this
 * benchmark deliberately omits. Capping analogue similarity BETWEEN ACTIVES
 * across the split removes leakage. Capping how much a negative may resemble an
 * active would manufacture easy negatives, which is the artefact being removed.
 */
const CROSS_SPLIT_ACTIVE_CEILING = 0.35;

const FP_RADIUS = 2;
const FP_BITS = 2048;

const fpCache = new Map();
function fingerprint(RDKit, smiles) {
  const key = String(smiles || "");
  if (fpCache.has(key)) return fpCache.get(key);
  let mol = null;
  let fp = null;
  try {
    mol = RDKit.get_mol(key);
    if (mol) {
      fp = Uint8Array.from(
        mol.get_morgan_fp_as_uint8array(JSON.stringify({ radius: FP_RADIUS, nBits: FP_BITS }))
      );
    }
  } catch {
    fp = null;
  } finally {
    mol?.delete?.();
  }
  fpCache.set(key, fp);
  return fp;
}

const scaffoldCache = new Map();
function scaffoldOf(RDKit, smiles) {
  const key = String(smiles || "");
  if (scaffoldCache.has(key)) return scaffoldCache.get(key);
  let out = null;
  try {
    // murckoScaffoldSmiles returns { ok, smiles, atomIndices }, not a string.
    const r = murckoScaffoldSmiles(RDKit, key);
    out = r && r.ok && r.smiles ? r.smiles : null;
  } catch {
    out = null;
  }
  scaffoldCache.set(key, out);
  return out;
}

/**
 * Split whole scaffold groups between train and test so no scaffold appears on
 * both sides, for negatives as well as actives.
 *
 * Splitting only the actives would leave a classifier free to memorise negative
 * ring systems it will meet again at test time, which is the same leakage in
 * the other class. Groups are assigned largest-first to whichever side is
 * furthest below its quota, which keeps the active split near the target
 * fraction without ever breaking a group.
 */
function scaffoldSplit(RDKit, compounds) {
  const groups = new Map();
  const unresolved = [];
  for (const c of compounds) {
    const s = scaffoldOf(RDKit, c.smiles);
    if (!s) {
      unresolved.push(c);
      continue;
    }
    if (!groups.has(s)) groups.set(s, []);
    groups.get(s).push(c);
  }

  const totalActives = compounds.filter((c) => c.is_active).length;
  const totalNegatives = compounds.length - totalActives;
  const activeQuota = totalActives * TRAIN_ACTIVE_FRACTION;
  const negativeQuota = totalNegatives * TRAIN_ACTIVE_FRACTION;

  // Balance BOTH classes, not just the actives. Assigning groups on the active
  // quota alone sent nearly every weak binder to one side - one target ended up
  // with 98 training negatives and none to test against - because the negatives
  // cluster in their own large scaffold groups. Each group now goes to whichever
  // side leaves the smaller combined shortfall, with both classes scaled to
  // their own totals so the larger class cannot dominate the decision.
  const ordered = [...groups.entries()].sort((a, b) => {
    return b[1].length - a[1].length || a[0].localeCompare(b[0]);
  });

  const train = [];
  const test = [];
  let trainActives = 0;
  let trainNegatives = 0;
  const norm = (v, total) => (total > 0 ? v / total : 0);
  for (const [scaffold, members] of ordered) {
    const nAct = members.filter((c) => c.is_active).length;
    const nNeg = members.length - nAct;
    // Deviation from quota if this group goes to train, versus to test.
    const costTrain =
      Math.abs(norm(trainActives + nAct - activeQuota, totalActives)) +
      Math.abs(norm(trainNegatives + nNeg - negativeQuota, totalNegatives));
    const costTest =
      Math.abs(norm(trainActives - activeQuota, totalActives)) +
      Math.abs(norm(trainNegatives - negativeQuota, totalNegatives));
    const toTrain = costTrain <= costTest;
    const dest = toTrain ? train : test;
    for (const m of members) dest.push({ ...m, murcko_scaffold: scaffold, split: toTrain ? "train" : "test" });
    if (toTrain) {
      trainActives += nAct;
      trainNegatives += nNeg;
    }
  }

  // A compound whose scaffold cannot be derived has no group to keep together,
  // so it is dropped rather than guessed into a side.
  return { train, test, unresolvedCount: unresolved.length };
}

/**
 * Drop actives until no test active is within CROSS_SPLIT_ACTIVE_CEILING of a
 * training active. The offending pair's member is removed from whichever side
 * currently holds more actives, so neither the training signal nor the test set
 * is starved to protect the other.
 */
function enforceCrossSplitCeiling(RDKit, train, test) {
  let trainActives = train.filter((c) => c.is_active);
  let testActives = test.filter((c) => c.is_active);
  const dropped = { train: 0, test: 0 };

  for (;;) {
    let worst = null;
    for (const te of testActives) {
      const tf = fingerprint(RDKit, te.smiles);
      if (!tf) continue;
      for (const tr of trainActives) {
        const rf = fingerprint(RDKit, tr.smiles);
        if (!rf) continue;
        const v = tanimotoBits(rf, tf);
        if (v !== null && v > CROSS_SPLIT_ACTIVE_CEILING && (!worst || v > worst.v)) {
          worst = { v, te, tr };
        }
      }
    }
    if (!worst) break;
    if (trainActives.length >= testActives.length) {
      trainActives = trainActives.filter((c) => c !== worst.tr);
      dropped.train += 1;
    } else {
      testActives = testActives.filter((c) => c !== worst.te);
      dropped.test += 1;
    }
  }

  const keepTrain = new Set(trainActives);
  const keepTest = new Set(testActives);
  return {
    train: train.filter((c) => !c.is_active || keepTrain.has(c)),
    test: test.filter((c) => !c.is_active || keepTest.has(c)),
    dropped,
  };
}

/**
 * Trim test actives until there are at least MIN_NEGATIVE_RATIO weak binders
 * per active.
 *
 * The number of negatives is fixed - they are whatever was measured and found
 * weak - so the ratio can only be met from the active side, and after drawing
 * on the extended pool there is a surplus there. The least potent actives go
 * first, keeping the most confidently active compounds in the set.
 *
 * Trimming rather than lowering the floor is deliberate. The floor comes from
 * Task 2 and exists so a panel cannot pass by being trivially balanced;
 * relaxing it to make targets pass would be marking its own homework.
 */
function enforceNegativeRatio(test) {
  let actives = test.filter((c) => c.is_active);
  const negatives = test.filter((c) => !c.is_active);
  if (!actives.length) return { test, dropped: 0 };

  const maxActives = Math.floor(negatives.length / MIN_NEGATIVE_RATIO);
  if (actives.length <= maxActives) return { test, dropped: 0 };

  // Ordered by id, not by potency. Keeping the most potent actives made the
  // drug-likeness gap WORSE - potency correlates with size and decoration, so
  // selecting the strongest binders selects the most property-extreme ones and
  // widens exactly the confound this panel is trying not to introduce.
  const ordered = [...actives].sort((a, b) =>
    String(a.molecule_chembl_id).localeCompare(String(b.molecule_chembl_id))
  );
  const keep = new Set(ordered.slice(0, maxActives));
  const dropped = actives.length - keep.size;
  return { test: test.filter((c) => !c.is_active || keep.has(c)), dropped };
}

function maxNegativeToActiveSimilarity(RDKit, actives, negatives) {
  let worst = 0;
  const actFps = actives.map((a) => fingerprint(RDKit, a.smiles)).filter(Boolean);
  for (const n of negatives) {
    const nf = fingerprint(RDKit, n.smiles);
    if (!nf) continue;
    for (const af of actFps) {
      const v = tanimotoBits(af, nf);
      if (v !== null && v > worst) worst = v;
    }
  }
  return worst;
}

function druglikenessBias(target, compounds) {
  const labels = compounds.map((c) => (c.is_active ? 1 : 0));
  const scores = compounds.map(
    (c) =>
      scoreOne(
        {
          cid: c.molecule_chembl_id,
          name: c.molecule_chembl_id,
          smiles: c.smiles,
          molecularWeight: c.mw,
          xlogp: c.logP,
          hbd: c.hbd,
          hba: c.hba,
          tpsa: c.tpsa,
          rotatableBonds: c.rotatable,
        },
        null
      ).score
  );
  const m = evaluateRankerMetrics(labels, scores, { nBoot: 200, seed: 42 });
  return { bias: Math.abs((m.roc_auc ?? 0.5) - 0.5), roc_auc: m.roc_auc ?? null };
}

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load.");

  const task1 = JSON.parse(fs.readFileSync(TASK1, "utf8"));
  const activesPool = fs.existsSync(ACTIVES_POOL)
    ? JSON.parse(fs.readFileSync(ACTIVES_POOL, "utf8"))
    : {};
  const weakPool = fs.existsSync(WEAK_POOL)
    ? JSON.parse(fs.readFileSync(WEAK_POOL, "utf8")).pool || {}
    : {};

  // Targets come from the expanded manifest once the weak-binder pool exists,
  // falling back to Task 1's own list so this still runs before the fetch.
  const manifestTargets =
    fs.existsSync(MANIFEST) && Object.keys(weakPool).length
      ? JSON.parse(fs.readFileSync(MANIFEST, "utf8")).targets
      : task1.targets;
  const task1ById = new Map(task1.targets.map((t) => [t.target_id, t]));

  const targetsOut = [];

  for (const t of manifestTargets) {
    // Negatives: the fetched weak-binder pool, falling back to Task 1's own
    // weak binders for the 15 targets it covers. Actives: the extended pool.
    const t1 = task1ById.get(t.target_id) || null;
    const t1Compounds = t1 ? [...(t1.train_compounds || []), ...(t1.test_compounds || [])] : [];
    const weakBinders = (weakPool[t.target_id] || []).length
      ? weakPool[t.target_id]
      : t1Compounds.filter((c) => !c.is_active);
    const poolActives = activesPool[t.target_id] || [];
    const actives = poolActives.length ? poolActives : t1Compounds.filter((c) => c.is_active);
    if (!actives.length || !weakBinders.length) {
      process.stderr.write(
        "[task18] " + String(t.target_id).padEnd(12) + " skipped: " +
          actives.length + " actives, " + weakBinders.length + " weak binders\n"
      );
      continue;
    }

    const pooled = [];
    const seen = new Set();
    for (const c of [...actives.map((a) => ({ ...a, is_active: true })), ...weakBinders]) {
      if (!c.smiles || seen.has(c.smiles)) continue;
      seen.add(c.smiles);
      pooled.push(c);
    }
    if (!pooled.length) continue;

    const split = scaffoldSplit(RDKit, pooled);
    const unresolvedCount = split.unresolvedCount;
    const ceiling = enforceCrossSplitCeiling(RDKit, split.train, split.test);
    const ratioTrim = enforceNegativeRatio(ceiling.test);
    const train = ceiling.train;
    const test = ratioTrim.test;
    const trainActives = train.filter((c) => c.is_active);
    const trainNegatives = train.filter((c) => !c.is_active);
    const testActives = test.filter((c) => c.is_active);
    const testNegatives = test.filter((c) => !c.is_active);

    const ave = computeAveBias(RDKit, train, test);
    const dl = druglikenessBias(t, test);
    const ratio = testActives.length ? testNegatives.length / testActives.length : 0;
    const worstSim = maxNegativeToActiveSimilarity(RDKit, testActives, testNegatives);

    const passes =
      testActives.length >= MIN_TEST_ACTIVES &&
      testNegatives.length >= MIN_TEST_NEGATIVES &&
      trainActives.length >= 10 &&
      ratio >= MIN_NEGATIVE_RATIO &&
      ave.shared_scaffolds_train_test === 0 &&
      dl.bias <= MAX_DRUGLIKENESS_BIAS &&
      Math.abs(ave.ave_bias) <= MAX_ABS_AVE_BIAS;

    const reasons = [];
    if (testActives.length < MIN_TEST_ACTIVES) {
      reasons.push(`only ${testActives.length} test actives, need ${MIN_TEST_ACTIVES}`);
    }
    if (testNegatives.length < MIN_TEST_NEGATIVES) {
      reasons.push(`only ${testNegatives.length} test weak binders, need ${MIN_TEST_NEGATIVES}`);
    }
    if (trainActives.length < 10) {
      reasons.push(`only ${trainActives.length} training actives, need 10`);
    }
    if (ratio < MIN_NEGATIVE_RATIO) {
      reasons.push(`negative:active ratio ${ratio.toFixed(2)} below ${MIN_NEGATIVE_RATIO}`);
    }
    if (ave.shared_scaffolds_train_test !== 0) {
      reasons.push(`${ave.shared_scaffolds_train_test} scaffolds shared across the split`);
    }
    if (dl.bias > MAX_DRUGLIKENESS_BIAS) {
      reasons.push(`drug-likeness alone separates the classes (bias ${dl.bias.toFixed(3)})`);
    }
    if (Math.abs(ave.ave_bias) > MAX_ABS_AVE_BIAS) {
      reasons.push(`AVE bias ${ave.ave_bias.toFixed(3)} exceeds ${MAX_ABS_AVE_BIAS}`);
    }

    targetsOut.push({
      target_id: t.target_id,
      gene_symbol: t.gene_symbol,
      protein_name: t.protein_name,
      chembl_target_id: t.chembl_target_id,
      pdb_id: t.pdb_id,
      ligand_resname: t.ligand_resname,
      cocrystal_smiles: t.cocrystal_smiles || t.reference_smiles,
      reference_smiles: t.reference_smiles || t.cocrystal_smiles,
      split_method: "bemis_murcko_scaffold_split_both_classes",
      decoy_method: "chembl_measured_weak_binders_pchembl_lt_5_unfiltered",
      n_train_actives: trainActives.length,
      n_train_decoys: trainNegatives.length,
      n_test_actives: testActives.length,
      n_test_decoys: testNegatives.length,
      decoy_per_active_ratio: Number(ratio.toFixed(2)),
      ave_bias: Number((ave.ave_bias ?? 0).toFixed(4)),
      shared_scaffolds_train_test: ave.shared_scaffolds_train_test,
      max_test_decoy_to_active_tanimoto: Number(worstSim.toFixed(4)),
      druglikeness_bias: Number(dl.bias.toFixed(4)),
      druglikeness_roc_auc: dl.roc_auc === null ? null : Number(dl.roc_auc.toFixed(4)),
      scaffold_unresolved_dropped: unresolvedCount,
      cross_split_ceiling: CROSS_SPLIT_ACTIVE_CEILING,
      actives_dropped_for_cross_split_similarity: ceiling.dropped,
      test_actives_dropped_for_ratio: ratioTrim.dropped,
      passes_sanity: passes,
      sanity_failure_reason: passes ? null : reasons.join("; "),
      train_compounds: train,
      test_compounds: test,
    });

    process.stderr.write(
      `[task18] ${t.target_id.padEnd(10)} train ${String(trainActives.length).padStart(3)}a/` +
        `${String(trainNegatives.length).padStart(3)}w  test ${String(testActives.length).padStart(3)}a/` +
        `${String(testNegatives.length).padStart(3)}w  AVE ${(ave.ave_bias ?? 0).toFixed(3)}  ` +
        `maxSim ${worstSim.toFixed(2)}  ${passes ? "PASS" : "FAIL: " + reasons[0]}\n`
    );
  }

  const passing = targetsOut.filter((t) => t.passes_sanity);
  const report = {
    benchmark_id: "task18_scaffold_split_measured_weak_binders",
    description:
      "Actives at pChEMBL >= 6 against MEASURED weak binders at pChEMBL < 5, split by " +
      "Bemis-Murcko scaffold across both classes. Built to remove both artefacts at once: " +
      "Task 1's negatives are measured but its MD5 split leaves 58.5% of test actives " +
      "sharing a scaffold with training, while Task 2 splits by scaffold but its " +
      "property-matched decoys are a learnable construction. No Tanimoto ceiling and no " +
      "property matching are applied here - real weak binders may resemble potent ones, " +
      "and pruning them would rebuild the construction this benchmark removes.",
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/build_task18_weak_binder_benchmark.mjs",
    actives_source: "data/chembl_15_targets_actives_pool.json",
    negatives_source: "data/task1_chembl_weak_binder_benchmark.json",
    split_method: "bemis_murcko_scaffold_split_both_classes",
    decoy_method: "chembl_measured_weak_binders_pchembl_lt_5_unfiltered",
    parameters: {
      train_active_fraction: TRAIN_ACTIVE_FRACTION,
      min_test_actives: MIN_TEST_ACTIVES,
      min_test_negatives: MIN_TEST_NEGATIVES,
      min_negative_ratio: MIN_NEGATIVE_RATIO,
      max_abs_ave_bias: MAX_ABS_AVE_BIAS,
      max_druglikeness_bias: MAX_DRUGLIKENESS_BIAS,
      negative_to_active_tanimoto_ceiling_applied: false,
      property_matching_applied: false,
      cross_split_active_tanimoto_ceiling: CROSS_SPLIT_ACTIVE_CEILING,
    },
    n_targets_total: targetsOut.length,
    n_targets_passing_sanity: passing.length,
    targets: targetsOut,
  };

  fs.writeFileSync(OUT_BENCH, `${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(
    `[task18] wrote ${path.relative(process.cwd(), OUT_BENCH)} — ` +
      `${passing.length}/${targetsOut.length} targets pass sanity\n`
  );

  const fmt = (v, d = 3) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
  const L = [];
  L.push("# Task 18 — Scaffold Split over Measured Weak Binders");
  L.push("");
  L.push(`Generated ${report.generated_at} by \`${report.generator}\`.`);
  L.push("");
  L.push("## Why");
  L.push("");
  L.push(report.description);
  L.push("");
  L.push("## Panel");
  L.push("");
  L.push("| target | train a/w | test a/w | ratio | AVE | shared scaffolds | max neg→act Tanimoto | drug-likeness bias | sanity |");
  L.push("|---|---:|---:|---:|---:|---:|---:|---:|---|");
  for (const t of targetsOut) {
    L.push(
      `| ${t.gene_symbol || t.target_id} | ${t.n_train_actives}/${t.n_train_decoys} | ` +
        `${t.n_test_actives}/${t.n_test_decoys} | ${fmt(t.decoy_per_active_ratio, 2)} | ` +
        `${fmt(t.ave_bias)} | ${t.shared_scaffolds_train_test} | ` +
        `${fmt(t.max_test_decoy_to_active_tanimoto, 2)} | ${fmt(t.druglikeness_bias)} | ` +
        `${t.passes_sanity ? "PASS" : "FAIL"} |`
    );
  }
  L.push("");
  L.push(`**${passing.length} of ${targetsOut.length} targets pass.**`);
  const failed = targetsOut.filter((t) => !t.passes_sanity);
  if (failed.length) {
    L.push("");
    L.push("Failures, with the reason recorded rather than the threshold relaxed:");
    L.push("");
    for (const t of failed) {
      L.push(`- \`${t.target_id}\` — ${t.sanity_failure_reason}`);
    }
  }
  L.push("");
  L.push("## What is deliberately absent");
  L.push("");
  L.push(
    "No Tanimoto ceiling between negatives and actives, and no property matching. The " +
      "maximum negative-to-active similarity is reported per target above so the difficulty " +
      "is visible rather than engineered away. Drug-likeness bias is still enforced, so a " +
      "panel separable by a Lipinski filter alone would be flagged."
  );
  L.push("");
  L.push("## Reproducing");
  L.push("");
  L.push("```");
  L.push("node benchmark/docking/scripts/build_task18_weak_binder_benchmark.mjs");
  L.push("```");
  L.push("");
  fs.writeFileSync(OUT_MD, L.join("\n"));
  process.stderr.write(`[task18] wrote ${path.relative(process.cwd(), OUT_MD)}\n`);
}

main().catch((err) => {
  process.stderr.write(`[task18] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
