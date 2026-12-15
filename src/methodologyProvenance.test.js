/**
 * Acceptance test for the methodology validation section: every figure quoted
 * on the public page must trace to a generated file under benchmark/.
 *
 * The page previously said the docking engine "failed redocking on every
 * target tested" while RESULTS.md reported 10/11 passing for the Vina path.
 * Both were true of different engines and the page did not say which, so a
 * reader could not reconcile them. This test fails if the page and the
 * benchmark artifacts drift apart again.
 */
import fs from "fs";
import path from "path";
import React from "react";
import { act } from "react-dom/test-utils";
import ReactDOM from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import {
  MEASURED,
  NEGLECT_SCREEN_COPY,
  SCORE_CHIPS,
  SITE_COPY,
  TARGET_DISCOVERY_COPY,
  VALIDATION_COMMIT_SHORT,
  VALIDATION_SECTIONS,
  VALIDATION_SOURCES,
} from "./shared/validationCopy";
import { VINA_MEASURED } from "./shared/dockingStatus";
import MethodologyPage from "./MethodologyPage";

const repoRoot = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(repoRoot, p), "utf8");

const page = read("src/MethodologyPage.jsx");

/**
 * The rendered methodology page, as text.
 *
 * The figures on this page used to be literal text in the JSX, so grepping
 * the source was enough to check them. They now interpolate from MEASURED and
 * VINA_MEASURED, which is the point of the content sweep: a figure exists once
 * and every surface renders it. Checking the source would therefore pass
 * vacuously on an interpolation that resolves to undefined, so every figure
 * assertion below reads the DOM instead. `page` is still used, but only for
 * what must be ABSENT from the source.
 */
global.IS_REACT_ACT_ENVIRONMENT = true;

const PAGE_TEXT = (() => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = ReactDOM.createRoot(container);
  // MemoryRouter because SeoIntroLinks renders react-router <Link>s.
  act(() => {
    root.render(
      React.createElement(MemoryRouter, null, React.createElement(MethodologyPage))
    );
  });
  const text = container.textContent || "";
  act(() => root.unmount());
  container.remove();
  return text;
})();
const results = read("benchmark/docking/RESULTS.md");
const task1 = read("benchmark/docking/TASK1_BASELINES.md");
const task2 = read("benchmark/docking/TASK2_DECOY_BENCHMARK.md");
const validationCopy = read("src/shared/validationCopy.js");
const validationPage = read("src/ValidationPage.jsx");
const discoveryPage = read("src/TargetDiscoveryPage.jsx");
const task3 = JSON.parse(read("benchmark/docking/results/task3_novelty_validation.json"));
const task4 = JSON.parse(read("benchmark/docking/results/task4_attention_control.json"));
const task8 = JSON.parse(read("benchmark/docking/results/task8_tractability.json"));
const task7 = JSON.parse(read("benchmark/docking/results/task7_cancer_stratification.json"));
const task10 = JSON.parse(read("benchmark/docking/results/task10_repurposing_validation.json"));
const fittedAsset = JSON.parse(read("server/data/novelty/fitted-simplex-weights.json"));

/**
 * Every committed benchmark artifact, concatenated, for traceability checks.
 *
 * The task write-ups are included alongside the JSON: some figures are only
 * stated in the markdown (the Open Targets tractability join rate, 72.8%, is
 * derived in TASK8 and not emitted as a field), and a figure stated only in a
 * committed write-up still traces.
 */
const ARTIFACT_TEXT =
  results +
  task1 +
  task2 +
  read("benchmark/docking/TASK3_NOVELTY_VALIDATION.md") +
  read("benchmark/docking/TASK4_ATTENTION_CONTROL.md") +
  read("benchmark/docking/TASK7_CANCER_STRATIFICATION.md") +
  read("benchmark/docking/TASK8_TRACTABILITY.md") +
  read("benchmark/docking/TASK9_NEGLECT_SCREEN.md") +
  read("benchmark/docking/TASK10_REPURPOSING.md") +
  JSON.stringify(task3) +
  JSON.stringify(task4) +
  JSON.stringify(task7) +
  JSON.stringify(task8) +
  JSON.stringify(task10);

/** Every metric-looking number a user can read, across the validation copy. */
const COPY_NUMBERS = (validationCopy.match(/\b0\.\d{3}\b/g) || []).map(Number);
const approved25 = JSON.parse(read("benchmark/docking/results/approved_25.json"));
const enrichment = JSON.parse(read("benchmark/docking/results/enrichment.json"));

describe("methodology page separates the two docking engines", () => {
  test("no longer claims blanket failure without naming the engine", () => {
    expect(page).not.toContain("failed redocking on every target tested");
  });

  test("names both engines and their different outcomes", () => {
    expect(page).toMatch(/in-browser empirical engine/i);
    expect(page).toMatch(/autodock vina/i);
    // The in-browser engine fails; the Vina path passes 10/11.
    expect(page).toMatch(/10 of 11 targets pass/i);
  });

  test("keeps the known ADRB2 failure visible with its reason", () => {
    expect(page).toMatch(/ADRB2/);
    expect(page).toMatch(/3SN6/);
    expect(page).toMatch(/fusion construct/i);
  });
});

describe("every quoted figure traces to a benchmark artifact", () => {
  test("redocking panel result matches RESULTS.md", () => {
    expect(results).toMatch(/10\/11 \(91%\)/);
    expect(page).toMatch(/10 of 11 targets pass \(91%\)/i);
  });

  test("pair reliability matches RESULTS.md", () => {
    expect(results).toMatch(/Reliable: 15\/25/);
    expect(page).toMatch(/15 of 25/i);
  });

  test("Spearman rho and its confidence interval match approved_25.json", () => {
    const rho = approved25.spearman_vina_vs_pchembl.rho;
    expect(rho).toBeCloseTo(-0.291, 3);
    // Via VINA_MEASURED, so this page and the docking copy cannot diverge.
    expect(VINA_MEASURED.potencySpearman).toBe("−0.291");
    expect(VINA_MEASURED.potencySpearmanCi).toBe("−0.681 to 0.478");
    expect(PAGE_TEXT).toContain("−0.291");
    // The interval spans zero; the page must not imply a reliable correlation.
    expect(PAGE_TEXT).toContain("−0.681 to 0.478");
    expect(PAGE_TEXT).toMatch(/spans zero/i);
  });

  test("per-target enrichment figures match enrichment.json", () => {
    const byTarget = {};
    for (const r of enrichment.targets || []) byTarget[String(r.target_id).toLowerCase()] = r;

    // Guard: if the artifact shape changes, fail loudly rather than pass vacuously.
    expect(Object.keys(byTarget).length).toBeGreaterThanOrEqual(3);

    // Each ROC-AUC, CI bound and EF@1% quoted on the page is read back from the
    // artifact and matched against the page text, so the two cannot drift.
    const expectations = [
      { id: "egfr", auc: "0.636", lo: "0.459", hi: "0.791", ef: "0.00", actives: 15, decoys: 50 },
      { id: "jak2", auc: "0.744", lo: "0.589", hi: "0.870", ef: "3.50", actives: 16, decoys: 40 },
      { id: "pde5a", auc: "0.800", lo: "0.668", hi: "0.911", ef: "0.00", actives: 18, decoys: 38 },
    ];

    for (const e of expectations) {
      const row = byTarget[e.id];
      expect(row).toBeDefined();
      expect(row.roc_auc).toBeCloseTo(Number(e.auc), 2);
      expect(row.roc_auc_ci_95[0]).toBeCloseTo(Number(e.lo), 2);
      expect(row.roc_auc_ci_95[1]).toBeCloseTo(Number(e.hi), 2);
      expect(row.ef1pct).toBeCloseTo(Number(e.ef), 2);
      expect(row.n_test_actives).toBe(e.actives);
      expect(row.n_test_decoys).toBe(e.decoys);
      // ...the shared constant carries them...
      const shared = VINA_MEASURED.enrichment.find(
        (x) => x.target.toLowerCase() === e.id
      );
      expect(shared).toBeDefined();
      expect(shared.roc).toBe(e.auc);
      expect(shared.ci).toBe(`${e.lo}–${e.hi}`);
      expect(shared.ef1).toBe(e.ef);
      expect(shared.actives).toBe(String(e.actives));
      expect(shared.decoys).toBe(String(e.decoys));
      // ...and the rendered page shows them.
      expect(PAGE_TEXT).toContain(e.auc);
      expect(PAGE_TEXT.toUpperCase()).toContain(e.id.toUpperCase());
    }

    // Two of the three targets show no early enrichment; the page states that.
    expect(PAGE_TEXT).toMatch(/EF@1% 0\.00/);
    expect(PAGE_TEXT).toMatch(/EF@1% 3\.50/);
    expect(PAGE_TEXT).toMatch(/no early enrichment/i);
  });

  test("the triage baseline finding quotes Task 2, not the superseded Task 1", () => {
    expect(task1).toMatch(/DOES NOT beat/);
    // Task 2 sanity-passing figures, matching /validation.
    expect(PAGE_TEXT).toMatch(/0\.523/);
    expect(PAGE_TEXT).toMatch(/0\.662/);
    expect(PAGE_TEXT).toMatch(/TASK2_DECOY_BENCHMARK/);
    expect(PAGE_TEXT).toMatch(/superseded/i);
  });

  test("no page quotes a figure from the superseded Task 1 benchmark", () => {
    // These are Task 1 weak-binder numbers. That benchmark had only 3 of 15
    // targets passing decoy sanity checks, and quoting it on the methodology
    // page while /validation quoted Task 2 is exactly how the two pages came
    // to state different values for the same quantity.
    // 0.407 was on this list and has been taken off it, which is a weakening
    // of the guard and so is argued for rather than just done: on the
    // 300-disease panel Task 4 measures the literature feature's R-squared
    // against publication count at 0.407, and the attention-control section
    // quotes it. Two different quantities now round to the same three
    // decimals, so a blanket ban on the string would ban a figure that does
    // trace. The check below keeps the ban and adds the one exception, pinned
    // to the section and the artifact value it comes from, so a Task 1 number
    // reappearing elsewhere is still caught.
    const SUPERSEDED = ["0.583", "0.777", "0.684"];
    const validationBodies = VALIDATION_SECTIONS.map((x) => x.body).join(" ");
    const offenders = [];
    for (const v of SUPERSEDED) {
      if (page.includes(v)) offenders.push(`methodology: ${v}`);
      if (validationBodies.includes(v)) offenders.push(`validation: ${v}`);
    }
    expect(offenders).toEqual([]);

    const litR2 = task4.residualised.find((r) => r.feature === "literature")
      .regression_on_log1p_pub_count.r2;
    expect(Number(litR2.toFixed(3))).toBe(0.407);
    const attention = VALIDATION_SECTIONS.find((x) => x.id === "attention-control");
    for (const other of VALIDATION_SECTIONS.filter((x) => x.id !== "attention-control")) {
      expect(other.body).not.toContain("0.407");
    }
    expect(attention.body).toContain("(R² 0.407)");
  });

  test("provenance names the commit and the generation dates", () => {
    expect(page).toMatch(/2026-10-13/);
    expect(page).toMatch(/2026-11-16/);
    expect(page).toMatch(/83655b4/);
  });
});

