/**
 * Unit tests for enrichment metric helpers (server/benchmark/metrics.js & benchmark/docking/lib/metrics.py)
 * and Task 1 four-ranker baseline evaluation artifacts.
 */
import fs from "fs";
import path from "path";
import {
  rocAuc,
  bootstrapAucCi,
  prAuc,
  bootstrapPrAucCi,
  enrichmentFactor,
  bedroc,
  evaluateRankerMetrics,
} from "../../server/benchmark/metrics";

describe("benchmark metrics", () => {
  it("computes perfect ROC-AUC", () => {
    expect(rocAuc([1, 1, 0, 0], [2, 1, 0, -1])).toBe(1);
  });

  it("computes worst-case ROC-AUC (0.0) and tied ROC-AUC (0.5)", () => {
    expect(rocAuc([1, 1, 0, 0], [-1, 0, 1, 2])).toBe(0);
    expect(rocAuc([1, 1, 0, 0], [5, 5, 5, 5])).toBe(0.5);
  });

  it("computes tie-aware PR-AUC and bootstrap PR-AUC CI", () => {
    expect(prAuc([1, 1, 0, 0], [4, 3, 2, 1])).toBeCloseTo(1.0, 8);
    const prevalence = 2 / 10;
    const labels = [1, 1, 0, 0, 0, 0, 0, 0, 0, 0];
    const tiedScores = Array(10).fill(5);
    expect(prAuc(labels, tiedScores)).toBeCloseTo(prevalence, 8);

    const ci = bootstrapPrAucCi(labels, [10, 8, 9, 7, 6, 5, 4, 3, 2, 1], {
      nBoot: 100,
      seed: 42,
    });
    expect(ci.prAuc).toBeGreaterThan(prevalence);
    expect(ci.ciLow).toBeLessThanOrEqual(ci.prAuc);
    expect(ci.ciHigh).toBeGreaterThanOrEqual(ci.prAuc);
  });

  it("returns null when only one class is present", () => {
    expect(rocAuc([1, 1], [1, 2])).toBeNull();
    expect(prAuc([1, 1], [1, 2])).toBeNull();
    expect(enrichmentFactor([1, 1], [1, 2], 0.01)).toBeNull();
    expect(bedroc([1, 1], [1, 2], 20)).toBeNull();
  });

  it("computes tie-aware EF@1% and EF@5% invariant to array order", () => {
    const labelsActFirst = [
      ...Array(10).fill(1),
      ...Array(90).fill(0),
    ];
    const labelsDecFirst = [
      ...Array(90).fill(0),
      ...Array(10).fill(1),
    ];
    const constantScores = Array(100).fill(42);

    // Under constant tied scores, expected enrichment must be 1.0 regardless of input order
    expect(enrichmentFactor(labelsActFirst, constantScores, 0.01)).toBeCloseTo(1.0, 6);
    expect(enrichmentFactor(labelsDecFirst, constantScores, 0.01)).toBeCloseTo(1.0, 6);
    expect(enrichmentFactor(labelsActFirst, constantScores, 0.05)).toBeCloseTo(1.0, 6);
    expect(enrichmentFactor(labelsDecFirst, constantScores, 0.05)).toBeCloseTo(1.0, 6);

    // Perfect ranking on 10 actives / 90 decoys -> max EF = 1 / (10/100) = 10.0 at 1% and 5%
    const perfectScores = labelsActFirst.map((y, idx) => (y ? 100 - idx : 50 - idx));
    expect(enrichmentFactor(labelsActFirst, perfectScores, 0.01)).toBeCloseTo(10.0, 6);
    expect(enrichmentFactor(labelsActFirst, perfectScores, 0.05)).toBeCloseTo(10.0, 6);
  });

  it("computes BEDROC(alpha=20) with 1.0 for perfect ranking and 0.0 for inverted ranking", () => {
    const labels = [...Array(5).fill(1), ...Array(95).fill(0)];
    const perfectScores = labels.map((_, i) => 100 - i);
    const worstScores = labels.map((_, i) => i);

    expect(bedroc(labels, perfectScores, 20)).toBeCloseTo(1.0, 8);
    expect(bedroc(labels, worstScores, 20)).toBeCloseTo(0.0, 8);

    // Constant tied scores are order-invariant
    const labelsRev = [...labels].reverse();
    const tiedScores = Array(100).fill(10);
    expect(bedroc(labels, tiedScores, 20)).toBeCloseTo(bedroc(labelsRev, tiedScores, 20), 8);
  });

  it("computes bootstrap CI and full metric bundle deterministically", () => {
    const labels = [1, 1, 1, 0, 0, 0, 0, 0, 0, 0];
    const scores = [9, 8, 2, 7, 6, 5, 4, 3, 1, 0];
    const bundle = evaluateRankerMetrics(labels, scores, { nBoot: 200, seed: 42, alpha: 20 });
    const ciOnly = bootstrapAucCi(labels, scores, { nBoot: 200, seed: 42 });
    expect(bundle.roc_auc).toBeCloseTo(ciOnly.auc, 8);
    expect(bundle.roc_auc).toBeGreaterThan(0.5);
    expect(bundle.ci_low).toBeLessThanOrEqual(bundle.roc_auc);
    expect(bundle.ci_high).toBeGreaterThanOrEqual(bundle.roc_auc);
    expect(bundle.ef_1pct).toBeGreaterThan(0);
    expect(bundle.ef_5pct).toBeGreaterThan(0);
    expect(bundle.bedroc_20).toBeGreaterThan(0);
    expect(bundle.bedroc_20).toBeLessThanOrEqual(1);
  });

  it("validates committed Task 1 four-ranker baseline results", () => {
    const jsonPath = path.resolve(
      __dirname,
      "../../benchmark/docking/results/task1_four_rankers.json"
    );
    expect(fs.existsSync(jsonPath)).toBe(true);
    const report = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    expect(report.n_targets_total).toBe(15);
    expect(report.n_targets_passing_sanity).toBe(3);
    expect(report.heuristic_v2_beats_tanimoto_cocrystal).toBe(false);
    expect(report.heuristic_v2_beats_druglikeness_only_without_cocrystal).toBe(false);

    const requiredRankers = [
      "random",
      "druglikeness_only",
      "tanimoto_cocrystal",
      "heuristic_v2",
    ];
    for (const rk of requiredRankers) {
      const m = report.summary_sanity_passing_targets[rk];
      expect(typeof m.roc_auc).toBe("number");
      expect(typeof m.ci_low).toBe("number");
      expect(typeof m.ci_high).toBe("number");
      expect(typeof m.ef_1pct).toBe("number");
      expect(typeof m.ef_5pct).toBe("number");
      expect(typeof m.bedroc_20).toBe("number");
    }
  });

  it("validates committed Task 2 scaffold-split & property-matched decoy benchmark (>=10/15 passing sanity + AVE bias)", () => {
    const jsonPath = path.resolve(
      __dirname,
      "../../benchmark/docking/results/task2_four_rankers.json"
    );
    expect(fs.existsSync(jsonPath)).toBe(true);
    const report = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    expect(report.n_targets_total).toBe(15);
    expect(report.n_targets_passing_sanity).toBeGreaterThanOrEqual(10);
    expect(report.split_method).toBe("bemis_murcko_scaffold_split");
    expect(report.heuristic_v2_beats_tanimoto_cocrystal).toBe(false);
    expect(Array.isArray(report.ave_before_after)).toBe(true);
    expect(report.ave_before_after.length).toBe(15);

    for (const row of report.ave_before_after) {
      expect(typeof row.before.ave_bias).toBe("number");
      expect(typeof row.after.ave_bias).toBe("number");
      // Zero shared Bemis-Murcko scaffolds across train and test after scaffold splitting
      expect(row.after.shared_scaffolds_train_test).toBe(0);
      // Strict Tanimoto ceiling <= 0.35 between all test decoys and target actives
      expect(row.after.max_test_decoy_to_active_tanimoto).toBeLessThanOrEqual(0.35);
    }
  });

  it("validates committed Task 3 retrospective Novelty Score validation (Open Targets 21.04 -> 26.09)", () => {
    const jsonPath = path.resolve(
      __dirname,
      "../../benchmark/docking/results/task3_novelty_validation.json"
    );
    expect(fs.existsSync(jsonPath)).toBe(true);
    const report = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    expect(report.historical_release).toContain("21.04");
    expect(report.current_release).toContain("26.09");
    expect(report.n_train_diseases).toBe(151);
    expect(report.n_test_diseases).toBe(148);
    expect(report.handset_beats_drug_count_cohort1).toBe(false);
    expect(report.handset_beats_pub_count_cohort1).toBe(false);
    expect(report.handset_beats_fitted_weights_cohort1).toBe(false);
    expect(report.handset_beats_fitted_weights_cohort2).toBe(false);

    const requiredMethods = [
      "novelty_v1_hyperbolic",
      "novelty_v2_current",
      "biology_signal_handset",
      "baseline_genetic_only",
      "baseline_drug_count",
      "baseline_publication_count",
      "fitted_biology_simplex",
      "fitted_logistic_full",
    ];
    const c1Test = report.cohort1_disease_undrugged.held_out_test.predictors;
    const c2Test = report.cohort2_globally_undrugged_first_in_class.held_out_test.predictors;
    for (const mk of requiredMethods) {
      expect(typeof c1Test[mk].roc_auc).toBe("number");
      expect(typeof c1Test[mk].pr_auc).toBe("number");
      expect(typeof c2Test[mk].roc_auc).toBe("number");
      expect(typeof c2Test[mk].pr_auc).toBe("number");
    }
  });
});
