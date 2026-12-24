#!/usr/bin/env node
/**
 * Generates the two server assets the neglect screen ships, from committed
 * benchmark artifacts.
 *
 *   server/data/novelty/fitted-m1-weights.json
 *     The M1 coefficients (log1p publication count + the eight Open Targets
 *     biology features), lifted from benchmark/docking/results/
 *     task4_attention_control.json together with M1's measured held-out
 *     performance and the Task 7 scope limit. The screen must not carry
 *     hand-typed coefficients for the same reason the validation page must not
 *     carry a hand-typed commit: there would be two places the facts live.
 *
 *   server/data/burden/india-burden.json
 *     A compact EFO/MONDO -> DALY lookup built from benchmark/burden/
 *     india_disease_burden.json and ghe_to_efo_mapping.json. Only mapped causes
 *     are carried; an unmapped disease has to come back as unavailable, so
 *     there is deliberately no default or fallback value anywhere in it.
 *
 * Both are rebuilt by `npm run build:screen-assets` and verified by
 * `--check`, which a test runs so a stale asset fails CI rather than shipping.
 *
 * The benchmark directory is not deployed with the serverless functions, so the
 * server reads these derived copies rather than reaching into benchmark/.
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";
import { execFileSync } from "child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const TASK4 = path.join(repoRoot, "benchmark", "docking", "results", "task4_attention_control.json");
const TASK7 = path.join(repoRoot, "benchmark", "docking", "results", "task7_cancer_stratification.json");
const BURDEN = path.join(repoRoot, "benchmark", "burden", "india_disease_burden.json");
const CANCER_LABELS = path.join(repoRoot, "benchmark", "docking", "data", "disease_cancer_labels.json");
const MAPPING = path.join(repoRoot, "benchmark", "burden", "ghe_to_efo_mapping.json");

const FEATURES = path.join(repoRoot, "benchmark", "docking", "data", "task8_target_features.json.gz");

/**
 * The limitations list, generated once and read by both sides.
 *
 * It has to live under src/ because that is the only tree the CRA bundler will
 * reach — importing from server/ is what keeps server code off the client. And
 * it has to be JSON rather than a module because Node resolves src/*.js as
 * CommonJS (no "type" field in the root package.json) while the server is ESM,
 * so a shared .js would load in one runtime and not the other. JSON loads in
 * both, so the strings exist in exactly one place.
 */
const OUT_LIMITATIONS = path.join(repoRoot, "src", "shared", "screenLimitations.generated.json");

/**
 * The same payload, emitted a second time inside server/data.
 *
 * The server cannot read the src/ copy: Vercel bundles only the serverless
 * function's own tree, so a path reaching out to src/ resolves in local dev and
 * then fails in production — which is exactly how this broke. Every other
 * server asset is read as "./data/...", so this one is too.
 *
 * Two emitted files, still one source: both are build outputs of this script
 * from the same committed benchmark artifacts, and neither is hand-edited.
 * --check verifies both, so they cannot drift apart.
 */
const OUT_LIMITATIONS_SERVER = path.join(repoRoot, "server", "data", "screen", "limitations.json");

const TASK10 = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task10_repurposing_validation.json"
);

const OUT_M1 = path.join(repoRoot, "server", "data", "novelty", "fitted-m1-weights.json");
const TASK3 = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task3_novelty_validation.json"
);
const OUT_SIMPLEX = path.join(
  repoRoot,
  "server",
  "data",
  "novelty",
  "fitted-simplex-weights.json"
);
const TASK8 = path.join(repoRoot, "benchmark", "docking", "results", "task8_tractability.json");
const OUT_REPURPOSING = path.join(
  repoRoot,
  "server",
  "data",
  "novelty",
  "fitted-repurposing-weights.json"
);
const OUT_BURDEN = path.join(repoRoot, "server", "data", "burden", "india-burden.json");
const TASK16_RANKING = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task16_compound_ranking_expanded.json"
);
/**
 * Task 18 measures the same rankers against weak binders that were MEASURED
 * rather than constructed. It is the figure a user should see, because a real
 * screening library contains compounds somebody tested and found weak, not
 * property-matched decoys drawn from an unrelated library.
 */
/**
 * Task 19 ranks the actual clinical library the app serves. It is the most
 * directly relevant evidence for what a user of the library screen gets, and
 * it is also what caused the hybrid ranker to be reverted.
 */
/**
 * Task 20 measured whether Morgan/Tanimoto ranks fragments as well as it ranks
 * drug-sized molecules. The fragment library ships behind that ranker, so the
 * interface states the answer instead of leaving the assumption untested.
 */
/**
 * Task 22 is the fragment-specific retrospective. Until it existed the
 * interface could only say "not validated"; now it can say what the validation
 * found, which is that nothing beat a random control.
 */
const TASK22_FRAGMENTS = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task22_fragment_retrospective.json"
);
const TASK20_FRAGMENTS = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task20_fragment_similarity.json"
);
const OUT_FRAGMENT_EVIDENCE = path.join(
  repoRoot,
  "src",
  "shared",
  "fragmentEvidence.generated.json"
);
const TASK19_LIBRARY = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task19_clinical_library_screen.json"
);
const TASK18_RANKING = path.join(
  repoRoot,
  "benchmark",
  "docking",
  "results",
  "task18_roc_on_weak_binders.json"
);
const OUT_COMPOUND_RANKING = path.join(
  repoRoot,
  "src",
  "shared",
  "compoundRanking.generated.json"
);
// Gzipped: the uncompressed table is 2.1MB of mostly-repeated keys and
// compresses 35x, which matters for a serverless bundle.
const OUT_EFFORT = path.join(repoRoot, "server", "data", "effort", "pre2021-effort.json.gz");

const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));

/**
 * The prior-chemistry asset is no longer built.
 *
 * `buildTractability` emitted the fitted Task 8 M5 weights, and threw rather
 * than emit them if the model stopped beating the evidence model with an
 * interval excluding zero. On the 300-disease panel it threw: Open Targets
 * 21.04 tractability joins 69.0% of the cohort against the 70% join gate, so
 * the effort features are excluded and M5 is identical to M1 (0.6818 either
 * way, a gain of 0.0000). The score was withdrawn, so its builder went with
 * it rather than being left to throw on every build.
 *
 * Compound count alone still has a solo held-out ROC-AUC of 0.765, against
 * 0.765 on this panel, so the signal is real. What is not supported is a
 * per-target score built from it at 69% coverage.
 */


/** The commit this build ran from, which the asset has to be able to name. */
function headCommit() {
  const sha = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) {
    throw new Error(`git rev-parse HEAD returned "${sha}", which is not a commit sha`);
  }
  return sha;
}

/** Signed three-decimal figure, for asset prose. U+2212 as in the copy. */
function fmtDelta(x) {
  const v = Number(x);
  return `${v < 0 ? "\u2212" : "+"}${Math.abs(v).toFixed(3)}`;
}

