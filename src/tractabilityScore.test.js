/**
 * The shipped tractability score (Task 8's M5).
 *
 * The decision this file guards is that a target with no Open Targets 21.04
 * tractability record scores **null, never zero**. Imputing zero would rank
 * an unrecorded target as though no compounds existed for it — flattering
 * exactly the understudied targets the app is most often used to look at,
 * and the benchmark figure was measured on effort-known rows with nothing
 * imputed, so a zero-filling implementation would not be the model that was
 * measured.
 */
import {
  tractabilitySignal,
  pre2021EffortFor,
  TRACTABILITY_PERFORMANCE,
  TRACTABILITY_COVERAGE,
} from "../server/noveltyScore";

const weights = require("../server/data/novelty/fitted-tractability-weights.json");
const task8 = require("../benchmark/docking/results/task8_tractability.json");

const BIOLOGY = {
  genetic_association: 0.6,
  genetic_literature: 0.2,
  somatic_mutation: 0.4,
  overall: 0.5,
  literature: 0.3,
  affected_pathway: 0.1,
  animal_model: 0.2,
  rna_expression: 0.3,
};

const FULL_EFFORT = {
  hqCompounds: 12,
  smClinicalPrecedence: 1,
  abClinicalPrecedence: 0,
  smPredictedTractable: 1,
  smGenomeMember: 1,
};

describe("unknown prior chemistry scores null, never zero", () => {
  test("no effort record at all", () => {
    expect(tractabilitySignal(BIOLOGY, 100, null)).toBeNull();
    expect(tractabilitySignal(BIOLOGY, 100, undefined)).toBeNull();
  });

  test("a partial record is still unknown", () => {
    // The model was never measured with some of its effort inputs missing,
    // so a partial join must not be silently completed.
    for (const key of Object.keys(FULL_EFFORT)) {
      const partial = { ...FULL_EFFORT };
      delete partial[key];
      expect({ missing: key, score: tractabilitySignal(BIOLOGY, 100, partial) }).toEqual({
        missing: key,
        score: null,
      });
    }
  });

  test("a complete record scores a number in range", () => {
    const score = tractabilitySignal(BIOLOGY, 100, FULL_EFFORT);
    expect(typeof score).toBe("number");
    expect(score).toBeGreaterThanOrEqual(0);
    expect(score).toBeLessThanOrEqual(100);
  });

  test("zero recorded compounds is a real score, distinct from unknown", () => {
    // The distinction the whole design rests on: a target KNOWN to have no
    // compounds is scoreable; a target with no record is not.
    const known = tractabilitySignal(BIOLOGY, 100, { ...FULL_EFFORT, hqCompounds: 0 });
    expect(typeof known).toBe("number");
    expect(tractabilitySignal(BIOLOGY, 100, null)).toBeNull();
  });

  test("more prior chemistry scores higher, which is what the model learned", () => {
    // Stated as a property rather than a hardcoded value: the gain comes from
    // effort terms, so the score must rise with them. If this inverts, the
    // coefficients or the scaling have been wired up wrongly.
    const few = tractabilitySignal(BIOLOGY, 100, { ...FULL_EFFORT, hqCompounds: 0 });
    const many = tractabilitySignal(BIOLOGY, 100, { ...FULL_EFFORT, hqCompounds: 80 });
    expect(many).toBeGreaterThan(few);
  });
});

describe("the shipped asset matches the measurement it claims", () => {
  test("weights come from the shippable block, not the unshippable M3", () => {
    const s = task8.shippable_runtime_model;
    expect(weights.id).toBe("tractability-m5");
    expect(weights.intercept).toBe(s.fitted.intercept);
    expect(weights.feature_order).toEqual(s.fitted.featureNames);
    // M3 scores higher but cannot be computed at runtime; it must not be
    // what shipped.
    expect(weights.feature_order).not.toContain("pli");
    expect(weights.feature_order).not.toContain("loeuf");
    expect(weights.feature_order.some((f) => f.startsWith("depmap_"))).toBe(false);
    expect(weights.feature_order.some((f) => f.startsWith("gtex_"))).toBe(false);
  });

  test("published figures are the effort-known ones, not the imputed ones", () => {
    const s = task8.shippable_runtime_model;
    expect(TRACTABILITY_PERFORMANCE.rocAuc).toBe(s.models.M5_known.roc_auc);
    expect(weights.comparators.evidenceModelOnSameRows).toBe(s.models.M1_known.roc_auc);
    // The baseline must be the one refitted on the same rows. Comparing to
    // the full-cohort M1 would credit the cohort restriction to the model.
    expect(weights.comparators.evidenceModelOnSameRows).not.toBe(
      task8.held_out.models.M1.roc_auc
    );
  });

  test("the gain still clears the ship rule", () => {
    const g = weights.gainOverEvidenceModel;
    expect(g.excludesZero).toBe(true);
    expect(g.rocAucDelta).toBeGreaterThan(0);
    expect(g.ciPairs[0]).toBeGreaterThan(0);
  });

  test("coverage is published, because 28% of targets cannot be scored", () => {
    expect(TRACTABILITY_COVERAGE.fractionOfCohort).toBeLessThan(1);
    expect(TRACTABILITY_COVERAGE.fractionOfCohort).toBeGreaterThan(0.5);
    expect(TRACTABILITY_COVERAGE.note).toMatch(/not zero/i);
  });

  test("the asset says plainly that this is not a biology measure", () => {
    expect(weights.whatThisIsNot).toMatch(/not a measure of biology/i);
    expect(weights.whatThisIsNot).toMatch(/already picked/i);
  });
});

describe("the effort lookup", () => {
  test("returns null for an unknown gene and a record for a known one", () => {
    expect(pre2021EffortFor(null)).toBeNull();
    expect(pre2021EffortFor("ENSG_DOES_NOT_EXIST")).toBeNull();
    const known = pre2021EffortFor("ENSG00000004948");
    expect(known).not.toBeNull();
    expect(typeof known.hqCompounds).toBe("number");
  });
});