describe("/validation page figures trace to committed artifacts", () => {
  const c2 = task3.cohort2_globally_undrugged_first_in_class.held_out_test;
  const c1 = task3.cohort1_disease_undrugged.held_out_test;
  const round3 = (x) => Number(Number(x).toFixed(3));

  test("target score figures match the Task 3 run", () => {
    expect(round3(c2.predictors.novelty_v2_current.roc_auc)).toBe(0.61);
    expect(round3(c2.predictors.novelty_v2_current.pr_auc)).toBe(0.033);
    expect(round3(c2.predictors.fitted_biology_simplex.roc_auc)).toBe(0.675);
    expect(round3(c2.predictors.fitted_biology_simplex.pr_auc)).toBe(0.051);
    expect(round3(c2.predictors.baseline_publication_count.roc_auc)).toBe(0.666);
    expect(round3(c2.predictors.baseline_publication_count.pr_auc)).toBe(0.053);
    // Genetic association alone reads 0.485 on this cohort. It was 0.500 and
    // is still chance; the point the copy makes does not depend on which side
    // of 0.5 it lands, and it is quoted as measured rather than rounded to the
    // tidier value.
    expect(round3(c2.predictors.baseline_genetic_only.roc_auc)).toBe(0.485);
    expect(c2.n_total).toBe(222191);
    expect(c2.n_positives).toBe(5153);
    // and the same figures appear in the copy shown to users
    for (const n of ["0.610", "0.033", "0.675", "0.051", "0.666", "0.053", "0.485", "222,191", "5,153", "2.3%"]) {
      expect(validationCopy).toContain(n);
    }
  });

  test("the removed formula is reported with its below-chance figures", () => {
    expect(round3(c1.predictors.novelty_v1_hyperbolic.roc_auc)).toBe(0.337);
    expect(round3(c1.predictors.baseline_inv_drug_count.roc_auc)).toBe(0.106);
    expect(validationCopy).toContain("0.337");
    expect(validationCopy).toContain("0.106");
    expect(validationCopy).toMatch(/below chance/i);
    expect(validationCopy).toMatch(/has been removed/i);
  });

  test("compound triage figures match the Task 2 benchmark", () => {
    for (const n of ["0.662", "0.523", "0.482", "0.520", "0.617", "0.099", "14/15"]) {
      expect(task2).toContain(n);
      expect(validationCopy).toContain(n);
    }
    expect(validationCopy).toMatch(/drug-likeness and liability filter/i);
    expect(validationCopy).toMatch(/does not predict/i);
  });

  test("docking figures match RESULTS.md", () => {
    expect(results).toMatch(/10\/11/);
    expect(results).toMatch(/Reliable: 15\/25/);
    for (const n of ["10/11", "15/25", "0.636", "0.744", "0.800", "−0.291", "−0.681 to 0.478"]) {
      expect(validationCopy).toContain(n);
    }
  });

  test("every three-decimal figure in the copy appears in a benchmark file", () => {
    const artifacts = ARTIFACT_TEXT;
    const unmatched = [];
    for (const n of new Set(COPY_NUMBERS)) {
      const asText = n.toFixed(3);
      // A figure counts as traced if it appears verbatim, or if any artifact
      // value rounds to it at three decimals.
      if (artifacts.includes(asText)) continue;
      const rounds = (ARTIFACT_TEXT.match(/\d+\.\d{3,}/g) || []).some(
        (v) => Number(Number(v).toFixed(3)) === n
      );
      if (!rounds) unmatched.push(asText);
    }
    expect(unmatched).toEqual([]);
  });

  test("the page names its generating commit and source files", () => {
    expect(validationPage).toMatch(/VALIDATION_COMMIT_SHORT/);
    expect(validationCopy).toMatch(/benchmark\/docking\/results\/task3_novelty_validation\.json/);
    expect(validationCopy).toMatch(/benchmark\/docking\/TASK2_DECOY_BENCHMARK\.md/);
    expect(VALIDATION_COMMIT_SHORT).toMatch(/^[0-9a-f]{7}$/);
  });
});

describe("Target Discovery chips quote the validated figures", () => {
  test("each chip carries its held-out metric", () => {
    // Scoped to both cohorts, and named for the direction it actually runs in.
    expect(SCORE_CHIPS.understudy).toMatch(
      /Evidence strength score — held-out ROC-AUC 0[.]610 on targets with no existing drug, 0[.]533 across all targets [(]PR-AUC 0[.]033 [/] 0[.]024[)]/
    );
    expect(SCORE_CHIPS.understudy).toMatch(/not a novelty score/);
    expect(SCORE_CHIPS.progression).toMatch(/Progression score — held-out ROC-AUC 0\.675 \(PR-AUC 0\.051\), precision@25 0\.36/);
    expect(SCORE_CHIPS.publications).toMatch(/Publication count — held-out ROC-AUC 0\.666 \(PR-AUC 0\.053\)/);
    // The chips interpolate from MEASURED now instead of carrying literals,
    // which is what these regexes really guard: that the rendered string still
    // reads as a sentence with the right figures in it.
    expect(SCORE_CHIPS.understudy).toContain("148 held-out diseases");
    expect(SCORE_CHIPS.progression).toContain("151 training diseases");
  });

  test("precision@25 on the chip matches the artifact", () => {
    const fitted = task3.cohort2_globally_undrugged_first_in_class.held_out_test.predictors.fitted_biology_simplex;
    expect(Number(fitted.precision_at_25.toFixed(2))).toBe(0.36);
    // 0.36 of 25 is 9, so the chip says 9 where it used to say 3 at 0.12.
    expect(SCORE_CHIPS.progression).toMatch(/about 9 true positives/);
  });

  test("the table renders the chips and links them to /validation", () => {
    expect(discoveryPage).toMatch(/SCORE_CHIPS\.understudy/);
    expect(discoveryPage).toMatch(/SCORE_CHIPS\.progression/);
    expect(discoveryPage).toMatch(/SCORE_CHIPS\.publications/);
    expect(discoveryPage).toMatch(/href="\/validation"/);
  });

  test("out-of-scope progression shows an em dash with the cohort reason", () => {
    expect(discoveryPage).toMatch(/already has an approved or clinical-stage drug, outside the validated cohort/);
  });

  test("the shipped weights match the committed fitted weights", () => {
    const fromReport = task3.weights_comparison.fitted_simplex_cohort2;
    expect(fittedAsset.weights).toEqual(fromReport);
  });
});

describe("heuristic-v2 is not described as predicting activity", () => {
  const uiFiles = [
    "src/HandoffStations.jsx",
    "src/HomepageIntro.jsx",
    "src/Layout.jsx",
    "src/LibraryScreenPanel.jsx",
  ];

  test("no UI file calls it a triage score or a prioritisation", () => {
    for (const f of uiFiles) {
      const text = read(f);
      expect(text).not.toMatch(/triage score/i);
      expect(text).not.toMatch(/AI prioriti[sz]ation/i);
    }
  });

  test("it is labelled a drug-likeness and liability filter where described", () => {
    expect(read("src/HandoffStations.jsx")).toMatch(/drug-likeness and liability filter/i);
    expect(read("src/Layout.jsx")).toMatch(/drug-likeness and liability filter/i);
  });

  test("similarity is the ranking signal in code, not just in the copy", () => {
    const scorer = read("server/scoreCandidates.js");
    const sortBlock = scorer.slice(scorer.indexOf("scored.sort((a, b)"), scorer.indexOf("Competition ranking"));
    expect(sortBlock).toMatch(/haveSimilarity/);
    // similarity is consulted before the heuristic score
    expect(sortBlock.indexOf("simB !== simA")).toBeLessThan(sortBlock.indexOf("b.score !== a.score"));
  });
});

describe("Task 4 attention control figures trace to the committed run", () => {
  const h = task4.held_out;
  const paired = task4.paired_deltas.M1_vs_M0;
  const clustered = task4.clustered_deltas.M1_vs_M0;
  const section = VALIDATION_SECTIONS.find((s) => s.id === "attention-control");
  const round = (x, d = 3) => Number(Number(x).toFixed(d));

  test("the three nested models match the artifact", () => {
    expect(round(h.models.M0.roc_auc)).toBe(0.666);
    expect(round(h.models.M1.roc_auc)).toBe(0.682);
    expect(round(h.models.M2.roc_auc)).toBe(0.621);
    expect(round(h.models.M0.pr_auc)).toBe(0.053);
    expect(round(h.models.M1.pr_auc)).toBe(0.058);
    expect(round(h.models.M2.pr_auc)).toBe(0.037);
    for (const n of ["0.666", "0.682", "0.621", "0.053", "0.058", "0.037"]) {
      expect(section.body).toContain(n);
    }
  });

  test("biology alone now ranks below publication count, and the page says so", () => {
    // On the 22-disease panel M2 beat M0 and that ordering was quoted as the
    // biology carrying signal of its own. On 300 diseases it is reversed with
    // an interval clear of zero, so the page has to state the reversal rather
    // than quietly drop the earlier claim.
    const m2 = task4.clustered_deltas.M2_vs_M0.roc_auc;
    expect(h.models.M2.roc_auc).toBeLessThan(h.models.M0.roc_auc);
    expect(m2.includes_zero).toBe(false);
    expect(m2.median_delta).toBeLessThan(0);
    expect(round(m2.median_delta)).toBe(-0.045);
    expect(section.body).toContain("−0.045");
    expect(section.body).toMatch(/WORSE than counting papers/);
  });

  test("M0 reproduces the Task 3 publication-count baseline", () => {
    // Different script, same cohort and split: if these drift apart, one of the
    // two pipelines has changed and the comparison is no longer like for like.
    const task3Pub =
      task3.cohort2_globally_undrugged_first_in_class.held_out_test.predictors
        .baseline_publication_count.roc_auc;
    expect(round(h.models.M0.roc_auc)).toBe(round(task3Pub));
    expect(h.n_total).toBe(222191);
    expect(h.n_positives).toBe(5153);
  });

  test("the paired delta and its CI are committed, as the acceptance requires", () => {
    expect(round(paired.roc_auc.delta)).toBe(0.016);
    expect(round(paired.roc_auc.ci_low)).toBe(0.01);
    expect(round(paired.roc_auc.ci_high)).toBe(0.022);
    expect(round(paired.pr_auc.delta)).toBe(0.005);
    expect(round(paired.pr_auc.ci_low)).toBe(0.002);
    expect(round(paired.pr_auc.ci_high)).toBe(0.008);
    expect(paired.roc_auc.includes_zero).toBe(false);
  });

  test("the page reports the weaker clustered interval, not only the pair-level one", () => {
    // The stricter test must be on the page. On the 22-disease panel the
    // PR-AUC interval included zero and the page said so; on 300 it does not,
    // so what this guard enforces is that the clustered interval is quoted at
    // all, and that the resampling unit is independence groups rather than
    // diseases - overlapping held-out diseases are not independent clusters.
    expect(clustered.roc_auc.includes_zero).toBe(false);
    expect(clustered.pr_auc.includes_zero).toBe(false);
    expect(clustered.n_clusters).toBe(147);
    expect(clustered.resampling_unit).toMatch(/independence group/i);
    expect(section.body).toContain("0.005");
    expect(section.body).toContain("0.027");
    expect(section.body).toContain("147 independence groups");
  });

  test("the headline finding is governed by the conservative bootstrap", () => {
    const md = read("benchmark/docking/TASK4_ATTENTION_CONTROL.md");
    expect(task4.finding).toMatch(/ranking signal beyond attention/i);
    // On the 22-disease panel the finding had to say PR-AUC did not survive
    // disease resampling. On 300 it does, so what the finding must still do is
    // report the clustered interval alongside the pair-level one and state the
    // M2 result against itself rather than only the favourable comparison.
    expect(task4.finding).toMatch(/resampling whole diseases/i);
    expect(task4.finding).toMatch(/PR-AUC holds under disease resampling/i);
    expect(task4.finding).toMatch(/biology features ALONE/);
    expect(task4.finding).toMatch(/do not beat publication count/i);
    expect(md).toContain(task4.finding);
  });

  test("residualisation shows only literature is attention-driven", () => {
    const byKey = Object.fromEntries(task4.residualised.map((r) => [r.feature, r]));
    expect(round(byKey.literature.regression_on_log1p_pub_count.r2)).toBe(0.407);
    // The next largest is rna_expression; the copy names that value rather
    // than claiming a bound the data does not support.
    const others = Object.keys(byKey)
      .filter((k) => k !== "literature")
      .map((k) => byKey[k].regression_on_log1p_pub_count.r2);
    expect(Math.max(...others)).toBe(byKey.rna_expression.regression_on_log1p_pub_count.r2);
    expect(round(byKey.rna_expression.regression_on_log1p_pub_count.r2)).toBe(0.044);
    expect(Math.max(...others)).toBeLessThan(0.1);
    expect(section.body).toContain("RNA expression at 0.044");
    expect(round(byKey.somatic_mutation.held_out_roc_auc_residual)).toBe(0.683);
    expect(round(byKey.somatic_mutation.held_out_roc_auc_raw)).toBe(0.529);
    expect(section.body).toContain("0.407");
    expect(section.body).toContain("0.683");
  });

  test("nothing in the run is fitted on the held-out diseases", () => {
    expect(task4.n_train_diseases).toBe(151);
    expect(task4.n_test_diseases).toBe(148);
    expect(task4.historical_release).toMatch(/21\.04/);
    expect(task4.leakage_controls.join(" ")).toMatch(
      /fitted on the 151 training diseases/i
    );
  });
});