export function buildM1(task4, task7) {
  const m1 = task4.coefficients?.M1;
  if (!m1 || !m1.coefficients) throw new Error("task4 JSON has no M1 coefficients");

  const held = task4.held_out?.models?.M1;
  if (!held) throw new Error("task4 JSON has no held-out M1 metrics");

  const cancer = task7.strata?.cancer;
  const nonCancer = task7.strata?.non_cancer;

  return {
    schemaVersion: 1,
    id: "evidence-m1",
    description:
      "Fitted M1 coefficients: log1p(publication_count) / 8 plus the eight Open Targets biology datatype scores. This is the evidence axis of the neglect screen. It contains no term for drug count, compound count or any other measure of prior effort, by construction.",
    feature_order: Object.keys(m1.coefficients),
    intercept: m1.intercept,
    coefficients: m1.coefficients,
    pub_count_scale: 8.0,
    heldOutPerformance: {
      rocAuc: held.roc_auc,
      prAuc: held.pr_auc,
      precisionAt25: held.precision_at_25,
      recallAt25: held.recall_at_25,
      nPairs: task4.held_out.n_total,
      nPositives: task4.held_out.n_positives,
      baseRate: task4.held_out.prevalence,
    },
    comparators: {
      publicationCountAlone: task4.held_out.models.M0.roc_auc,
      biologyFeaturesAlone: task4.held_out.models.M2.roc_auc,
    },
    gainOverPublicationCount: {
      rocAucDelta: task4.paired_deltas.M1_vs_M0.roc_auc.delta,
      ciPairs: [
        task4.paired_deltas.M1_vs_M0.roc_auc.ci_low,
        task4.paired_deltas.M1_vs_M0.roc_auc.ci_high,
      ],
      ciDiseases: [
        task4.clustered_deltas.M1_vs_M0.roc_auc.ci_low,
        task4.clustered_deltas.M1_vs_M0.roc_auc.ci_high,
      ],
      prAucSurvivesDiseaseResampling: !task4.clustered_deltas.M1_vs_M0.pr_auc.includes_zero,
    },
    scopeLimit: {
      // Read from the run rather than asserted: this was hardcoded
      // "oncology-scoped" while the verdict the stratification actually
      // reaches lives in the artifact, and the two can disagree.
      verdict: task7.verdict_label,
      detail:
        "Task 7 stratified the held-out set: of the diseases contributing data, " +
        `${cancer.n_diseases_with_cohort2_data} were cancers and ` +
        `${nonCancer.n_diseases_with_cohort2_data} were not. On the cancers the biology ` +
        `features add ${fmtDelta(cancer.clustered_deltas.M1_vs_M0.roc_auc.median_delta)} over ` +
        `publication count; on the non-cancers they add ` +
        `${fmtDelta(nonCancer.clustered_deltas.M1_vs_M0.roc_auc.median_delta)}, with an interval ` +
        `that ${nonCancer.clustered_deltas.M1_vs_M0.roc_auc.includes_zero ? "includes" : "excludes"} ` +
        "zero. So the advantage over counting papers is specific to cancer: outside it the " +
        "score still ranks, but no better than publication count alone. This is a measured " +
        "negative, not an absence of evidence.",
      cancerDiseases: cancer.n_diseases_with_cohort2_data,
      nonCancerDiseases: nonCancer.n_diseases_with_cohort2_data,
      nonCancerRocAucM0: nonCancer.models.M0.roc_auc,
      nonCancerRocAucM1: nonCancer.models.M1.roc_auc,
      source: "benchmark/docking/results/task7_cancer_stratification.json",
    },
    provenance: {
      releasePair: `${task4.historical_release} -> ${task4.current_release}`,
      cohort: task4.cohort,
      diseases: {
        training: task4.n_train_diseases,
        heldOut: task4.n_test_diseases,
      },
      generator: "benchmark/docking/scripts/attention_control.mjs",
      generatedAt: task4.generated_at,
      sourceFiles: [
        "benchmark/docking/results/task4_attention_control.json",
        "benchmark/docking/results/task7_cancer_stratification.json",
      ],
    },
    caveat:
      "Fitted and tested on targets with no approved or clinical drug in 2021, on a panel that is predominantly cancers. Applying it to current Open Targets data is an extrapolation in time; applying it outside oncology is an extrapolation in scope.",
  };
}

/**
 * The progression score's fitted simplex weights, from the Task 3 run.
 *
 * This asset was maintained by hand. Its own provenance block named
 * `validate_novelty_retrospective.mjs` as its generator, which does not write
 * it, so nothing updated it when the retrospective was rebuilt on 300
 * diseases: `progressionScore` went on running the 22-disease fit while
 * /validation and /methodology quoted the new one. A score and the figure
 * printed next to it have to come from the same run.
 *
 * The ship rule is the one this score has always had to meet to be worth
 * showing: a simplex over biology features with no drug-count term, fitted on
 * the training diseases, that beats the hand-set weighting it replaced on the
 * held-out diseases. It throws rather than emitting a model that does not.
 */
export function buildSimplex(task3) {
  const cohort = task3.cohort2_globally_undrugged_first_in_class;
  const held = cohort?.held_out_test;
  const weights = task3.weights_comparison?.fitted_simplex_cohort2;
  if (!held || !weights) {
    throw new Error("task3 JSON has no cohort-2 held-out test or fitted simplex weights");
  }

  const fitted = held.predictors?.fitted_biology_simplex;
  const handSet = held.predictors?.biology_signal_handset;
  const pub = held.predictors?.baseline_publication_count;
  const genetic = held.predictors?.baseline_genetic_only;
  for (const [name, p] of Object.entries({ fitted, handSet, pub, genetic })) {
    if (!p || typeof p.roc_auc !== "number") {
      throw new Error(`task3 cohort-2 held-out test is missing the ${name} predictor`);
    }
  }

  if (!(fitted.roc_auc > handSet.roc_auc)) {
    throw new Error(
      `Fitted simplex scores ${fitted.roc_auc} against ${handSet.roc_auc} for the hand-set ` +
        "weighting it replaces, so there is nothing to ship. Do not emit a fitted model that " +
        "does not beat the formula it is meant to replace."
    );
  }

  // A drug-count term here would make the progression score a restatement of
  // prior effort, which is the failure the whole retrospective exists to catch.
  const BIOLOGY_ONLY = /drug|compound|tract|pub_count/i;
  for (const k of Object.keys(weights)) {
    if (BIOLOGY_ONLY.test(k)) {
      throw new Error(`Simplex weight "${k}" is not a biology feature; refusing to ship it.`);
    }
  }

  const litShare = weights.literature ?? 0;

  return {
    schemaVersion: 1,
    id: "progression-simplex-cohort2",
    description:
      "Fitted simplex weights over the eight Open Targets biology features, used by progressionScore. Contains no drug-count term.",
    provenance: {
      releasePair: `${task3.historical_release} -> ${task3.current_release}`,
      yearsElapsed: task3.years_elapsed,
      cohort:
        "cohort 2 — targets with drugCount_2021 == 0 (first-in-class progression)",
      diseases: {
        total: task3.n_diseases,
        training: task3.n_train_diseases,
        heldOut: task3.n_test_diseases,
      },
      heldOut: {
        pairs: held.n_total,
        positives: held.n_positives,
        baseRate: held.prevalence,
      },
      generatedAt: task3.generated_at,
      // scripts/build-validation-provenance.mjs reads these three fields and
      // throws if any is missing, because /validation prints the commit it
      // was generated from. A build that cannot name its commit must fail
      // here rather than emit an asset that breaks that chain downstream.
      producedByCommit: headCommit(),
      sourceFiles: [
        "benchmark/docking/results/task3_novelty_validation.json",
        "benchmark/docking/TASK3_NOVELTY_VALIDATION.md",
      ],
      // The script that produced the figures, not the one that packages
      // them: /validation prints this as the provenance of its numbers, and
      // the numbers come from the retrospective run. The packaging step is
      // recorded separately so both are traceable.
      generator: "benchmark/docking/scripts/validate_novelty_retrospective.mjs",
      packagedBy: "scripts/build-screen-assets.mjs",
    },
    heldOutPerformance: {
      rocAuc: fitted.roc_auc,
      prAuc: fitted.pr_auc,
      precisionAt25: fitted.precision_at_25,
      comparators: {
        publicationCountAlone: pub.roc_auc,
        handSetBiologySignal: handSet.roc_auc,
        geneticAssociationAlone: genetic.roc_auc,
      },
    },
    caveat:
      `Literature carries ${litShare.toFixed(2)} of the simplex, so this model behaves largely ` +
      `as a publication-count proxy; publication count alone scores ${pub.roc_auc.toFixed(3)} ` +
      `against this model's ${fitted.roc_auc.toFixed(3)}.`,
    weights,
  };
}

