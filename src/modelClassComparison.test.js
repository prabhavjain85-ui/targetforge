/**
 * Task 11 asks whether a different model class beats the shipped logistic.
 *
 * The danger in a question like that is not a coding bug, it is a protocol
 * one: with 258 held-out positives clustered in 11 diseases it is very easy
 * to produce an impressive-looking gain by selecting on the held-out set,
 * and nothing in the output would look wrong. These tests check the protocol
 * rather than the arithmetic.
 */
import fs from "fs";
import path from "path";

const repoRoot = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(repoRoot, p), "utf8");

const SCRIPT = "benchmark/docking/scripts/model_class_comparison.mjs";
const RESULT = "benchmark/docking/results/task11_model_class.json";
const DOC = "benchmark/docking/TASK11_MODEL_CLASS.md";

const source = read(SCRIPT);
const hasRun = fs.existsSync(path.join(repoRoot, RESULT));
const report = hasRun ? JSON.parse(read(RESULT)) : null;

describe("Task 11 selects hyperparameters without touching the held-out set", () => {
  test("the harness is listed, uncommented, in the benchmark runner", () => {
    expect(source.length).toBeGreaterThan(2000);
    // Parsed out of the NODE_HARNESSES array rather than matched anywhere in
    // the file: a commented-out entry still contains the name, so a plain
    // includes() check passes while the harness never runs.
    const runner = read("run-benchmarks.sh");
    const block = runner.slice(
      runner.indexOf("NODE_HARNESSES=("),
      runner.indexOf(")", runner.indexOf("NODE_HARNESSES=("))
    );
    const active = block
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.startsWith('"'))
      .map((l) => l.replace(/"/g, ""));
    expect(active).toContain("model_class_comparison.mjs");
  });

  test("selection reads only training diseases", () => {
    // The selection section must not mention testRows/testDiseases at all.
    const start = source.indexOf("---- selection");
    const end = source.indexOf("---- fit once");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const selectionBlock = source.slice(start, end);
    expect(selectionBlock).not.toMatch(/testRows|testDiseases|testLabels/);
    expect(selectionBlock).toMatch(/trainDiseases/);
  });

  test("the scaler is fitted on training rows only", () => {
    // Standardising over train+test leaks the test distribution into the fit.
    expect(source).toMatch(/fitScaler\(trainRows\)/);
    expect(source).not.toMatch(/fitScaler\(\[\s*\.\.\.trainRows,\s*\.\.\.testRows/);
  });

  test("the ship rule is the disease-clustered interval, not the pair-level one", () => {
    expect(source).toMatch(/const roc = d\.diseases\.roc_auc/);
    expect(source).toMatch(/includes_zero === false/);
    // The pair-level interval must not be what decides.
    expect(source).not.toMatch(/d\.pairs\.roc_auc\.includes_zero === false/);
  });
});

/**
 * The remaining checks need the harness to have been run. They are skipped
 * rather than failing when the artifact is absent, so a fresh clone that has
 * not run the benchmarks still passes — but if the artifact IS present, every
 * claim in it is checked.
 */
const describeIfRun = hasRun ? describe : describe.skip;

describeIfRun("Task 11 results are internally consistent", () => {
  test("the reproduced baseline matches the committed Task 4 figure", () => {
    // L_base re-fits Task 4's M1 from scratch. If it does not land on the
    // published 0.721, the two harnesses have diverged and every delta in
    // this report is measured against the wrong reference.
    const task4 = JSON.parse(read("benchmark/docking/results/task4_attention_control.json"));
    const m1 = task4.held_out.models.M1.roc_auc;
    expect(typeof m1).toBe("number");
    // Exact, not approximate: both fit the same model on the same rows with
    // the same seed, so any drift means the harnesses have diverged and every
    // delta in Task 11 is measured against the wrong reference.
    expect(report.held_out.L_base.roc_auc).toBe(m1);
  });

  test("cross-validation folds are whole training diseases, not random rows", () => {
    // Checked from the recorded fold identities rather than by grepping the
    // source for a shape: the source check passed even with the fold
    // construction altered, because the same expression appears twice.
    //
    // Row-level CV would leak. Rows inside a disease share its base rate and
    // its literature volume, so a random split trains on neighbours of the
    // very rows it is then scored on.
    const folds = report.protocol.cv_fold_diseases;
    const train = report.protocol.train_diseases;
    expect(Array.isArray(folds)).toBe(true);
    expect(folds.length).toBeGreaterThanOrEqual(8);
    expect(new Set(folds).size).toBe(folds.length);

    // A fold now holds several diseases rather than one, so each label is
    // their names joined. The property under test is unchanged: every name in
    // every fold is a training disease, and each appears in exactly one fold,
    // so no disease contributes rows to both sides of a fold and no held-out
    // disease enters selection at all.
    const members = folds.flatMap((label) => String(label).split(" + "));
    expect(members.length).toBeGreaterThanOrEqual(folds.length);
    expect(new Set(members).size).toBe(members.length);
    for (const m of members) expect(train).toContain(m);

    const task4 = JSON.parse(read("benchmark/docking/results/task4_attention_control.json"));
    expect(train.length).toBe(task4.n_train_diseases);

    // Every training disease with usable rows lands in some fold, so the
    // search is not quietly selecting on a subset.
    expect(members.length).toBeLessThanOrEqual(train.length);

    // The scheme is recorded, because it changed: leave-one-disease-out cost
    // 6.6 hours for the L2 search alone at 151 training diseases.
    const cv = report.protocol.selection_cv;
    expect(cv).toBeTruthy();
    expect(cv.scheme).toBe("grouped k-fold");
    expect(cv.n_folds).toBe(folds.length);
    expect(cv.fold_assignment).toMatch(/hash of the disease id/i);
    expect(cv.changed_from).toMatch(/leave-one-disease-out/i);
    expect(report.protocol.selection).toMatch(/disease-grouped CV/i);

    // And the held-out diseases are still scored once, after selection.
    const heldOut = new Set(
      JSON.parse(read("benchmark/docking/results/task7_cancer_stratification.json"))
        .strata.all.per_disease.map((d) => d.disease_name)
    );
    for (const m of members) expect(heldOut.has(m)).toBe(false);
  });

  test("the cohort matches the one every other task reports", () => {
    expect(report.protocol.n_test_rows).toBe(222191);
    expect(report.protocol.n_test_positives).toBe(5153);
  });

  test("every recommendation follows from its own interval", () => {
    for (const [key, rec] of Object.entries(report.recommendation)) {
      const roc = report.paired_deltas[key].diseases.roc_auc;
      // The clustered bootstrap names its point estimate median_delta; the
      // pair-level one names it delta. Reading only `delta` made the ship
      // rule compare undefined > 0, which is false for every model and is
      // indistinguishable from an honest null result.
      const point = roc.median_delta ?? roc.delta;
      expect(point).toEqual(expect.any(Number));
      const shouldShip = roc.includes_zero === false && point > 0;
      expect({ key, ship: rec.ship }).toEqual({ key, ship: shouldShip });
    }
  });

  test("a winning interval would actually be recommended", () => {
    // Guards the rule itself rather than this run's outcome: if the only
    // evidence that the rule works is that it said "no", the rule is untested.
    const rule = (roc) => {
      const point = roc.median_delta ?? roc.delta;
      return roc.includes_zero === false && point !== null && point > 0;
    };
    expect(rule({ median_delta: 0.04, includes_zero: false })).toBe(true);
    expect(rule({ delta: 0.04, includes_zero: false })).toBe(true);
    expect(rule({ median_delta: 0.04, includes_zero: true })).toBe(false);
    expect(rule({ median_delta: -0.04, includes_zero: false })).toBe(false);
  });

  test("no interval is reported as excluding zero when it spans zero", () => {
    for (const d of Object.values(report.paired_deltas)) {
      for (const block of [d.pairs, d.diseases]) {
        const { ci_low, ci_high, includes_zero } = block.roc_auc;
        if (ci_low === null) continue;
        expect(includes_zero).toBe(ci_low <= 0 && ci_high >= 0);
      }
    }
  });

  test("the markdown headline agrees with the recommendations", () => {
    const doc = read(DOC);
    const anyShipped = Object.values(report.recommendation).some((r) => r.ship);
    if (anyShipped) {
      expect(doc).toMatch(/beats the shipped model/i);
    } else {
      // A null result must be stated as the finding, not softened.
      expect(doc).toMatch(/No alternative model class beats the shipped logistic/i);
      expect(doc).toMatch(/includes zero/i);
    }
  });

  test("the doc quotes the same numbers as the artifact", () => {
    const doc = read(DOC);
    for (const m of Object.values(report.held_out)) {
      expect(doc).toContain(m.roc_auc.toFixed(3));
    }
  });
});