describe("Task 6 (Vina vs Tanimoto) is reported as unrun, not as a result", () => {
  const md = read("benchmark/docking/TASK6_VINA_VS_TANIMOTO.md");
  const resultPath = path.join(repoRoot, "benchmark/docking/results/task6_vina_vs_tanimoto.json");

  test("the status document says plainly that it has not run", () => {
    expect(md).toMatch(/Status: NOT RUN/);
    expect(md).toMatch(/contains no measurements/i);
  });

  test("it invents no figure of its own", () => {
    // It has produced no measurements, so every number in it must be one it
    // cites from an existing committed artifact. Checked by traceability rather
    // than an allowlist, so adding a cited figure cannot silently become
    // adding a fabricated one.
    const unmatched = [];
    for (const n of new Set(md.match(/\b0\.\d{3}\b/g) || [])) {
      if (ARTIFACT_TEXT.includes(n)) continue;
      const rounds = (ARTIFACT_TEXT.match(/\d+\.\d{3,}/g) || []).some(
        (v) => Number(Number(v).toFixed(3)) === Number(n)
      );
      if (!rounds) unmatched.push(n);
    }
    expect(unmatched).toEqual([]);
  });

  test("if a result file ever appears, the status document must stop saying NOT RUN", () => {
    // This is the guard: whoever runs the harness has to update the prose, and
    // the harness overwrites this file, so the two cannot disagree silently.
    if (fs.existsSync(resultPath)) {
      expect(md).not.toMatch(/Status: NOT RUN/);
    } else {
      expect(md).toMatch(/Status: NOT RUN/);
    }
  });

  test("Tanimoto remains the default ranker while the comparison is unmeasured", () => {
    expect(md).toMatch(/Tanimoto remains the default/i);
    const scorer = read("server/scoreCandidates.js");
    expect(scorer).toMatch(/haveSimilarity/);
  });

  test("it separates ranking from affinity prediction, in both doc and harness", () => {
    // A ranking win must not become evidence for affinity prediction: Vina
    // correlated with measured potency at Spearman -0.291 (CI -0.681 to 0.478).
    expect(md).toMatch(/Ranking is not affinity prediction/i);
    expect(md).toContain("−0.291");
    expect(md).toContain("−0.681 to 0.478");
    expect(md).toMatch(/must not be used to support each other/i);
    const py = read("benchmark/docking/scripts/run_vina_vs_tanimoto.py");
    expect(py).toMatch(/Ranking is not affinity prediction/i);
    expect(py).toMatch(/-0.291/);
  });

  test("promotion is gated on the target-level interval, not the pooled one", () => {
    const py = read("benchmark/docking/scripts/run_vina_vs_tanimoto.py");
    expect(py).toMatch(/per_target_mean_delta_roc_auc/);
    expect(py).toMatch(/resampling_unit": "target"|"resampling_unit": "target"/);
    // The gate reads the per-target interval.
    const gate = py.slice(py.indexOf("promote = ("), py.indexOf("if promote:"));
    expect(gate).toMatch(/per_target_mean_delta_roc_auc/);
    expect(gate).not.toMatch(/pooled_paired_delta/);
  });
  test("the harness refuses to write a result without its prerequisites", () => {
    const py = read("benchmark/docking/scripts/run_vina_vs_tanimoto.py");
    expect(py).toMatch(/def check_prerequisites/);
    expect(py).toMatch(/No result file was written/);
    expect(py).toMatch(/sys\.exit\(2\)/);
  });
});

describe("Task 8 tractability figures trace to the committed run", () => {
  const h = task8.held_out;
  const section = VALIDATION_SECTIONS.find((s) => s.id === "tractability-features");
  const round = (x, d = 3) => Number(Number(x).toFixed(d));

  test("the four models match the artifact", () => {
    expect(round(h.models.M0.roc_auc)).toBe(0.666);
    expect(round(h.models.M1.roc_auc)).toBe(0.682);
    expect(round(h.models.M3.roc_auc)).toBe(0.666);
    expect(round(h.models.M4.roc_auc)).toBe(0.666);
    expect(round(h.models.M3.pr_auc)).toBe(0.06);
    expect(round(h.models.M3.precision_at_25)).toBe(0.36);
    for (const n of ["0.666", "0.682", "0.060", "0.360"]) {
      expect(section.body).toContain(n);
    }
  });

  test("M3 and M4 are the same model, because the effort features are excluded", () => {
    // Not a coincidence worth glossing over: the five Open Targets tractability
    // features fall below the join gate on this panel, so "everything" and
    // "gene properties only" contain the same features. If they ever differ
    // again it means the effort features are back in, and the section's whole
    // argument changes with them.
    expect(h.models.M3.roc_auc).toBe(h.models.M4.roc_auc);
    expect(h.models.M3.pr_auc).toBe(h.models.M4.pr_auc);
    const effort = task8.join_rates.filter((j) => j.feature.startsWith("tract_"));
    expect(effort.length).toBeGreaterThan(0);
    for (const j of effort) {
      expect(j.included_in_model).toBe(false);
      expect(j.join_rate).toBeLessThan(task8.min_join_rate);
    }
    expect(section.body).toMatch(/now the same model/i);
  });

  test("M3 no longer beats M0, and the page says so rather than dropping it", () => {
    // This was +0.140 with an interval well clear of zero, on the 22-disease
    // panel where the effort features were in the model. With them excluded
    // the difference is zero to three decimals and the interval spans it.
    const d = task8.paired_deltas.M3_vs_M0.roc_auc;
    expect(round(d.delta)).toBe(0);
    expect(d.includes_zero).toBe(true);
    expect(task8.clustered_deltas.M3_vs_M0.roc_auc.includes_zero).toBe(true);
    expect(section.body).toContain("+0.000");
    expect(section.body).toContain("−0.008 to +0.009");
    expect(section.body).toMatch(/includes zero/i);
  });

  test("the gene-property features make it worse, and that is the headline", () => {
    // Stronger than the earlier null, and in the same direction: M4 keeps only
    // gene properties and is significantly WORSE than M1. "Add nothing" would
    // now be the generous reading rather than the measured one.
    const d = task8.paired_deltas.M4_vs_M1.roc_auc;
    expect(d.includes_zero).toBe(false);
    expect(d.delta).toBeLessThan(0);
    expect(round(d.delta)).toBe(-0.016);
    expect(task8.clustered_deltas.M3_vs_M1.roc_auc.includes_zero).toBe(false);
    expect(task8.finding).toMatch(
      /No public pre-2021 feature set tested here predicts clinical progression beyond attention/i
    );
    expect(section.body).toContain("−0.016");
    expect(section.body).toMatch(/make the ranking worse/i);
    expect(section.body).toMatch(/excludes zero/i);
  });

  test("compound count still carries the signal, below the gate", () => {
    // The feature did not stop working - it stopped being usable. Both facts
    // have to be on the page, because stating only the first would read as a
    // reason to lower the gate.
    expect(round(task8.solo_held_out_roc_auc.tract_sm_high_quality_compounds)).toBe(0.765);
    expect(round(task8.solo_held_out_roc_auc.pli)).toBe(0.601);
    // feature_kinds lists what entered the model, so the effort list is empty
    // here. The effort/biology distinction still has to be visible somewhere,
    // or "the gain is not biology" becomes unfalsifiable: it is in the solo
    // table and the join rates, which is what is checked.
    expect(task8.feature_kinds.effort).toEqual([]);
    expect(task8.feature_kinds.biology).toContain("pli");
    expect(task8.feature_kinds.biology).not.toContain("tract_sm_high_quality_compounds");
    const hq = task8.join_rates.find((j) => j.feature === "tract_sm_high_quality_compounds");
    expect(hq.join_rate).toBeLessThan(task8.min_join_rate);
    expect(hq.included_in_model).toBe(false);
    expect(section.body).toContain("0.765");
    expect(section.body).toContain("0.601");
    expect(section.body).toContain("69.0%");
  });

  test("the criterion is not met, nothing is promoted, and the score was withdrawn", () => {
    expect(task8.promotion.criterion_met).toBe(false);
    expect(task8.promotion.promoted_to_production).toBe(false);
    expect(section.body).toMatch(/were withdrawn/i);
    expect(section.body).toMatch(/rather than reshipped on a lowered gate/i);
    // And the withdrawal is recorded where the score used to be built, not
    // left as a silent deletion.
    const novelty = read("server/noveltyScore.js");
    expect(novelty).toMatch(/withdrawn, not refactored/i);
    expect(novelty).not.toMatch(/function tractabilitySignal/);
    expect(read("scripts/build-screen-assets.mjs")).not.toMatch(/function buildTractability/);
    expect(fs.existsSync("server/data/novelty/fitted-tractability-weights.json")).toBe(false);
  });

  test("every feature carries a vintage predating the cutoff", () => {
    const vintages = Object.values(task8.feature_source_vintage);
    expect(vintages.length).toBeGreaterThanOrEqual(4);
    for (const v of vintages) {
      expect(v.predates_cutoff).toBe(true);
      expect(v.release_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      // Nothing may postdate May 2021.
      expect(v.release_date <= "2021-05-31").toBe(true);
      expect(v.evidence.length).toBeGreaterThan(20);
    }
  });

  test("features under the 70% join gate are excluded and named", () => {
    const excluded = task8.join_rates.filter((j) => !j.included_in_model);
    expect(excluded.length).toBeGreaterThan(0);
    for (const j of excluded) {
      expect(j.excluded_reason).toBeTruthy();
      expect(j.join_rate < task8.min_join_rate || j.constant_on_cohort).toBe(true);
    }
    // And every included feature really does clear the gate.
    for (const j of task8.join_rates.filter((x) => x.included_in_model)) {
      expect(j.join_rate).toBeGreaterThanOrEqual(task8.min_join_rate);
    }
  });

  test("the DepMap common-essential flag is not counted for unscreened genes", () => {
    // It read 100% while it was defaulting absent genes to 0; a gene DepMap
    // never screened is unknown, not non-essential.
    const ce = task8.join_rates.find((j) => j.feature === "depmap_common_essential");
    const eff = task8.join_rates.find((j) => j.feature === "depmap_mean_gene_effect");
    expect(ce.join_rate).toBeLessThan(1);
    expect(ce.join_rate).toBe(eff.join_rate);
  });

  test("fitting never touches the held-out diseases", () => {
    expect(task8.n_train_diseases).toBe(151);
    expect(task8.n_test_diseases).toBe(148);
    expect(task8.leakage_controls.join(" ")).toMatch(/fitted on the 151 training diseases/i);
    expect(task8.leakage_controls.join(" ")).toMatch(/training-set medians/i);
  });
});

describe("every validation section names a real source file", () => {
  // This guard is here because it was missed once: the tractability section
  // referenced VALIDATION_SOURCES.task8Json, which was never defined, so the
  // page rendered "Source: undefined" and shipped that way in cc7cecc. A
  // section whose provenance is undefined is exactly what this page exists to
  // prevent, so the check is structural rather than per-section.
  test("no section has an undefined source", () => {
    for (const section of VALIDATION_SECTIONS) {
      expect(typeof section.source).toBe("string");
      expect(section.source.length).toBeGreaterThan(0);
      expect(section.source).not.toMatch(/undefined/);
    }
  });

  test("every named source file exists on disk", () => {
    for (const section of VALIDATION_SECTIONS) {
      const abs = path.join(repoRoot, section.source);
      expect(fs.existsSync(abs)).toBe(true);
    }
  });

  test("every entry in VALIDATION_SOURCES points at a file that exists", () => {
    for (const [key, rel] of Object.entries(VALIDATION_SOURCES)) {
      expect(typeof rel).toBe("string");
      const abs = path.join(repoRoot, rel);
      if (!fs.existsSync(abs)) {
        throw new Error(`VALIDATION_SOURCES.${key} points at a missing file: ${rel}`);
      }
    }
  });
});

describe("Task 7 cancer stratification figures trace to the committed run", () => {
  const section = VALIDATION_SECTIONS.find((s) => s.id === "cancer-stratification");
  const labels = JSON.parse(read("benchmark/docking/data/disease_cancer_labels.json"));
  const round = (x, d = 3) => Number(Number(x).toFixed(d));

  test("the labelling is committed, complete and self-consistent", () => {
    expect(labels.diseases.length).toBe(300);
    expect(labels.counts.cancer).toBe(111);
    expect(labels.counts.non_cancer).toBe(189);
    expect(labels.counts.total).toBe(labels.counts.cancer + labels.counts.non_cancer);
    const tally = labels.diseases.reduce(
      (a, d) => ((a[d.stratum] = (a[d.stratum] || 0) + 1), a),
      {}
    );
    expect(tally.cancer).toBe(labels.counts.cancer);
    expect(tally.non_cancer).toBe(labels.counts.non_cancer);
    // The labelling is no longer 22 hand judgements with a written rationale
    // each; it is derived from the Open Targets therapeutic area, so what has
    // to be checkable is the derivation input, present on every row.
    for (const d of labels.diseases) {
      expect(Array.isArray(d.therapeutic_areas_2021)).toBe(true);
      expect(["cancer", "non_cancer"]).toContain(d.stratum);
      expect(d.disease_id_2021).toMatch(/^[A-Z]+_\d+$/);
    }
  });

  test("the derivation still reproduces the 22 hand labels it replaced", () => {
    // The hand labelling is kept as a check on the rule rather than deleted:
    // if deriving from MONDO_0045024 ever stops reproducing those 22, the
    // build fails rather than silently relabelling the panel.
    const check = labels.derivation_check;
    expect(check).toBeTruthy();
    expect(check.n_hand_labels).toBe(22);
    expect(check.n_reproduced).toBe(22);
    expect(check.disagreements).toEqual([]);
  });

  test("stratum counts match the artifact", () => {
    expect(task7.strata.cancer.n_diseases_with_cohort2_data).toBe(59);
    expect(task7.strata.cancer.n_total).toBe(111248);
    expect(task7.strata.cancer.n_positives).toBe(2258);
    expect(task7.strata.non_cancer.n_diseases_in_split).toBe(89);
    expect(task7.strata.non_cancer.n_diseases_with_cohort2_data).toBe(89);
    expect(task7.strata.non_cancer.n_total).toBe(110943);
    expect(task7.strata.non_cancer.n_positives).toBe(2895);
    for (const n of ["111,248", "2,258", "110,943", "2,895"]) {
      expect(section.body).toContain(n);
    }
  });

  test("the cancer stratum carries the pooled Task 4 result", () => {
    const c = task7.strata.cancer.paired_deltas.M1_vs_M0.roc_auc;
    expect(round(c.delta)).toBe(0.045);
    expect(c.includes_zero).toBe(false);
    expect(task7.strata.cancer.clustered_deltas.M1_vs_M0.roc_auc.includes_zero).toBe(false);
    // On the 22-disease panel the cancer delta and the pooled delta were within
    // a whisker of each other, because nearly every held-out pair was cancer.
    // On this panel the strata are the same size, so the pooled figure is a
    // blend and the cancer stratum is several times larger than it. Asserting
    // the old near-equality would now be asserting the wrong relationship.
    const pooled = task4.paired_deltas.M1_vs_M0.roc_auc.delta;
    expect(c.delta).toBeGreaterThan(pooled * 2);
    expect(section.body).toContain("+0.044");
    expect(section.body).toContain("+0.016");
  });

  test("the withholding rule is still enforced, now that both strata clear it", () => {
    // The 22-disease panel had one non-cancer disease, so its clustered
    // interval was withheld and the page said so. Both strata now clear the
    // threshold, so what is checked is that the rule still exists and that
    // each stratum reporting an interval genuinely has the clusters for it.
    expect(task7.min_clusters_for_ci).toBeGreaterThanOrEqual(4);
    for (const key of ["cancer", "non_cancer"]) {
      const st = task7.strata[key];
      if (st.clustered_deltas === null) {
        expect(st.n_diseases_with_cohort2_data).toBeLessThan(task7.min_clusters_for_ci);
        expect(st.clustered_withheld_reason).toMatch(/would produce an interval/i);
      } else {
        expect(st.clustered_deltas.M1_vs_M0.n_clusters).toBeGreaterThanOrEqual(
          task7.min_clusters_for_ci
        );
      }
    }
  });

  test("the verdict is 'oncology-specific', tested rather than untested", () => {
    // This was "underpowered to tell" on one non-cancer disease. With 89 of
    // them the comparison is powered and comes out including zero, so the
    // verdict is a measured negative. The page must not keep describing it as
    // an absence of evidence, which reads as a weaker claim than it is.
    expect(task7.verdict_label).toBe("oncology-specific");
    expect(task7.verdict).toMatch(/^\*\*Oncology-specific\.\*\*/);
    expect(task7.verdict).toMatch(/tested, and negative/i);
    expect(task7.strata.non_cancer.clustered_deltas.M1_vs_M0.roc_auc.includes_zero).toBe(true);
    expect(section.body).toMatch(/does not hold/i);
    expect(section.body).toMatch(/tested, and\s+negative/i);
    expect(section.body).not.toMatch(/underpowered to tell/i);
  });

  test("the non-cancer point estimates are reported without being spun", () => {
    const sm = task7.somatic_mutation_residualised;
    expect(round(sm.cancer)).toBe(0.715);
    expect(round(sm.non_cancer)).toBe(0.666);
    expect(round(sm.all)).toBe(0.683);
    // Read from Task 4's artifact rather than copied into this one, which is
    // what it was: a literal 0.709 that outlived the run it came from.
    const t4som = task4.residualised.find((r) => r.feature === "somatic_mutation");
    expect(sm.task4_pooled_reference).toBe(t4som.held_out_roc_auc_residual);
    // The residual still ranks outside cancer; the copy must say that is not
    // evidence the biology features add anything there.
    expect(section.body).toContain("0.715");
    expect(section.body).toContain("0.666");
    expect(section.body).toMatch(/is not evidence/i);
  });

  test("the non-cancer stratum shows no benefit, and the page says so", () => {
    const d = task7.strata.non_cancer.paired_deltas.M1_vs_M0.roc_auc;
    expect(d.includes_zero).toBe(true);
    expect(round(d.delta)).toBe(0.003);
    expect(round(task7.strata.non_cancer.models.M0.roc_auc)).toBe(0.666);
    expect(round(task7.strata.non_cancer.models.M1.roc_auc)).toBe(0.669);
    expect(section.body).toContain("+0.003");
    expect(section.body).toContain("0.669");
    expect(section.body).toMatch(/includes zero/i);
  });

  test("the Task 4 section now carries the oncology scope limit", () => {
    const t4 = VALIDATION_SECTIONS.find((s) => s.id === "attention-control");
    expect(t4.body).toMatch(/oncology result/i);
    expect(t4.body).toContain("111 cancers");
    expect(t4.body).toContain("59 of the 148 held-out diseases");
  });

  test("models are fitted on the full training set, not per stratum", () => {
    // Interpolated from the snapshot, not written out: this field said
    // "11-disease" on a 151-disease run.
    expect(task7.models_fitted_on).toMatch(/full 151-disease training set/i);
    expect(task7.leakage_controls.join(" ")).toMatch(/No stratum is fitted on its own held-out data/i);
    expect(task7.leakage_controls.join(" ")).toMatch(/only the disease name/i);
  });
});

describe("Task 8 residualised features and per-stratum contribution", () => {
  const round = (x, d = 3) => Number(Number(x).toFixed(d));
  const byFeature = (n) => task8.residualised.find((r) => r.feature === n);

  test("every included feature has a residualised AUC", () => {
    const included = task8.join_rates.filter((j) => j.included_in_model && j.kind).map((j) => j.feature);
    expect(included.length).toBeGreaterThan(0);
    for (const name of included) {
      const r = byFeature(name);
      expect(r).toBeDefined();
      expect(Number.isFinite(r.held_out_roc_auc_residual)).toBe(true);
      expect(r.regression_on_log1p_pub_count).toHaveProperty("r2");
    }
  });

  test("no residual is reported for a feature the gate excluded", () => {
    // The residualisation table used to carry compound count, with an R2 near
    // zero against attention and a residual AUC of its own. Those figures are
    // not in this run: the feature is below the join gate, so it is not fitted
    // and not residualised. Asserting the old numbers would be asserting
    // against a file that no longer contains them, and quoting them on the
    // page would be quoting a measurement this panel did not make.
    expect(byFeature("tract_sm_high_quality_compounds")).toBeUndefined();
    for (const r of task8.residualised) {
      expect(r.kind).toBe("biology");
      const j = task8.join_rates.find((x) => x.feature === r.feature);
      expect(j.included_in_model).toBe(true);
    }
    const section = VALIDATION_SECTIONS.find((s) => s.id === "tractability-features");
    expect(section.body).not.toMatch(/residualised against attention it still/i);
  });

  test("DepMap contribution is reported per stratum, as Task 7 requires", () => {
    expect(task8.cancer_labels_source).toBe("benchmark/docking/data/disease_cancer_labels.json");
    const c = task8.per_stratum.cancer;
    const n = task8.per_stratum.non_cancer;
    expect(c.n_total).toBe(111248);
    expect(n.n_total).toBe(110943);
    for (const key of ["depmap_mean_gene_effect", "depmap_frac_dependent_lines", "depmap_common_essential"]) {
      expect(Number.isFinite(c.solo_held_out_roc_auc[key])).toBe(true);
      expect(Number.isFinite(n.solo_held_out_roc_auc[key])).toBe(true);
    }
  });

  test("the gene properties help a little on cancers and hurt outside them", () => {
    // Same shape as Task 7's finding, on a different feature set: a small
    // positive inside oncology and a clear negative outside it. The non-cancer
    // stratum no longer has its interval withheld - it has 89 diseases.
    const c = task8.per_stratum.cancer.paired_deltas.M3_vs_M1.roc_auc;
    expect(round(c.delta)).toBe(0.012);
    expect(c.includes_zero).toBe(false);
    const n = task8.per_stratum.non_cancer.paired_deltas.M3_vs_M1.roc_auc;
    expect(round(n.delta)).toBe(-0.041);
    expect(n.includes_zero).toBe(false);
    expect(task8.per_stratum.non_cancer.n_diseases).toBe(89);
  });

  test("M3 is beaten by M1 under disease-level resampling, and nothing shipped", () => {
    // The brief's gate for a production change, now failed in the other
    // direction: the clustered interval excludes zero and the sign is negative.
    const d = task8.clustered_deltas.M3_vs_M1.roc_auc;
    expect(d.includes_zero).toBe(false);
    expect(d.median_delta).toBeLessThan(0);
    expect(task8.promotion.criterion_met).toBe(false);
    expect(task8.promotion.promoted_to_production).toBe(false);
  });
});

describe("the tractability section reports the withdrawal, not a shipped score", () => {
  // This block used to guard against the page calling compound count an
  // attention proxy - the claim it made before Table 7 measured R2 0.002
  // against publication count. There is no longer a residualisation of that
  // feature to quote, because the gate excludes it, so what the page has to
  // get right is different: that the score is gone, why, and that the signal
  // being real is stated as a reason not to lower the gate rather than as a
  // reason to.
  const section = VALIDATION_SECTIONS.find((s) => s.id === "tractability-features");

  test("it states the join gate before any model figure", () => {
    const gateAt = section.body.search(/joining under 70%/i);
    const firstModelAt = section.body.search(/Publication count alone: ROC-AUC/);
    expect(gateAt).toBeGreaterThan(-1);
    expect(firstModelAt).toBeGreaterThan(-1);
    expect(gateAt).toBeLessThan(firstModelAt);
  });

  test("it says the score was withdrawn and the gate was not lowered", () => {
    expect(section.body).toMatch(/were withdrawn/i);
    expect(section.body).toMatch(/rather than reshipped on a lowered gate/i);
    expect(section.body).not.toMatch(/a prior-chemistry score IS now shipped/i);
    expect(section.body).not.toMatch(/the prior-chemistry column/i);
  });

  test("it still says the feature is effort rather than biology", () => {
    expect(section.body).toMatch(/ranks highest\s+the targets you could have found without it/i);
    expect(section.body).toMatch(/last by construction/i);
  });

  test("no surface still renders a prior-chemistry score", () => {
    expect(SCORE_CHIPS.tractability).toBeUndefined();
    expect(MEASURED.tractability.shipped).toBeUndefined();
    const discovery = read("src/TargetDiscoveryPage.jsx");
    expect(discovery).not.toMatch(/tractabilityScore/);
    expect(discovery).not.toMatch(/Prior chemistry/);
  });

  test("it carries the per-stratum result", () => {
    expect(section.body).toContain("+0.012");
    expect(section.body).toContain("59 held-out cancers");
  });
});

describe("the removed hypothesis module leaves nothing behind", () => {
  const files = [
    "src/index.js",
    "src/Header.jsx",
    "src/SeoIntroLinks.jsx",
    "src/seoConfig.js",
    "src/serverApi.js",
    "server/compute.js",
    "src/setupProxy.js",
    "public/sitemap.xml",
    "public/index.html",
  ];

  test("no route, nav entry, link or op references it", () => {
    for (const f of files) {
      const text = read(f);
      expect(text).not.toMatch(/\/hypothesis\b/);
      expect(text).not.toMatch(/HypothesisPage/);
      expect(text).not.toMatch(/hypothesis-eval/);
      expect(text).not.toMatch(/hypothesisService/);
      expect(text).not.toMatch(/parseHypothesisApi|evaluateHypothesisApi/);
    }
  });

  test("the deleted files are gone", () => {
    for (const p of [
      "api/hypothesis-eval.js",
      "server/hypothesis/hypothesisService.js",
      "src/HypothesisPage.jsx",
      "src/hypothesis/EvidenceGraph.jsx",
      "src/hypothesis/hypothesisReport.js",
    ]) {
      expect(fs.existsSync(path.join(repoRoot, p))).toBe(false);
    }
  });

  test("the platform-level disclaimer on the methodology page is kept", () => {
    // Deliberately retained: "computational hypothesis generator" there
    // describes the whole product, not the removed module.
    expect(page).toMatch(/computational hypothesis generator/i);
  });

  test("no dead hypothesis CSS remains", () => {
    expect(read("src/app.css")).not.toMatch(/hypothesis/i);
  });
});

describe("neglect screen strings trace to committed artifacts", () => {
  const section = VALIDATION_SECTIONS.find((s) => s.id === "neglect-screen");
  const limitations = JSON.parse(read("src/shared/screenLimitations.generated.json"));
  const round = (x, d = 3) => Number(Number(x).toFixed(d));

  test("the validation section exists and names its source", () => {
    expect(section).toBeTruthy();
    expect(section.source).toBe("benchmark/docking/results/task7_cancer_stratification.json");
  });

  test("the cancer-share figure matches the committed burden table", () => {
    const burden = JSON.parse(read("benchmark/burden/india_disease_burden.json"));
    const malignant = burden.causes.find((c) => c.ghe_code === "610");
    const share = ((100 * malignant.daly_thousands) / burden.total_daly_thousands).toFixed(1);
    expect(share).toBe("6.0");
    expect(section.body).toContain(`${share}%`);
  });

  test("the held-out disease counts match Task 7", () => {
    expect(section.body).toContain(
      String(task7.strata.cancer.n_diseases_with_cohort2_data)
    );
    expect(limitations.validationPanel.cancerDiseases).toBe(
      task7.strata.cancer.n_diseases_with_cohort2_data
    );
    expect(limitations.validationPanel.contributingDiseases).toBe(
      task7.strata.cancer.n_diseases_with_cohort2_data +
        task7.strata.non_cancer.n_diseases_with_cohort2_data
    );
    expect(limitations.validationPanel.nonCancerDiseases).toBe(
      task7.strata.non_cancer.n_diseases_with_cohort2_data
    );
    expect(limitations.validationPanel.nonCancerRocAucPubCountOnly).toBe(
      round(task7.strata.non_cancer.models.M0.roc_auc).toFixed(3)
    );
  });

  test("the generated list carries no four-decimal figure", () => {
    for (const l of limitations.limitations) {
      expect(l.detail.match(/\b\d+\.\d{4,}\b/g) || []).toEqual([]);
    }
  });

  test("the TDL names are the current IDG/Pharos four", () => {
    // Checked against the IDG/Pharos literature before shipping; these are
    // also the names server/noveltyScore.js assigns.
    for (const t of ["Tclin", "Tchem", "Tbio", "Tdark"]) {
      expect(section.body).toContain(t);
      expect(read("server/noveltyScore.js")).toContain(t);
    }
    expect(section.body).toMatch(/approximately Tbio/i);
  });

  test("prior art is credited on the validation page, not only on the screen", () => {
    expect(section.body).toMatch(/not original to TargetForge/i);
    expect(section.body).toMatch(/Illuminating the Druggable Genome/);
  });
});

describe("docking status has exactly one source of truth", () => {
  /** Every file a user-facing string could hide in. */
  const userFacing = () => {
    const out = [];
    const walk = (dir) => {
      for (const name of fs.readdirSync(path.join(repoRoot, dir))) {
        const rel = `${dir}/${name}`;
        const stat = fs.statSync(path.join(repoRoot, rel));
        if (stat.isDirectory()) {
          walk(rel);
        } else if (/\.(js|jsx)$/.test(name) && !/\.test\.jsx?$/.test(name)) {
          out.push(rel);
        }
      }
    };
    walk("src");
    walk("api");
    return out;
  };

  const HELPER = "src/shared/dockingStatus.js";

  test("the helper exists and owns the three states", () => {
    const h = read(HELPER);
    expect(h).toMatch(/VINA_LIVE/);
    expect(h).toMatch(/VINA_UNREACHABLE/);
    expect(h).toMatch(/OFF:/);
    expect(h).toMatch(/export function dockingStatus/);
  });

  test("no phrasing describes docking as pending a validation result", () => {
    // It described a finished negative result as work in progress.
    //
    // The first version of this guard matched "under validation" literally,
    // and HandoffStations shipped "temporarily unavailable DURING validation"
    // straight past it for weeks — the same claim, one preposition away. The
    // pattern now covers any preposition, because what is banned is the
    // claim, not the wording.
    const PENDING_VALIDATION = /\b(?:under|during|pending|awaiting|in)\s+validation\b/i;
    const offenders = [];
    for (const f of userFacing()) {
      // The helper is the one file allowed to name the phrase: its docblock
      // explains why it is banned everywhere else.
      if (f === HELPER) continue;
      const text = userFacingText(read(f));
      for (const line of text.split("\n")) {
        if (PENDING_VALIDATION.test(line)) offenders.push(`${f}: ${line.trim().slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("that guard catches every preposition, not just the one it shipped with", () => {
    const PENDING_VALIDATION = /\b(?:under|during|pending|awaiting|in)\s+validation\b/i;
    for (const phrasing of [
      "Molecular docking is temporarily unavailable during validation.",
      "Docking is under validation.",
      "This engine is pending validation.",
      "Results awaiting validation.",
    ]) {
      expect(PENDING_VALIDATION.test(phrasing)).toBe(true);
    }
    // ...and does not fire on legitimate uses of the word.
    for (const ok of [
      "see the validation page",
      "held-out validation figures",
      "it does not replace experimental target validation",
    ]) {
      expect(PENDING_VALIDATION.test(ok)).toBe(false);
    }
  });

  test("in-browser never qualifies docking as working or pending", () => {
    // The engine that works is a Vina service; the in-browser one failed. So
    // "in-browser" may appear only where it says that engine failed or is
    // disabled — never attached to a claim that docking runs, is available, or
    // is awaiting validation. Saying it failed is required copy, not a leak.
    const offenders = [];
    for (const f of userFacing()) {
      if (f === HELPER) continue;
      const text = read(f);
      for (const m of text.match(/[^.\n]*in-browser[^.\n]*/gi) || []) {
        if (!/dock/i.test(m)) continue;
        const saysItFailed = /fail|disabled|not used|never/i.test(m);
        const claimsItWorks = /under validation|available|runs|works|enabled|simulated/i.test(m);
        if (claimsItWorks && !saysItFailed) {
          offenders.push(`${f}: ${m.trim().slice(0, 90)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test("no docking status sentence is hardcoded outside the helper", () => {
    // Phrases that assert a docking state. Any of them outside the helper is a
    // second source of truth, which is how the twelve strings drifted apart.
    const PATTERNS = [
      /docking is (?:under|currently|not|off|unavailable|paused)/i,
      /docking (?:paused|disabled|unavailable)/i,
      /no docking poses or scores/i,
      /simulated in-browser/i,
      /binding scores and poses are not available/i,
    ];
    const offenders = [];
    for (const f of userFacing()) {
      if (f === HELPER) continue;
      // Comments stripped: a note explaining why a phrase was removed must
      // not trip the guard that removed it, or the reason cannot be recorded
      // next to the code it applies to.
      const text = userFacingText(read(f));
      for (const re of PATTERNS) {
        const m = text.match(re);
        if (m) offenders.push(`${f}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("every surface that shows docking status renders it from the helper", () => {
    for (const f of [
      "src/Layout.jsx",
      "src/HomepageIntro.jsx",
      "src/seoConfig.js",
      "src/MethodologyPage.jsx",
      "src/HandoffStations.jsx",
      "src/DockingRunCocrystalSection.jsx",
      "src/DockingPage.jsx",
    ]) {
      expect(read(f)).toMatch(/dockingStatusFromFlags|DOCKING_STATUS/);
    }
  });

  test("the failed in-browser engine is off and unreachable", () => {
    for (const f of ["src/featureFlags.js", "server/featureFlags.js"]) {
      expect(read(f)).toMatch(/DOCKING_ENGINE_ENABLED = false/);
    }
    // Unregistering the op matters as much as the flag: with the op present the
    // engine was reachable by a direct POST to /api/compute even though no UI
    // route used it.
    expect(read("server/compute.js")).not.toMatch(/^\s*runMolecularDocking:/m);
    expect(read("src/serverApi.js")).not.toMatch(/runMolecularDocking/);
  });

  test("DOCKING_UNAVAILABLE_NOTICE is gone from both flag files", () => {
    for (const f of ["src/featureFlags.js", "server/featureFlags.js"]) {
      expect(read(f)).not.toMatch(/DOCKING_UNAVAILABLE_NOTICE/);
    }
  });
});

describe("methodology and validation do not contradict each other", () => {
  const methodology = read("src/MethodologyPage.jsx");
  const validationText = VALIDATION_SECTIONS.map((s) => s.body).join("\n");

  /** Quantities both pages may state. A different value on each is a bug. */
  const SHARED = [
    { label: "Tanimoto", value: "0.662" },
    { label: "heuristic-v2", value: "0.523" },
    { label: "BEDROC20", value: "0.617" },
  ];

  test("both pages state the committed value for each shared quantity", () => {
    // Checked by exact value, not by proximity to a label. A proximity regex
    // read the random baseline (0.520) as the Tanimoto figure and reported a
    // contradiction that did not exist — the kind of false positive that gets
    // a guard deleted rather than fixed.
    const missing = [];
    for (const q of SHARED) {
      if (!task2.includes(q.value)) missing.push(`TASK2 lacks ${q.label} ${q.value}`);
      if (!methodology.includes(q.value) && !validationText.includes(q.value)) {
        missing.push(`neither page states ${q.label} ${q.value}`);
      }
    }
    expect(missing).toEqual([]);
  });

  test("the figures both pages quote are the committed ones", () => {
    for (const q of SHARED) {
      expect(task2).toContain(q.value);
    }
  });

  test("Station 3 describes similarity ranking, not AI prioritisation", () => {
    expect(methodology).not.toMatch(/AI prioriti[sz]ation/i);
    expect(PAGE_TEXT).toMatch(/Station 3 — Ranking and filters/);
    expect(PAGE_TEXT).toMatch(/Tanimoto similarity/i);
    expect(PAGE_TEXT).toContain("0.662");
    expect(PAGE_TEXT).toContain("0.523");
    expect(PAGE_TEXT).toMatch(/neither is AI/i);
  });

  test("docking paused appears nowhere", () => {
    for (const f of ["src/MethodologyPage.jsx", "src/HandoffStations.jsx"]) {
      expect(read(f)).not.toMatch(/docking paused/i);
    }
  });
});

describe("no surface presents LLM output as analysis", () => {
  test("the adversarial critique is gone entirely", () => {
    for (const p of [
      "api/adversarial-critique.js",
      "src/AdversarialCritique.jsx",
      "src/adversarialService.js",
      "server/adversarialService.js",
    ]) {
      expect(fs.existsSync(path.join(repoRoot, p))).toBe(false);
    }
    expect(read("src/setupProxy.js")).not.toMatch(/adversarial/i);
  });

  test("no component imports a deleted critique module", () => {
    for (const f of [
      "src/CandidateViews.jsx",
      "src/EvolutionPage.jsx",
      "src/HandoffStations.jsx",
      "src/RepurposingPage.jsx",
    ]) {
      expect(read(f)).not.toMatch(/AdversarialCritique/);
    }
  });

  test("any remaining LLM endpoint is labelled as generated where rendered", () => {
    // rank-candidates still attaches language-model narration. Wherever a
    // surface renders it, the text must be labelled as generated so a reader
    // can tell it from a measurement.
    // /api/rank-candidates optionally asks a language model to narrate a row
    // and attaches it as `reasoning`. Four components rendered that with
    // nothing to distinguish it from the measured scores beside it.
    const offenders = [];
    const files = fs
      .readdirSync(path.join(repoRoot, "src"))
      .filter((n) => /\.jsx$/.test(n) && !/\.test\./.test(n));
    for (const name of files) {
      const text = read(`src/${name}`);
      // Any component that reads .reasoning off a row is rendering narration.
      if (!/\.reasoning\b/.test(text)) continue;
      // The label must be RENDERED, not merely imported. Checking for the
      // identifier anywhere in the file passed a component whose JSX had been
      // deleted but whose import remained.
      const rendered = /\{LLM_NARRATION_LABEL\}/.test(text);
      const guarded = /isModelNarration\(/.test(text);
      if (!rendered || !guarded) offenders.push(`src/${name}`);
    }
    expect(offenders).toEqual([]);
  });

  test("Quantum Insight, which was never being built, is gone", () => {
    expect(fs.existsSync(path.join(repoRoot, "src/QuantumInsight.jsx"))).toBe(false);
    const offenders = [];
    for (const name of fs.readdirSync(path.join(repoRoot, "src"))) {
      if (!/\.(js|jsx)$/.test(name) || /\.test\./.test(name)) continue;
      if (/coming soon/i.test(read(`src/${name}`))) offenders.push(name);
    }
    expect(offenders).toEqual([]);
  });
});

/* ========================================================================= *
 * The content sweep.
 *
 * The status sweep fixed what the site said about whether docking works.
 * These guards cover what it said its scores MEAN — claims the benchmarks
 * have since refuted:
 *
 *   "AI-powered"            nothing here is AI
 *   "genetically validated" genetic association alone scored at chance
 *   "underexplored"         zero prior effort predicts AGAINST progression
 *   "novelty score"         split into understudy and progression
 *   "opportunity"           nothing may assert a target is one
 *
 * The phrase bans run over user-facing STRINGS, not whole files: a comment
 * explaining why a phrase was removed must not trip the guard that removed
 * it, or the explanation cannot be written down.
 * ========================================================================= */

/** Every file that renders user-facing copy. */
const USER_FACING_FILES = fs
  .readdirSync(path.join(repoRoot, "src"))
  .filter((n) => /\.jsx?$/.test(n) && !/\.test\./.test(n))
  .map((n) => `src/${n}`)
  .concat(["src/shared/validationCopy.js", "src/shared/dockingStatus.js", "src/seoConfig.js"]);

/**
 * Strip what a user never reads: block comments, line comments, import
 * specifiers and JSX attribute names. What remains is string literals and JSX
 * text — the copy itself.
 */
function userFacingText(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/^\s*\/\/.*$/gm, " ")
    .replace(/^\s*import[\s\S]*?from\s+"[^"]+";/gm, " ")
    .replace(/\bclassName=("[^"]*"|\{[^}]*\})/g, " ")
    .replace(/\bid="[^"]*"/g, " ");
}

/**
 * Occurrences of "opportunit*" that are allowed, because they deny the thing
 * the ban exists to stop. The neglect screen's "They are not opportunities"
 * is the correct register and the sweep says to reuse it, so the guard has to
 * permit the denial while still catching the assertion.
 */
const NEGATED_OPPORTUNITY = [
  /\bnot\s+(?:an\s+)?opportunit/i,
  /\bnever\s+(?:an\s+)?opportunit/i,
  /\bdoes not identify opportunit/i,
  /\bunpursued,?\s+or an opportunit/i,
  // The identifier itself, e.g. NEGLECT_SCREEN_COPY.notOpportunities.
  /\bnotOpportunit/,
];

/**
 * Sentences allowed to contain a banned phrase because they report that the
 * claim was made and has been withdrawn.
 *
 * This is an explicit allowlist rather than a regex for words like "was" or
 * "previously", on purpose. A heuristic would let any new sentence through as
 * long as it was phrased in the past tense, which is precisely how the
 * original copy would come back. Every entry here had to be written down and
 * can be read in review; adding one is a visible act.
 *
 * Each entry must also be a denial or a history, never an assertion — the
 * "guards bite" test checks that an affirmative sentence is not covered by
 * any of them.
 */
const WITHDRAWN_CLAIM_ALLOWLIST = [
  // Criterion 04 opens by naming the formula it replaced and its figure.
  "used to describe a single &quot;novelty score&quot;",
  // Criterion 04 names the phrase it removed and why.
  "previously described these as genetically validated targets",
];

/**
 * Denying that a score is a novelty score is the opposite of claiming it is,
 * so the denial is always allowed — three surfaces say it, and the sweep asks
 * them to.
 */
const NEGATED_NOVELTY_SCORE = /\bnot\s+a\s+novelty\s+score/i;

/** True when a line denies the claim or reports it as withdrawn. */
function isWithdrawnClaim(line) {
  if (NEGATED_NOVELTY_SCORE.test(line)) return true;
  return WITHDRAWN_CLAIM_ALLOWLIST.some((allowed) => line.includes(allowed));
}

describe("no surface claims the site finds validated, novel or underexplored targets", () => {
  const BANNED = [
    { label: "AI-powered", pattern: /AI[-\s]?powered/i },
    { label: "genetically validated", pattern: /genetically[-\s]valid/i },
    { label: "underexplored", pattern: /underexplored/i },
    { label: "novelty score", pattern: /novelty\s+score/i },
  ];

  test("the four refuted phrases appear in no user-facing string", () => {
    const offenders = [];
    for (const file of USER_FACING_FILES) {
      const text = userFacingText(read(file));
      for (const { label, pattern } of BANNED) {
        for (const line of text.split("\n").filter((l) => pattern.test(l))) {
          if (isWithdrawnClaim(line)) continue;
          offenders.push(`${file}: ${label} → ${line.trim().slice(0, 90)}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  test("the static shell's metadata carries no stale docking claim", () => {
    // public/index.html repeated one description in six places: the meta
    // description, og:, twitter:, and three JSON-LD entities. It read
    // "In-browser docking is under validation" — both banned phrases in one
    // sentence — and shipped to search engines long after the copy was fixed,
    // because the injector rewrote the meta tags but not the JSON-LD, and no
    // guard read public/ for these phrases.
    const shell = read("public/index.html");
    const bad = [
      { label: "in-browser", re: /in-browser/i },
      { label: "pending validation", re: /\b(?:under|during|pending|awaiting|in)\s+validation\b/i },
      { label: "docking is under validation", re: /docking is (?:under|in) validation/i },
    ];
    const offenders = bad.filter((b) => b.re.test(shell)).map((b) => b.label);
    expect(offenders).toEqual([]);
  });

  test("the injector owns every description in the shipped HTML", () => {
    // The JSON-LD descriptions must be rewritten per route, not left at
    // whatever the shell hardcoded.
    const injector = read("scripts/inject-seo-html.mjs");
    expect(injector).toMatch(/setJsonLdDescriptions/);
    expect(injector).toMatch(/application\\\/ld\\\+json/);
    // And it is actually called from applySeoMeta, not merely defined.
    const applyBody = injector.slice(injector.indexOf("function applySeoMeta"));
    expect(applyBody.slice(0, 1200)).toMatch(/setJsonLdDescriptions\(out, seo\.description\)/);
  });

  test("the static shell crawlers see carries none of them either", () => {
    // public/index.html is served before React hydrates and its <h1>, <title>
    // and og:/twitter: tags are what crawlers and no-JS readers get. It had
    // its own "AI-Powered" copy in six places, which no test looked at
    // because the suite only ever read src/.
    const shell = read("public/index.html");
    for (const { label, pattern } of BANNED) {
      expect({ label, hit: pattern.test(shell) }).toEqual({ label, hit: false });
    }
    expect(read("public/social-preview.svg")).not.toMatch(/AI[-\s]?powered/i);
    // The generator and the committed asset must agree, or the next regen
    // reintroduces it.
    expect(read("scripts/generate_social_preview.py")).not.toMatch(/AI[-\s]?powered/i);
  });

  test("'opportunity' appears only where it is denied", () => {
    const offenders = [];
    for (const file of USER_FACING_FILES) {
      const text = userFacingText(read(file));
      for (const line of text.split("\n")) {
        if (!/opportunit/i.test(line)) continue;
        if (NEGATED_OPPORTUNITY.some((re) => re.test(line))) continue;
        if (isWithdrawnClaim(line)) continue;
        offenders.push(`${file}: ${line.trim().slice(0, 90)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("the allowlist covers only denials and histories, never assertions", () => {
    // Every entry must read as withdrawn or denied. If an entry could be a
    // live claim, it does not belong on the list.
    for (const entry of WITHDRAWN_CLAIM_ALLOWLIST) {
      expect(entry).toMatch(/used to|previously/i);
    }
    // The list stays short on purpose: each entry is a hole in the guard.
    expect(WITHDRAWN_CLAIM_ALLOWLIST.length).toBeLessThanOrEqual(4);
    // And the affirmative forms the sweep removed are not covered by any of
    // them, so re-adding the original copy still fails.
    const originals = [
      "Find genetically validated, underexplored protein targets for a disease",
      "Highlighted as underexplored opportunities for first-in-class therapeutic development.",
      "AI-Powered Drug Discovery & Target Identification",
      'aria-label="How novelty score is calculated"',
      "A high novelty score is a hypothesis to follow up",
      "Novelty-ranked opportunities",
    ];
    for (const original of originals) {
      expect(isWithdrawnClaim(original)).toBe(false);
      expect(NEGATED_OPPORTUNITY.some((re) => re.test(original))).toBe(false);
      // ...and at least one banned pattern catches it.
      expect(
        BANNED.some((b) => b.pattern.test(original)) || /opportunit/i.test(original)
      ).toBe(true);
    }
  });

  test("the guards bite", () => {
    // A guard that cannot fail is not a guard.
    const fake =
      `const a = "Find genetically validated, underexplored targets";\n` +
      `const b = "AI-Powered Drug Discovery";\n` +
      `const c = "How novelty score is calculated";\n` +
      `const d = "a first-in-class opportunity";\n`;
    const text = userFacingText(fake);
    for (const { pattern } of BANNED) expect(pattern.test(text)).toBe(true);
    expect(/opportunit/i.test(text)).toBe(true);
    // The denial the guard must allow is allowed.
    expect(NEGATED_OPPORTUNITY.some((re) => re.test("They are not opportunities: a target"))).toBe(
      true
    );
    // A comment explaining a removal is stripped before the check, so the
    // explanation can be written without tripping the guard it explains.
    expect(/underexplored/i.test(userFacingText("// was underexplored\n"))).toBe(false);
    expect(/underexplored/i.test(userFacingText("/* underexplored */\n"))).toBe(false);
    // But a comment is the ONLY thing stripped: a string is still checked.
    expect(/underexplored/i.test(userFacingText('const x = "underexplored";'))).toBe(true);
  });
});

describe("numeric performance claims live only in the shared constants", () => {
  /**
   * Pages whose figures must all be interpolated. A three-decimal literal in
   * one of these is how /methodology came to quote the superseded Task 1
   * figures while /validation quoted Task 2's.
   */
  const RENDER_FILES = [
    "src/MethodologyPage.jsx",
    "src/TargetDiscoveryPage.jsx",
    "src/seoConfig.js",
    "src/NeglectScreenPage.jsx",
    // Carries no metric today, and is listed so it cannot start carrying a
    // hardcoded one.
    "src/HomepageIntro.jsx",
  ];

  test("no page file hardcodes a three-decimal metric", () => {
    const offenders = [];
    for (const file of RENDER_FILES) {
      const text = userFacingText(read(file));
      for (const line of text.split("\n")) {
        const hits = line.match(/\b0\.\d{3}\b/g);
        if (hits) offenders.push(`${file}: ${hits.join(", ")} → ${line.trim().slice(0, 80)}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  test("every figure in MEASURED traces to a committed artifact", () => {
    const flat = [];
    const walk = (node, trail) => {
      if (typeof node === "string") return flat.push([trail, node]);
      if (Array.isArray(node)) return node.forEach((v, i) => walk(v, `${trail}[${i}]`));
      if (node && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) walk(v, `${trail}.${k}`);
      }
    };
    walk(MEASURED, "MEASURED");
    expect(flat.length).toBeGreaterThan(60);

    const artifactDecimals = (ARTIFACT_TEXT.match(/\d+\.\d{2,}/g) || []).map(Number);
    const untraced = [];
    for (const [trail, value] of flat) {
      // Each decimal inside the string must appear in, or round to, a value
      // in a committed artifact. Counts and windows carry no decimals.
      for (const raw of value.match(/\d+\.\d+/g) || []) {
        const dp = raw.split(".")[1].length;
        const n = Number(raw);
        if (ARTIFACT_TEXT.includes(raw)) continue;
        if (artifactDecimals.some((v) => Number(v.toFixed(dp)) === n)) continue;
        untraced.push(`${trail} = ${value} (${raw})`);
      }
    }
    expect(untraced).toEqual([]);
  });

  test("every figure quoted in the README traces to a committed artifact", () => {
    // The README is the first thing anyone reads on GitHub, and it had gone
    // badly stale: it documented the removed novelty formula as the current
    // ranking, called ADME client-side in one section while calling RDKit
    // server-side in another, and described docking as "validation paused"
    // long after validation finished and the in-browser engine failed.
    const readme = read("README.md");
    const artifactDecimals = (ARTIFACT_TEXT.match(/\d+\.\d{2,}/g) || []).map(Number);
    const figures = [...new Set(readme.match(/\b0\.\d{3,4}\b/g) || [])];
    expect(figures.length).toBeGreaterThan(15);

    const untraced = figures.filter((raw) => {
      if (ARTIFACT_TEXT.includes(raw)) return false;
      const dp = raw.split(".")[1].length;
      return !artifactDecimals.some((v) => Number(v.toFixed(dp)) === Number(raw));
    });
    expect(untraced).toEqual([]);
  });

  test("the README does not present the removed score or engine as current", () => {
    const readme = read("README.md");
    // The formula that scored 0.361 must not reappear as the live ranking.
    expect(readme).not.toMatch(/\\text\{Novelty Score\}\s*=/);
    expect(readme).not.toMatch(/ranked by Novelty Score/i);
    // ADME location, stated once and matching the code.
    expect(readme).not.toMatch(/In-Browser ADME|entirely client-side/i);
    expect(readme).toMatch(/RDKit WebAssembly running on the backend/);
    // Docking is a finished result, not work in progress.
    expect(readme).not.toMatch(/validation paused|pending validation/i);
    // And it points at the authoritative source.
    expect(readme).toMatch(/\/validation/);
  });

  test("the artifact check bites", () => {
    const artifactDecimals = (ARTIFACT_TEXT.match(/\d+\.\d{2,}/g) || []).map(Number);
    const invented = "0.9991";
    expect(ARTIFACT_TEXT.includes(invented)).toBe(false);
    expect(artifactDecimals.some((v) => Number(v.toFixed(4)) === Number(invented))).toBe(false);
  });
});

describe("/methodology and /validation never state the same quantity differently", () => {
  const validationText = VALIDATION_SECTIONS.map((s) => s.body).join("\n") +
    Object.values(SCORE_CHIPS).join("\n");

  /**
   * Quantities both pages discuss. Each is checked for ONE rendered form, so
   * 0.0175 on one page and 0.018 on the other fails — which is the drift the
   * HARD RULE forbids, and was real: validationCopy rounded the genetic
   * simplex weight to 0.018 while the artifact and the sweep spec say 0.0175.
   */
  const SHARED_QUANTITIES = [
    { label: "understudy ROC (undrugged)", value: MEASURED.understudy.rocUndrugged, variants: ["0.61", "0.6098"] },
    { label: "progression ROC", value: MEASURED.progression.roc, variants: ["0.6751"] },
    { label: "publication-count ROC", value: MEASURED.publications.roc, variants: ["0.6657"] },
    { label: "biology + publications ROC", value: MEASURED.attention.publicationsPlusBiology, variants: ["0.6818"] },
    { label: "compound count ROC", value: MEASURED.tractability.compoundCount, variants: ["0.7648"] },
    { label: "removed novelty formula ROC", value: MEASURED.removedNoveltyFormula.roc, variants: ["0.3371"] },
    { label: "heuristic-v2 ROC", value: MEASURED.compoundTriage.heuristicV2, variants: ["0.52"] },
    { label: "Tanimoto ROC", value: MEASURED.compoundTriage.tanimoto, variants: ["0.66"] },
    { label: "repurposing ROC", value: MEASURED.repurposing.shipped, variants: ["0.91"] },
  ];

  test("each shared quantity has exactly one rendered form on both pages", () => {
    const problems = [];
    for (const q of SHARED_QUANTITIES) {
      // Both surfaces state it...
      if (!PAGE_TEXT.includes(q.value)) problems.push(`/methodology omits ${q.label} ${q.value}`);
      if (!validationText.includes(q.value)) problems.push(`/validation omits ${q.label} ${q.value}`);
      // ...and neither states a differently-rounded form of it. The variant
      // must be matched as a whole number: "0.72" is a substring of "0.721",
      // so a plain includes() reports every correct figure as a re-rounding.
      for (const v of q.variants) {
        const whole = new RegExp(`(?<!\\d)${v.replace(".", "\\.")}(?!\\d)`);
        if (whole.test(PAGE_TEXT)) problems.push(`/methodology re-rounds ${q.label} to ${v}`);
        if (whole.test(validationText)) problems.push(`/validation re-rounds ${q.label} to ${v}`);
      }
    }
    expect(problems).toEqual([]);
  });

  test("the genetic simplex weight is stated identically, not re-rounded", () => {
    // The specific drift this rule exists to catch.
    expect(MEASURED.geneticAlone.simplexWeight).toBe("0.0121");
    const bothSurfaces = `${PAGE_TEXT}\n${validationText}`;
    expect(bothSurfaces).toContain("0.0121");
    expect(bothSurfaces).not.toContain("0.012 on genetic");
    // Both weights are quoted at the artifact's own precision on both
    // surfaces, which is the drift this test exists for: 0.0175 became 0.018
    // on one page once, and four-decimal weights are where that happens.
    const t3w = task3.weights_comparison.fitted_simplex_cohort2;
    expect(MEASURED.geneticAlone.simplexWeight).toBe(String(t3w.genetic_association));
    expect(MEASURED.literatureSimplexWeight).toBe(String(t3w.literature));
  });

  test("the site descriptor and target-discovery copy are shared, not duplicated", () => {
    // seoConfig renders SITE_COPY / TARGET_DISCOVERY_COPY rather than its own
    // wording, so the title and the H1 cannot drift apart again.
    const seo = read("src/seoConfig.js");
    expect(seo).toMatch(/SITE_COPY\.title/);
    expect(seo).toMatch(/SITE_COPY\.h1/);
    expect(seo).toMatch(/TARGET_DISCOVERY_COPY\.(lead|seo)/);
    expect(SITE_COPY.title).not.toMatch(/AI/i);
    expect(SITE_COPY.h1).not.toMatch(/AI/i);
    expect(TARGET_DISCOVERY_COPY.lead).toMatch(/not opportunities/i);
    expect(read("src/TargetDiscoveryPage.jsx")).toMatch(/TARGET_DISCOVERY_COPY\.lead/);
  });
});

describe("the methodology page no longer contradicts itself", () => {
  test("the anti-hype policy is not refuted elsewhere in the same file", () => {
    // Line 438 used to label targets "underexplored opportunities" twenty
    // lines above the box forbidding exactly that word.
    expect(PAGE_TEXT).toMatch(/Anti-Hype Reporting Policy/i);
    expect(PAGE_TEXT).toMatch(/asserts that a target is novel, unpursued, or an opportunity/i);
    // The column that carried the contradiction is gone, by its own id.
    expect(page).not.toMatch(/col-novelty-metric/);
    expect(page).not.toMatch(/First-in-Class Potential/i);
    expect(page).toMatch(/col-understudy-score/);
    expect(page).toMatch(/col-progression-score/);
  });

  test("Criterion 03 states measured performance before the score bands", () => {
    const measuredAt = PAGE_TEXT.indexOf(MEASURED.compoundTriage.heuristicV2);
    const bandsAt = PAGE_TEXT.indexOf("Score Bands");
    expect(measuredAt).toBeGreaterThan(-1);
    expect(bandsAt).toBeGreaterThan(-1);
    expect(measuredAt).toBeLessThan(bandsAt);
  });

  test("Criterion 04 reports the split scores and the removed formula", () => {
    expect(PAGE_TEXT).toMatch(/Evidence strength score/);
    expect(PAGE_TEXT).toMatch(/Progression score/);
    expect(PAGE_TEXT).toContain(MEASURED.removedNoveltyFormula.roc);
    expect(PAGE_TEXT).toMatch(/below chance/i);
    // Task 4, 7 and 8 as the sweep requires.
    expect(PAGE_TEXT).toContain(MEASURED.attention.deltaRoc);
    expect(PAGE_TEXT).toContain(MEASURED.attention.deltaRocCiDiseases);
    expect(PAGE_TEXT).toContain(MEASURED.cancerStratification.nonCancerPublicationsOnly);
    // "Underpowered to tell" was the honest answer on one non-cancer disease.
    // With 89 it is a measured negative, and the page must not keep the
    // weaker-sounding phrasing that reads as an absence of evidence.
    expect(PAGE_TEXT).not.toMatch(/underpowered to tell/i);
    expect(PAGE_TEXT).toMatch(/does not hold/i);
    expect(PAGE_TEXT).toContain(MEASURED.cancerStratification.nonCancerDelta);
    expect(PAGE_TEXT).toContain(MEASURED.tractability.genePropertyDelta);
    expect(PAGE_TEXT).toContain(MEASURED.tractability.compoundCount);
    // The prior-chemistry score was withdrawn when its features fell below
    // the join gate. The page must say so, must not still advertise a column
    // that no longer renders, and must keep the objection that is now the
    // second reason the gate was not lowered to bring the score back.
    expect(PAGE_TEXT).toMatch(/was withdrawn|were withdrawn|withdrawn/i);
    expect(PAGE_TEXT).toMatch(/already picked/i);
    expect(PAGE_TEXT).toMatch(/last by construction/i);
    expect(PAGE_TEXT).toMatch(/choosing the threshold that\s*keeps the result/i);
    expect(PAGE_TEXT).toContain(MEASURED.tractability.joinRateGate);
    expect(PAGE_TEXT).toContain(MEASURED.tractability.tractabilityJoinRate);
  });

  test("the two repurposing engines are not conflated", () => {
    // Criterion 05 is the compound screen (heuristic-v2); Task 10 is the
    // target-side profile. The page must say which is which.
    expect(PAGE_TEXT).toMatch(/does not score compounds/i);
    expect(PAGE_TEXT).toContain(MEASURED.repurposing.shipped);
    expect(PAGE_TEXT).toContain(MEASURED.compoundTriage.ruleTableOnly);
  });

  test("ADME location is stated once and says backend", () => {
    expect(PAGE_TEXT).not.toMatch(/in-browser (RDKit|ADME)/i);
    expect(PAGE_TEXT).toMatch(/RDKit, which runs on the backend|calculated on the backend/i);
    // The claim matches the code: RDKit is initialised only on the server.
    expect(read("server/rdkitLoader.js")).toMatch(/run exclusively on the server/i);
    const srcImports = fs
      .readdirSync(path.join(repoRoot, "src"))
      .filter((n) => /\.jsx?$/.test(n) && !/\.test\./.test(n))
      // Import statements only. Prose may name @rdkit/rdkit — the panels do,
      // when saying what computes their alerts — without loading it here.
      .filter((n) => /^\s*import[^\n]*(@rdkit|\.\/rdkit)/m.test(read(`src/${n}`)));
    expect(srcImports).toEqual([]);
  });

  test("the sections the site never had are present and sourced", () => {
    expect(PAGE_TEXT).toMatch(/The Neglect Screen, And What It Is Not/i);
    expect(PAGE_TEXT).toMatch(/not opportunities/i);
    expect(PAGE_TEXT).toContain(MEASURED.cancerStratification.indiaCancerShareOfDalys);
    expect(PAGE_TEXT).toMatch(/not original to TargetForge/i);
    expect(PAGE_TEXT).toMatch(/Illuminating the Druggable Genome/i);
    // The link comes from the shared copy, so the href is checked there and
    // the rendered label is checked on the page.
    expect(NEGLECT_SCREEN_COPY.priorArtHref).toContain("pharos.nih.gov");
    expect(PAGE_TEXT).toContain(NEGLECT_SCREEN_COPY.priorArtLinkLabel);
    expect(page).toMatch(/NEGLECT_SCREEN_COPY\.priorArtHref/);
    // And the prominent pointer to the authoritative source.
    expect(PAGE_TEXT).toMatch(/authoritative source for every number/i);
    expect(page).toMatch(/methodology-validation-callout/);
  });

  test("the stale 'hypothesis generation' and in-progress benchmark are gone", () => {
    expect(PAGE_TEXT).not.toMatch(/hypothesis generation/i);
    expect(PAGE_TEXT).not.toMatch(/being rebuilt|in progress/i);
    // userFacingText, so the comment recording the removal does not count.
    expect(userFacingText(read("src/seoConfig.js"))).not.toMatch(/hypothesis generation/i);
  });
});