/**
 * The repurposing score's fitted coefficients, from the Task 10 run.
 *
 * The score that shipped before this was hand-weighted and gave drug count a
 * bonus capped at 0.15, which Task 10 measured at held-out ROC-AUC 0.867
 * against 0.923 for the fitted model on the cohort that actually asks the
 * repurposing question. The weights are lifted from the committed run rather
 * than typed, for the same reason as the M1 asset: one place for the facts.
 */
export function buildRepurposing(task10, task7) {
  const chosen = task10.conclusions?.recommended_model;
  if (!chosen || chosen === "RS") {
    throw new Error(
      `Task 10 recommends "${chosen}", so there is no fitted model to ship. ` +
        "Do not build this asset from a run that did not beat the shipped score."
    );
  }
  const fit = task10.coefficients?.[chosen];
  const held = task10.held_out?.models?.[chosen];
  if (!fit || !held) throw new Error(`Task 10 JSON has no coefficients or metrics for ${chosen}`);

  return {
    schemaVersion: 1,
    id: `repurposing-${chosen.toLowerCase()}`,
    model: chosen,
    description:
      "Fitted repurposing coefficients over log1p(drug count) and log1p(publication count). " +
      "Scores how often targets like this one have historically entered the clinic for a NEW " +
      "disease, which is a statement about where effort has gone, not about biology.",
    feature_order: Object.keys(fit.coefficients),
    intercept: fit.intercept,
    coefficients: fit.coefficients,
    drug_count_scale: 4.0,
    pub_count_scale: 8.0,
    heldOutPerformance: {
      rocAuc: held.roc_auc,
      prAuc: held.pr_auc,
      precisionAt25: held.precision_at_25,
      recallAt25: held.recall_at_25,
      nPairs: task10.held_out.n_total,
      nPositives: task10.held_out.n_positives,
      baseRate: task10.held_out.prevalence,
    },
    comparators: {
      shippedHandWeightedScore: task10.held_out.models.RS.roc_auc,
      drugCountAlone: task10.held_out.models.R1.roc_auc,
      publicationCountAlone: task10.held_out.models.R0.roc_auc,
      plusBiologyFeatures: task10.held_out.models.R3.roc_auc,
    },
    gains: {
      overShippedScore: {
        rocAucDelta: task10.paired_deltas.R2_vs_RS.roc_auc.delta,
        ciPairs: [
          task10.paired_deltas.R2_vs_RS.roc_auc.ci_low,
          task10.paired_deltas.R2_vs_RS.roc_auc.ci_high,
        ],
        ciDiseases: [
          task10.clustered_deltas.R2_vs_RS.roc_auc.ci_low,
          task10.clustered_deltas.R2_vs_RS.roc_auc.ci_high,
        ],
      },
      drugCountOverPublicationCount: {
        rocAucDelta: task10.paired_deltas.R1_vs_R0.roc_auc.delta,
        ciDiseases: [
          task10.clustered_deltas.R1_vs_R0.roc_auc.ci_low,
          task10.clustered_deltas.R1_vs_R0.roc_auc.ci_high,
        ],
        note: "the confound check: drug count is not merely a popularity measure",
      },
    },
    knownNulls: {
      biologyFeaturesAddNothing: task10.conclusions.biology_features_add_over_drug_count === false,
      shippedScorePrecisionAt25EdgeIsNoise:
        task10.conclusions.shipped_score_precision_at_25_edge_is_noise === true,
    },
    scopeLimit: {
      // Derived, not written out. buildM1's equivalent block was hardcoded
      // prose around interpolated counts and shipped "59 were cancers and 89
      // was not"; the rebuild fixed that one and missed this one, which went
      // on describing a 15-cancer / 7-non-cancer panel and calling the result
      // untested outside oncology after Task 7 had tested it and found it
      // negative.
      verdict: task7.verdict_label,
      detail:
        `Of the held-out diseases contributing data, ${task7.strata.cancer.n_diseases_with_cohort2_data} ` +
        `were cancers and ${task7.strata.non_cancer.n_diseases_with_cohort2_data} were not, out of a ` +
        `panel of ${task7.panel_counts.cancer} cancers and ${task7.panel_counts.non_cancer} non-cancers. ` +
        "Task 7 measured the evidence model's advantage over publication count as specific to the " +
        "cancer stratum: outside oncology the comparison includes zero. That is a measured negative, " +
        "not an absence of evidence, and it applies to the evidence axis rather than to drug count, " +
        "which is what this model ranks by.",
      source: "benchmark/docking/results/task7_cancer_stratification.json",
    },
    provenance: {
      cohort: task10.cohort,
      releasePair: `${task10.historical_release} -> ${task10.current_release}`,
      diseases: { training: task10.n_train_diseases, heldOut: task10.n_test_diseases },
      generator: "benchmark/docking/scripts/repurposing_validation.mjs",
      generatedAt: task10.generated_at,
      sourceFiles: [
        "benchmark/docking/results/task10_repurposing_validation.json",
        "benchmark/docking/TASK10_REPURPOSING.md",
      ],
    },
    caveat:
      `Fitted on ${task10.n_train_diseases} training diseases and tested on ${task10.n_test_diseases} held out, all from Open Targets 21.04 with ` +
      "outcomes to 26.09. It ranks by prior effort, so it will favour targets the field has " +
      "already worked on; that is the measured signal, not a flaw to be corrected away.",
  };
}

/**
 * The compound-ranking claim the interface renders when group fusion is active.
 *
 * Every figure is read from the Task 16 artifact. The interface states what
 * fusion did on a committed benchmark, so if that artifact is missing or has
 * lost a field this throws rather than shipping a sentence with a number typed
 * into it - the same rule the rest of these assets follow.
 */
export function buildCompoundRanking(task16, task18, task19) {
  const S = task16?.summary;
  const baseKey = task16?.protocol?.baseline;
  const fusionKey = "fusion_max__morgan_r2_8192__tanimoto";
  const base = S?.[baseKey];
  const fusion = S?.[fusionKey];
  const paired = fusion?.roc_auc?.paired_vs_baseline;

  if (!base?.roc_auc || !fusion?.roc_auc || !paired) {
    throw new Error(
      "buildCompoundRanking needs the Task 16 expanded-panel result with ROC-AUC for " +
        `${baseKey || "the baseline"} and ${fusionKey}, including the paired comparison. ` +
        "Run benchmark/docking/scripts/task15_compound_ranking.mjs against " +
        "data/task16_expanded_benchmark.json. Refusing to emit a claim with figures " +
        "that were not measured."
    );
  }
  const nTargets = task16.n_targets_evaluated;
  const refs = fusion.mean_references;
  if (!Number.isFinite(nTargets) || !Number.isFinite(refs)) {
    throw new Error(
      "buildCompoundRanking needs n_targets_evaluated and mean_references from the " +
        "Task 16 artifact; the interface reports both."
    );
  }

  // The Task 16 figure alone overstates what fusion does against a realistic
  // negative set, so it is not allowed to ship by itself.
  const m = task18 && task18.summary;
  const mFusion = m && m["ref_fusion_max__morgan_r2_8192"];
  const mSingle = m && m["ref_single__morgan_r2_2048"];
  // Fusion is the comparator in Task 18's own run, so it carries no paired
  // comparison against itself. The figure the interface needs - fusion against
  // the single-reference ranker - sits in the block keyed on that baseline.
  const mDelta =
    task18 &&
    task18.comparisons &&
    task18.comparisons["roc_auc__vs__ref_single__morgan_r2_2048"] &&
    (task18.comparisons["roc_auc__vs__ref_single__morgan_r2_2048"].tests || []).find(
      (t) => t.name === "ref_fusion_max__morgan_r2_8192"
    );
  const mControl =
    task18 &&
    task18.controls &&
    task18.controls.control_logistic_fitted_on_foreign_target;
  if (!mFusion || !mSingle || !mControl || !Number.isFinite(task18.n_targets_evaluated)) {
    throw new Error(
      "buildCompoundRanking needs the Task 18 measured-weak-binder result: ROC-AUC " +
        "for the fusion bar and the single-reference ranker, the cross-target " +
        "control, and n_targets_evaluated. Run task17_roc_improvement.mjs against " +
        "data/task18_scaffold_weak_binder_benchmark.json. The Task 16 figure is " +
        "measured against constructed decoys and overstates fusion on a realistic " +
        "library, so it may not ship on its own."
    );
  }

  return {
    _generated:
      "Built by scripts/build-screen-assets.mjs from " +
      "benchmark/docking/results/task16_compound_ranking_expanded.json. Do not edit.",
    benchmark: {
      id: task16.benchmark_id || null,
      split: task16.split_method || null,
      decoys: task16.decoy_method || null,
      n_targets: nTargets,
    },
    singleReference: {
      roc_auc: base.roc_auc.mean,
      bedroc_20: base.bedroc_20?.mean ?? null,
    },
    groupFusion: {
      roc_auc: fusion.roc_auc.mean,
      bedroc_20: fusion.bedroc_20?.mean ?? null,
      mean_references: refs,
    },
    pairedDelta: {
      roc_auc: paired.delta,
      ci_low: paired.ci_low,
      ci_high: paired.ci_high,
      p_holm: paired.p_holm,
      n_improved: paired.n_improved,
      n_worsened: paired.n_worsened,
    },
    // The strictest evaluation available: positives against library compounds that
    // were TESTED against the target and found inactive, with every untested
    // compound excluded rather than counted against the ranker. This is the figure
    // the interface leads with, because it is the only one whose negatives are not
    // partly compounds nobody tried.
    measuredInactives: (() => {
      const m = task19.measured_negative_evaluation;
      if (!m || !m.available || !m.group_fusion || !m.fusion_vs_single) {
        throw new Error(
          "buildCompoundRanking needs the Task 19 measured-negative evaluation: " +
            "fusion and single-reference ROC-AUC over compounds measured and found " +
            "inactive, plus their paired comparison. Run " +
            "fetch_library_inactives.mjs then task19_clinical_library_screen.mjs. The " +
            "looser evaluation counts untested compounds as negatives and overstates " +
            "every ranker, so it may not ship as the headline."
        );
      }
      const v = m.fusion_vs_single;
      return {
        n_targets: m.n_targets,
        median_negatives_per_target: m.median_negatives,
        singleReference_roc_auc: m.single_reference.roc_auc_mean,
        singleReference_n_targets: m.single_reference.n,
        groupFusion_roc_auc: m.group_fusion.roc_auc_mean,
        groupFusion_n_targets: m.group_fusion.n,
        supervisedModel_roc_auc: m.supervised_model.roc_auc_mean,
        hybrid_roc_auc: m.hybrid.roc_auc_mean,
        delta_roc_auc: v.delta,
        ci_low: v.ci_low,
        ci_high: v.ci_high,
        p_value: v.p_value,
        n_compared: v.n_targets,
        demonstrated: Boolean(v.ci_low > 0),
      };
    })(),
    // What a user of the library screen actually gets, measured on that library.
    clinicalLibrary: (() => {
      if (!task19 || !task19.summary || !task19.comparisons) {
        throw new Error(
          "buildCompoundRanking needs the Task 19 clinical-library screen. It is the " +
            "only measurement taken on the library this app serves, and the interface " +
            "reports it. Run " +
            "benchmark/docking/scripts/task19_clinical_library_screen.mjs."
        );
      }
      const fv = task19.comparisons.fusion_vs_single;
      return {
        n_targets: task19.n_targets,
        n_compounds: task19.library.n_compounds,
        singleReference_roc_auc: task19.summary.single_reference.roc_auc.mean,
        singleReference_n_targets: task19.summary.single_reference.roc_auc.n,
        groupFusion_roc_auc: task19.summary.group_fusion.roc_auc.mean,
        groupFusion_n_targets: task19.summary.group_fusion.roc_auc.n,
        groupFusion_ef_1pct: task19.summary.group_fusion.ef_1pct.mean,
        singleReference_ef_1pct: task19.summary.single_reference.ef_1pct.mean,
        delta_roc_auc: fv.delta,
        ci_low: fv.ci_low,
        ci_high: fv.ci_high,
        p_holm: fv.p_holm,
        demonstrated: Boolean(fv.survives_holm_05 && fv.delta > 0),
        n_improved: fv.n_improved,
        n_targets_compared: fv.n_improved + fv.n_worsened,
      };
    })(),
    // Retained as the record of a ranker that was tried and reverted: it beat
    // fusion on measured weak binders and lost to it on the real library.
    // Nothing renders it as a live claim.
    // target. Both comparisons are carried: against fusion, which is what it
    // replaces and where it is demonstrated, and against the single-reference
    // ranker, where it is not.
    hybrid: (() => {
      const vsFusion = (task18.comparisons["roc_auc__vs__ref_fusion_max__morgan_r2_8192"] || {})
        .tests || [];
      const vsSingle = (task18.comparisons["roc_auc__vs__ref_single__morgan_r2_2048"] || {})
        .tests || [];
      const key = "hybrid_logistic_plus_fusion";
      const hf = vsFusion.find((t) => t.name === key);
      const hs = vsSingle.find((t) => t.name === key);
      const row = m[key];
      if (!hf || !hs || !row) {
        throw new Error(
          "buildCompoundRanking needs the hybrid_logistic_plus_fusion result from " +
            "Task 18, compared against both the fusion bar and the single-reference " +
            "ranker. The app orders by that configuration, so its figures may not be " +
            "missing from what the interface reports."
        );
      }
      return {
        roc_auc: row.roc_auc.mean,
        vsFusion: {
          delta: hf.delta,
          ci_low: hf.ci_low,
          ci_high: hf.ci_high,
          p_holm: hf.p_holm,
          demonstrated: Boolean(hf.survives_holm_05 && hf.delta > 0),
        },
        vsSingleReference: {
          delta: hs.delta,
          ci_low: hs.ci_low,
          ci_high: hs.ci_high,
          p_holm: hs.p_holm,
          demonstrated: Boolean(hs.survives_holm_05 && hs.delta > 0),
        },
      };
    })(),
    measuredNegatives: {
      n_targets: task18.n_targets_evaluated,
      singleReference_roc_auc: mSingle.roc_auc.mean,
      groupFusion_roc_auc: mFusion.roc_auc.mean,
      delta_roc_auc: mDelta ? mDelta.delta : null,
      p_holm: mDelta ? mDelta.p_holm : null,
      demonstrated: Boolean(mDelta && mDelta.survives_holm_05 && mDelta.delta > 0),
      control_roc_auc: mControl.roc_auc_mean,
    },
    hybridRevertedNote:
      "A supervised model rank-averaged with group fusion was tried as the ordering " +
      "signal and reverted. It beat fusion on compounds measured and found weak, and " +
      "lost to it on this clinical library, which is the population actually " +
      "screened. Ordering is group fusion alone.",
    methodNote:
      "Group fusion scores each candidate against the ligand co-crystallised in the " +
      "staged structure together with ligands already measured as potent against the " +
      "same protein, and keeps the best match. It is 2D fingerprint similarity, not " +
      "docking: it says a molecule resembles things known to bind this target, never " +
      "that it binds.",
    limitationNote:
      "Fusion only helps where chemistry already exists. It used " +
      refs +
      " reference ligands per target on the benchmark panel against the single-reference " +
      "ranker's one, so it performs best on well-studied targets and falls back to the " +
      "single reference where nothing is known. Ranking quality therefore tracks how " +
      "much work a target has already had.",
    measuredNegativesNote:
      "Against compounds that were tested against these targets and found weak, rather " +
      "than decoys drawn from an unrelated library, the same ranker scores " +
      mFusion.roc_auc.mean.toFixed(4) +
      " against " +
      mSingle.roc_auc.mean.toFixed(4) +
      " for the single reference" +
      (mDelta
        ? ", a difference of " +
          (mDelta.delta >= 0 ? "+" : "") +
          mDelta.delta.toFixed(4) +
          " that is " +
          (mDelta.survives_holm_05 && mDelta.delta > 0
            ? "statistically demonstrated"
            : "NOT statistically demonstrated") +
          " on that panel"
        : "") +
      ". A real screening library looks more like the second case than the first, so " +
      "treat the larger figure as the ceiling rather than the expectation.",
  };
}

/**
 * What the interface may claim about a fragment screen.
 *
 * The similarity figures are read from the Task 20 measurement, and the
 * validation gap is stated rather than inferred: the 2021-2026 retrospective
 * validates target ranking and says nothing about fragment selection.
 */
export function buildFragmentEvidence(task20, task22) {
  const s = task20 && task20.summary;
  const sp = task20 && task20.fingerprint_sparsity;
  const p = s && s.paired_difference;
  if (!s || !sp || !p || !Number.isFinite(task20.n_targets)) {
    throw new Error(
      "buildFragmentEvidence needs the Task 20 fragment-similarity result: the " +
        "fragment-subset and full-set ROC-AUC, the paired difference, and the " +
        "fingerprint sparsity figures. Run " +
        "benchmark/docking/scripts/task20_fragment_similarity.mjs. The interface " +
        "reports whether the similarity signal degrades on fragments and may not " +
        "ship that claim unmeasured."
    );
  }
  return {
    _generated:
      "Built by scripts/build-screen-assets.mjs from " +
      "benchmark/docking/results/task20_fragment_similarity.json. Do not edit.",
    similarityOnFragments: {
      nTargets: task20.n_targets,
      fullTestSetRocAuc: s.full_test_set_roc_auc,
      fragmentSubsetRocAuc: s.fragment_subset_roc_auc,
      pairedDelta: p.delta,
      ciLow: p.ci_low,
      ciHigh: p.ci_high,
      pValue: p.p_value,
      nWorsened: p.n_worsened,
      nCompared: p.n_worsened + p.n_improved,
      demonstrated: Boolean(s.degraded),
      fragmentOnBitsMedian: sp.fragment_on_bits.median,
      drugSizedOnBitsMedian: sp.drug_sized_on_bits.median,
      verdict: s.verdict,
    },
    retrospective: (() => {
      if (!task22) return null;
      const s = task22.tier_a_only;
      const shipped = s && s.score_per_heavy_atom;
      const fusion = s && s.group_fusion;
      const random = s && s.random;
      const vsRandom = s && s.vs_random && s.vs_random.score_per_heavy_atom;
      if (!shipped || !random || !vsRandom) {
        throw new Error(
          "buildFragmentEvidence needs the Task 22 tier-A summary with the shipped " +
            "ranking, the random control and their paired comparison. The interface " +
            "reports whether fragment recovery was demonstrated and may not ship " +
            "that claim unmeasured."
        );
      }
      const anyBeatRandom = Object.values(s.vs_random).some(
        (d) => d && !d.skipped && d.ci_low > 0
      );
      return {
        nTargets: task22.n_targets,
        nPositives: task22.total_positives,
        cutoff: task22.cutoff,
        shippedRankingRocAuc: shipped.roc_auc_mean,
        groupFusionRocAuc: fusion ? fusion.roc_auc_mean : null,
        randomControlRocAuc: random.roc_auc_mean,
        shippedVsRandomDelta: vsRandom.delta,
        shippedVsRandomCiLow: vsRandom.ci_low,
        shippedVsRandomCiHigh: vsRandom.ci_high,
        shippedVsRandomP: vsRandom.p_value,
        anyRankerBeatRandom: anyBeatRandom,
      };
    })(),
    validationGap:
      "The 2021-2026 retrospective in this repository validates TARGET ranking, not " +
      "fragment selection. A fragment-specific retrospective now exists and found no " +
      "ranker that beat a random control at recovering fragments later crystallised " +
      "with these targets. Treat fragment ordering as unvalidated: it reflects " +
      "chemical resemblance and size normalisation, not demonstrated hit recovery.",
  };
}

export function buildBurden(burden, mapping) {
  const dalyByCode = new Map(burden.causes.map((c) => [c.ghe_code, c]));

  const byDisease = {};
  for (const m of mapping.mappings) {
    if (!m.efo_id) continue;
    const cause = dalyByCode.get(m.ghe_code);
    if (!cause) continue;
    // A later mapping must not silently overwrite an earlier one; if two GHE
    // causes resolve to the same disease, keep the larger burden and record it.
    const existing = byDisease[m.efo_id];
    if (existing && existing.dalyThousands >= cause.daly_thousands) {
      existing.alsoMappedFrom = existing.alsoMappedFrom || [];
      existing.alsoMappedFrom.push({ gheCode: m.ghe_code, gheLabel: m.ghe_label });
      continue;
    }
    byDisease[m.efo_id] = {
      efoId: m.efo_id,
      efoLabel: m.efo_label,
      gheCode: m.ghe_code,
      gheLabel: m.ghe_label,
      matchType: m.match_type,
      dalyThousands: cause.daly_thousands,
      shareOfTotalDaly:
        burden.total_daly_thousands > 0
          ? Number((cause.daly_thousands / burden.total_daly_thousands).toFixed(6))
          : null,
      ...(existing ? { alsoMappedFrom: existing.alsoMappedFrom } : {}),
    };
  }

  return {
    schemaVersion: 1,
    description:
      "India national DALYs keyed by EFO/MONDO disease id. Only causes with an accepted exact-match mapping are present. A disease absent from this table has unknown burden and must be rendered as unavailable: there is no default value here and none should be substituted.",
    country: burden.source.country,
    referenceYear: burden.source.reference_year,
    units: "DALYs in thousands, as published",
    populationThousands: burden.population_thousands,
    totalDalyThousands: burden.total_daly_thousands,
    source: burden.source,
    mappingCoverage: mapping.coverage,
    mappingResolver: mapping.resolver,
    nDiseases: Object.keys(byDisease).length,
    byDisease,
  };
}

/**
 * Compact pre-2021 effort lookup.
 *
 * Current Open Targets does not expose the 21.04 ETL's
 * `tractability.smallmolecule.high_quality_compounds`, which Task 8 measured as
 * the single strongest predictor of clinical progression (solo held-out ROC-AUC
 * 0.765). The screen needs it to tell "no chemistry has been done here" from
 * "chemistry has been done", so the pre-2021 values are shipped.
 *
 * Only targets that HAVE a tractability record are carried. A target absent
 * from this table has unknown effort, not zero effort — the distinction the
 * screen turns on, since tractability joined just 72.8% of benchmark targets.
 */
export function buildEffort(featureTable, task8) {
  // Read, not typed. The three figures below described the 22-disease panel
  // and outlived it, under a docblock asserting that every figure here is read
  // from an artifact.
  const hq = task8?.join_rates?.find((j) => j.feature === "tract_sm_high_quality_compounds");
  const soloRoc = task8?.solo_held_out_roc_auc?.tract_sm_high_quality_compounds;
  if (!hq || typeof hq.join_rate !== "number" || typeof soloRoc !== "number") {
    throw new Error(
      "buildEffort needs the Task 8 artifact: the cohort join rate and the compound-count solo " +
        "ROC-AUC are shipped in this asset and must not be written as literals."
    );
  }
  const byTarget = {};
  let withTract = 0;
  for (const [ensembl, f] of Object.entries(featureTable.features)) {
    const t = f.tractability;
    if (!t) continue;
    withTract++;
    byTarget[ensembl] = {
      hqCompounds: Number(t.sm_high_quality_compounds) || 0,
      smClinicalPrecedence: t.sm_clinical_precedence ? 1 : 0,
      abClinicalPrecedence: t.ab_clinical_precedence ? 1 : 0,
      smPredictedTractable: t.sm_predicted_tractable ? 1 : 0,
      smGenomeMember: t.sm_genome_member ? 1 : 0,
    };
  }
  return {
    schemaVersion: 1,
    description:
      "Pre-2021 medicinal-chemistry effort per Ensembl gene id, from the Open Targets 21.04 target ETL. A target ABSENT from this table has UNKNOWN effort and must never be rendered as zero effort.",
    vintage: featureTable.vintage?.ot_21_04 || null,
    sourceFile: "benchmark/docking/data/task8_target_features.json.gz",
    nTargetsInFeatureTable: featureTable.n_targets,
    nTargetsWithTractability: withTract,
    tractabilityCoverageInFeatureTable: featureTable.n_targets
      ? Number((withTract / featureTable.n_targets).toFixed(4))
      : null,
    benchmarkCohortJoinRate: Number(hq.join_rate.toFixed(4)),
    benchmarkCohortJoinRateNote:
      `tract_sm_* joined ${(hq.join_rate * 100).toFixed(1)}% of cohort-2 targets in the Task 8 ` +
      "benchmark; absent means unknown",
    strongestEffortPredictor: {
      feature: "tract_sm_high_quality_compounds",
      soloHeldOutRocAuc: Number(soloRoc.toFixed(4)),
      source: "benchmark/docking/results/task8_tractability.json",
    },
    byTarget,
  };
}

/**
 * The "what this screen cannot know" list.
 *
 * Every figure is read from a committed artifact rather than typed, and the
 * order is load-bearing: the first entry is the axis mismatch between an
 * oncology-validated evidence model and a disease burden that is mostly not
 * cancer, because that is the limitation most likely to bite the screen's
 * intended use.
 */
export function buildLimitations({ m1, task7, task4, task8, burden, mapping, cancerLabels, burdenAsset }) {
  // Read, not written out. Both of these are rendered to users by
  // screenLimitations(), and both were literals: the compound-count figure as
  // r3(0.772), which looks derived, and the join rate as the string "72.8%".
  // They survived the 300-disease rebuild because this builder was never given
  // the Task 8 artifact to check them against.
  const compoundCountSoloRoc = task8?.solo_held_out_roc_auc?.tract_sm_high_quality_compounds;
  const tractabilityJoin = task8?.join_rates?.find(
    (j) => j.feature === "tract_sm_high_quality_compounds"
  )?.join_rate;
  if (typeof compoundCountSoloRoc !== "number" || typeof tractabilityJoin !== "number") {
    throw new Error(
      "buildLimitations needs the Task 8 artifact: the compound-count solo ROC-AUC and the " +
        "tractability join rate are shown to users and must not be written as literals."
    );
  }
  // Three decimals everywhere, matching how every other figure in the app is
  // shown; the raw asset values carry four.
  const r3 = (x) => Number(x).toFixed(3);
  const cancer = task7.strata.cancer;
  const nonCancer = task7.strata.non_cancer;
  const contributing = cancer.n_diseases_with_cohort2_data + nonCancer.n_diseases_with_cohort2_data;

  // Largest non-cancer causes of Indian DALY burden, from the committed table.
  // Aggregates and the cancer block are excluded so these are real conditions.
  const CANCER_CODES = new Set(
    (burden?.causes || [])
      .filter((c) => /cancer|neoplasm|leukaem|lymphoma|melanoma|myeloma|mesotheli/i.test(c.label))
      .map((c) => c.ghe_code)
  );
  // Exemplar non-cancer conditions, named by GHE code rather than picked by
  // size. Sorting by DALYs cannot be used here: the GHE hierarchy interleaves
  // group rows with conditions at the same depth ("Unintentional injuries" and
  // "Diabetes mellitus" are both depth 2), so a top-N by burden silently mixes
  // sums with the things they are sums of. These five are real conditions and
  // their figures are read from the committed table.
  const EXEMPLAR_CODES = ["1130", "1140", "1180", "800", "30"];
  const byCode = new Map((burden?.causes || []).map((c) => [c.ghe_code, c]));
  const exemplars = EXEMPLAR_CODES.map((code) => byCode.get(code)).filter(Boolean);
  if (burden && exemplars.length !== EXEMPLAR_CODES.length) {
    const missing = EXEMPLAR_CODES.filter((c) => !byCode.has(c));
    throw new Error(
      `exemplar GHE codes missing from the burden table: ${missing.join(", ")}. ` +
        "Update EXEMPLAR_CODES in scripts/build-screen-assets.mjs rather than letting the copy go stale."
    );
  }
  for (const c of exemplars) {
    if (c.is_aggregate || CANCER_CODES.has(c.ghe_code)) {
      throw new Error(`exemplar ${c.ghe_code} (${c.label}) is an aggregate or a cancer`);
    }
  }
  const topNonCancer = exemplars.map(
    (c) => `${c.label.toLowerCase()} (${Math.round(c.daly_thousands).toLocaleString("en-US")}k DALYs)`
  );

  const malignant = (burden?.causes || []).find((c) => c.ghe_code === "610");
  const total = burden?.total_daly_thousands || null;
  // Kept as a string so one decimal place survives; Number("6.0") prints "6".
  const cancerShare =
    malignant && total ? ((100 * malignant.daly_thousands) / total).toFixed(1) : null;

  const list = [
    {
      id: "axis-mismatch",
      title:
        "The evidence model is validated on cancers; India's disease burden is mostly not cancer",
      detail:
        `The evidence ranking was validated on a panel where ${cancer.n_diseases_with_cohort2_data} of the ` +
        `${contributing} contributing held-out diseases were cancers, and on the ` +
        `${nonCancer.n_diseases_with_cohort2_data} non-cancer diseases it did not beat counting publications ` +
        `(${r3(nonCancer.models.M0.roc_auc)} against ${r3(nonCancer.models.M1.roc_auc)}). India's recorded ` +
        `burden runs the other way: malignant neoplasms are ` +
        (cancerShare === null ? "a minority of" : `${cancerShare}% of`) +
        " total DALYs, while large non-cancer causes include " +
        `${topNonCancer.slice(0, 4).join(", ")} and ${topNonCancer[4] || "others"}. ` +
        "So screening a high-burden Indian disease puts the ranking where its advantage over counting " +
        "publications was measured and not found — which is the screen's intended use. For a non-cancer " +
        "disease, treat the order of rows as no better than ranking by publication count.",
      source: "benchmark/docking/results/task7_cancer_stratification.json",
    },
    {
      id: "oncology-scope",
      title: "The evidence score is an oncology result",
      detail:
        `Held-out ROC-AUC ${r3(m1.heldOutPerformance.rocAuc)} on a panel where ` +
        `${cancer.n_diseases_with_cohort2_data} of the ${contributing} contributing held-out diseases were ` +
        `cancers. On those cancers the biology features add ${fmtDelta(cancer.clustered_deltas.M1_vs_M0.roc_auc.median_delta)} ` +
        `over publication count; on the ${nonCancer.n_diseases_with_cohort2_data} non-cancers they add ` +
        `${fmtDelta(nonCancer.clustered_deltas.M1_vs_M0.roc_auc.median_delta)}, an interval that includes zero. ` +
        "So outside oncology this score still ranks, but no better than counting publications. That is a " +
        "measured negative, not an absence of evidence.",
      source: "benchmark/docking/results/task7_cancer_stratification.json",
    },
    {
      id: "effort-is-a-filter",
      title: "Prior effort only filters these rows; it never raises one",
      detail:
        "Task 8 measured existing compound count as the strongest single predictor of a target " +
        `entering the clinic (solo held-out ROC-AUC ${r3(compoundCountSoloRoc)}), and declined to ship a score using ` +
        "it: such a score ranks highest the targets a user could have found without it. Here effort " +
        "decides only whether a row appears at all, and the evidence model contains no term for " +
        "drugs, compounds or clinical precedence. The low-effort end of this list is the end that " +
        "historically progressed least often.",
      source: "benchmark/docking/results/task8_tractability.json",
    },
    {
      id: "cannot-establish-unpursued",
      title: "It cannot establish that a target is unpursued",
      detail:
        "Open Targets records approved and clinical-stage drugs. It does not record failed, abandoned or " +
        "unpublished programmes, so a target with no recorded effort may be one that was tried quietly and " +
        "dropped. The manual checks on this page are what decide it.",
      source: null,
    },
    {
      id: "absence-is-not-zero",
      title: "Missing effort data is not zero effort",
      detail:
        `Open Targets 21.04 tractability joined ${(tractabilityJoin * 100).toFixed(1)}% of targets in the Task 8 benchmark. A target with no ` +
        "record has unknown prior chemistry, not none, and is excluded from these results rather than being " +
        "shown as neglected.",
      source: "benchmark/docking/results/task8_tractability.json",
    },
    {
      id: "why-passed-over",
      title: "It cannot tell you why a target was passed over",
      detail:
        "Most of the zero-effort tail is there for reasons no public dataset records: no tractable pocket, no " +
        "assay, no tool compound, a mechanism that failed in someone's unpublished work, or a target nobody " +
        "can make a selective molecule against. Absence of effort is not evidence of a missed opportunity.",
      source: null,
    },
    {
      id: "evidence-is-attention-shaped",
      title: "The evidence score is partly a measure of attention",
      detail:
        `Publication count alone reaches ROC-AUC ${r3(m1.comparators.publicationCountAlone)}, against ` +
        `${r3(m1.heldOutPerformance.rocAuc)} for the full model, and that gain does not survive disease-level ` +
        "resampling for PR-AUC. So a high evidence score partly means a well-studied target, which is in " +
        "tension with looking for neglected ones.",
      source: "benchmark/docking/results/task4_attention_control.json",
    },
    {
      id: "prior-art",
      title: "The understudied-target idea is not original to TargetForge",
      detail:
        "The NIH Common Fund's Illuminating the Druggable Genome programme and its Pharos portal already " +
        "classify targets by development level, and this repository reimplements that classification. What is " +
        "added here is India disease-burden weighting and an evidence model with measured held-out performance.",
      source: "https://pharos.nih.gov/",
    },
    {
      id: "burden-not-gbd-india",
      title: "Burden is WHO national data, not the ICMR/PHFI/IHME state-level series",
      detail:
        "The India State-Level Disease Burden Initiative output is published as a PDF of typeset tables and the " +
        "IHME GBD Results Tool has no open bulk endpoint, so WHO Global Health Estimates national DALYs are " +
        "used instead. These will not match published GBD India figures and carry no state-level detail.",
      source: "benchmark/burden/india_disease_burden.json",
    },
    {
      id: "burden-mapping-partial",
      title: "Most disease burden is unmapped",
      detail:
        "WHO GHE cause labels are not ontology terms, and a mapping is accepted only on an exact label match " +
        `to an EFO or MONDO disease. ${mapping ? mapping.coverage.n_mapped : "Some"} of ` +
        `${mapping ? mapping.coverage.n_attempted : "many"} non-aggregate causes are mapped; unmapped diseases ` +
        "show burden as unavailable.",
      source: "benchmark/burden/ghe_to_efo_mapping.json",
    },
    {
      id: "temporal-extrapolation",
      title: "The model was fitted on 2021 data and is being applied to today's",
      detail:
        `The evidence model was fitted on Open Targets ${task4.historical_release} and validated against ` +
        `outcomes to ${task4.current_release}. Scoring current data assumes the relationship has not moved ` +
        "since, which has not been tested.",
      source: "benchmark/docking/results/task4_attention_control.json",
    },
    {
      id: "no-commercial-axis",
      title: "There is no market or commercial term, deliberately",
      detail:
        "Burden is DALYs. No per-capita income, market size, willingness-to-pay or other commercial proxy " +
        "enters the ranking at any point.",
      source: null,
    },
  ];

  return {
    schemaVersion: 1,
    description:
      "Generated by scripts/build-screen-assets.mjs from committed benchmark artifacts. Do not edit: every " +
      "figure here is read from a benchmark file, and the first entry is first on purpose.",
    firstEntryIsAxisMismatch: true,
    /**
     * Diseases the committed labelling marks non-cancer, so the page can warn
     * inline when a run falls outside the range the evidence model was
     * validated on. Carried here rather than imported separately because
     * benchmark/ is outside the tree the bundler can reach.
     */
    nonCancerDiseaseIds: (cancerLabels?.diseases || [])
      .filter((d) => d.stratum === "non_cancer" && d.disease_id_2021)
      .map((d) => d.disease_id_2021),
    cancerLabelsSource: "benchmark/docking/data/disease_cancer_labels.json",
    /**
     * Diseases the committed labelling marks as cancers, so a chip can say
     * "oncology-validated" for a panel disease without inferring it.
     */
    cancerDiseaseIds: (cancerLabels?.diseases || [])
      .filter((d) => d.stratum === "cancer" && d.disease_id_2021)
      .map((d) => d.disease_id_2021),
    /**
     * India DALY burden keyed by EFO/MONDO id, so a selected disease can show
     * its burden before a run. Only mapped diseases are present: a disease
     * absent from this object has UNKNOWN burden and must render as
     * unavailable, never as zero.
     */
    burdenByDisease: Object.fromEntries(
      Object.entries(burdenAsset?.byDisease || {}).map(([id, b]) => [
        id,
        { dalyThousands: b.dalyThousands, gheLabel: b.gheLabel },
      ])
    ),
    burdenReferenceYear: burdenAsset?.referenceYear ?? null,
    burdenCountry: burdenAsset?.country ?? null,
    /** Structured counts, so the UI never has to parse the prose above. */
    validationPanel: {
      cancerDiseases: cancer.n_diseases_with_cohort2_data,
      nonCancerDiseases: nonCancer.n_diseases_with_cohort2_data,
      contributingDiseases: contributing,
      nonCancerRocAucPubCountOnly: r3(nonCancer.models.M0.roc_auc),
      nonCancerRocAucEvidenceModel: r3(nonCancer.models.M1.roc_auc),
      source: "benchmark/docking/results/task7_cancer_stratification.json",
    },
    limitations: list,
  };
}

function writeIfChanged(file, textOrObj, { check }) {
  const text =
    typeof textOrObj === "string" ? textOrObj : `${JSON.stringify(textOrObj, null, 2)}\n`;
  const rel = path.relative(repoRoot, file);

  // A .gz target is compared on its decompressed contents, since gzip output
  // is not byte-stable across zlib versions and would otherwise look stale.
  if (file.endsWith(".gz")) {
    let existingText = null;
    if (fs.existsSync(file)) {
      try {
        existingText = zlib.gunzipSync(fs.readFileSync(file)).toString("utf8");
      } catch {
        existingText = null;
      }
    }
    const same = existingText !== null && existingText.replace(/\r\n/g, "\n") === text;
    if (check) {
      if (same) {
        process.stderr.write(`[screen-assets] current: ${rel}\n`);
        return true;
      }
      process.stderr.write(
        `[screen-assets] STALE: ${rel} does not match its benchmark source. ` +
          "Run: npm run build:screen-assets\n"
      );
      return false;
    }
    if (same) {
      process.stderr.write(`[screen-assets] already current: ${rel}\n`);
      return true;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, zlib.gzipSync(Buffer.from(text, "utf8"), { level: 9 }));
    process.stderr.write(`[screen-assets] wrote ${rel}\n`);
    return true;
  }

  const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  const current = existing !== null && existing.replace(/\r\n/g, "\n") === text;
  if (check) {
    if (!current) {
      process.stderr.write(
        `[screen-assets] STALE: ${rel} does not match its benchmark source. ` +
          "Run: npm run build:screen-assets\n"
      );
      return false;
    }
    process.stderr.write(`[screen-assets] current: ${rel}\n`);
    return true;
  }
  if (current) {
    process.stderr.write(`[screen-assets] already current: ${rel}\n`);
    return true;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  process.stderr.write(`[screen-assets] wrote ${rel}\n`);
  return true;
}

function main() {
  const check = process.argv.includes("--check");

  const task4 = readJson(TASK4);
  const task7 = readJson(TASK7);
  // buildLimitations renders two Task 8 figures to users and must read them
  // rather than carry literals.
  const task8 = readJson(TASK8);
  const m1 = buildM1(task4, task7);
  let ok = writeIfChanged(OUT_M1, m1, { check });
  ok = writeIfChanged(OUT_SIMPLEX, buildSimplex(readJson(TASK3)), { check }) && ok;

  // Only built when Task 10 actually recommended a fitted model.
  if (fs.existsSync(TASK10)) {
    ok = writeIfChanged(OUT_REPURPOSING, buildRepurposing(readJson(TASK10), task7), { check }) && ok;
  } else {
    process.stderr.write(
      "[screen-assets] task10 result absent; skipping fitted-repurposing-weights.json " +
        "(run benchmark/docking/scripts/repurposing_validation.mjs)\n"
    );
  }

  const burdenPresent = fs.existsSync(BURDEN) && fs.existsSync(MAPPING);
  // Built before the limitations list so the client copy can carry the burden
  // lookup; written below as the server asset.
  const burdenAsset = burdenPresent ? buildBurden(readJson(BURDEN), readJson(MAPPING)) : null;
  ok =
    writeIfChanged(
      OUT_LIMITATIONS,
      buildLimitations({
        m1,
        task7,
        task4,
        task8,
        burden: burdenPresent ? readJson(BURDEN) : null,
        mapping: burdenPresent ? readJson(MAPPING) : null,
        cancerLabels: fs.existsSync(CANCER_LABELS) ? readJson(CANCER_LABELS) : null,
        burdenAsset,
      }),
      { check }
    ) && ok;
  ok =
    writeIfChanged(
      OUT_LIMITATIONS_SERVER,
      buildLimitations({
        m1,
        task7,
        task4,
        task8,
        burden: burdenPresent ? readJson(BURDEN) : null,
        mapping: burdenPresent ? readJson(MAPPING) : null,
        cancerLabels: fs.existsSync(CANCER_LABELS) ? readJson(CANCER_LABELS) : null,
        burdenAsset,
      }),
      { check }
    ) && ok;

  // The interface only claims what fusion did if the benchmark result is present.
  if (
    fs.existsSync(TASK16_RANKING) &&
    fs.existsSync(TASK18_RANKING) &&
    fs.existsSync(TASK19_LIBRARY)
  ) {
    ok =
      writeIfChanged(
        OUT_COMPOUND_RANKING,
        buildCompoundRanking(
          readJson(TASK16_RANKING),
          readJson(TASK18_RANKING),
          readJson(TASK19_LIBRARY)
        ),
        { check }
      ) && ok;
  } else {
    process.stderr.write(
      "[screen-assets] task16 compound-ranking result absent; skipping " +
        "compoundRanking.generated.json (run task15_compound_ranking.mjs against " +
        "data/task16_expanded_benchmark.json)\n"
    );
  }

  // The fragment library's interface copy may only claim what Task 20 measured.
  if (fs.existsSync(TASK20_FRAGMENTS)) {
    ok =
      writeIfChanged(
        OUT_FRAGMENT_EVIDENCE,
        buildFragmentEvidence(
          readJson(TASK20_FRAGMENTS),
          fs.existsSync(TASK22_FRAGMENTS) ? readJson(TASK22_FRAGMENTS) : null
        ),
        { check }
      ) && ok;
  } else {
    process.stderr.write(
      "[screen-assets] task20 fragment result absent; skipping " +
        "fragmentEvidence.generated.json (run task20_fragment_similarity.mjs)\n"
    );
  }

  // The burden files are optional at this stage: the screen degrades to
  // "burden unavailable" without them rather than failing to build.
  if (burdenAsset) {
    ok = writeIfChanged(OUT_BURDEN, burdenAsset, { check }) && ok;
  } else {
    process.stderr.write(
      "[screen-assets] burden sources absent; skipping india-burden.json " +
        "(run benchmark/burden/scripts/build_india_burden.mjs to produce them)\n"
    );
  }

  if (fs.existsSync(FEATURES)) {
    const featureTable = JSON.parse(zlib.gunzipSync(fs.readFileSync(FEATURES)).toString("utf8"));
    ok = writeIfChanged(OUT_EFFORT, buildEffort(featureTable, task8), { check }) && ok;
  } else {
    process.stderr.write(
      "[screen-assets] feature table absent; skipping pre2021-effort.json " +
        "(run benchmark/docking/scripts/build_target_features.mjs)\n"
    );
  }

  if (check && !ok) process.exitCode = 1;
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) main();
