/**
 * Generated prose may not contain a figure written as a literal.
 *
 * WHY THIS SHAPE, AND NOT THE OBVIOUS ONE
 *
 * The obvious guard is to read the generated assets and check that every
 * number in their prose appears in a committed artifact. That was built first
 * and it does not work. It was tested by planting the exact historical bug -
 * "solo held-out ROC-AUC 0.772" and "joined 72.8% of targets" back into
 * limitations.json - and it passed. The reason is that 0.772 genuinely occurs
 * in the artifacts: among thousands of per-disease AUCs and bootstrap bounds,
 * some value rounds to it. "Does this number appear somewhere in the
 * benchmark" is satisfied by almost any three-decimal figure, so it cannot
 * separate a stale compound-count figure from an unrelated per-disease one.
 * A green test that cannot fail on the bug it was written for is worse than no
 * test, so that version was discarded rather than committed.
 *
 * What every one of these defects actually had in common is narrower and
 * checkable: the figure was written into the BUILDER as a literal instead of
 * being read from an artifact. So this guards the source.
 *
 *   r3(0.772)                                    a literal wrapped in the
 *                                                rounding helper, so it reads
 *                                                as derived
 *   "joined 72.8% of targets"                    literal in prose
 *   "11 training diseases and tested on 11 held" literal in prose
 *   "the same 15-cancer / 7-non-cancer panel"    literal in prose
 *   "9 of the 10 contributing held-out diseases" literal in prose
 *
 * All five are caught by one rule: prose built in these scripts may not carry
 * a measurement-shaped number as a literal. It has to be interpolated from an
 * artifact. Constants that are genuinely not measurements are allowlisted
 * below with a reason each, because an allowlist that just silences a pattern
 * is how the next stale figure gets through.
 *
 * The claim-level assertions at the end cover what no numeric rule can: prose
 * like "untested outside oncology" carries no figure and was false for months.
 */
import fs from "fs";
import path from "path";

const repoRoot = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(repoRoot, p), "utf8");
const exists = (p) => fs.existsSync(path.join(repoRoot, p));

/** Scripts that write prose into generated assets. */
const PROSE_BUILDERS = [
  "scripts/build-screen-assets.mjs",
  "scripts/build-validation-provenance.mjs",
];

/** Generated files whose prose reaches a user. */
const GENERATED_ASSETS = [
  "server/data/screen/limitations.json",
  "src/shared/screenLimitations.generated.json",
  "server/data/novelty/fitted-m1-weights.json",
  "server/data/novelty/fitted-simplex-weights.json",
  "server/data/novelty/fitted-repurposing-weights.json",
];

/**
 * Numbers that are not measurements. Each carries its reason: a bare pattern
 * wide enough to cover these would also hide a real stale figure.
 */
const ALLOWED = new Map([
  ["21.04", "Open Targets release identifier"],
  ["26.09", "Open Targets release identifier"],
  ["2021", "calendar year"],
  ["2026", "calendar year"],
  ["2.1.1", "gnomAD version in a feature-provenance string"],
  ["21Q2", "DepMap release identifier"],
  ["100", "the 0-100 range a presentation score is rescaled onto"],
  ["95", "confidence level of an interval, not a measured value"],
  ["0.15", "cap on the superseded formula's drug-count bonus: a property of the formula being replaced, not a measurement of it"],
  ["0.35", "weight the superseded formula placed on clinical evidence, same reason"],
  ["0.05", "the overall-score threshold the repurposing profile filters on"],
  ["70", "the join-rate gate, stated as a percentage of a rule rather than a measured rate"],
  ["24", "hours, in a cache note"],
  // "10", "25" and "50" were listed here as list lengths and are deliberately
  // NOT allowed. With "10" allowed, the rule went blind to "9 of the 10
  // contributing held-out diseases" - one of the exact defects it was written
  // to catch. A list length in prose must be interpolated like anything else.
]);

/** A number that looks like a measurement rather than a structural constant. */
const MEASUREMENT = /\d+\.\d{2,}|\b\d{2,}(?:\.\d+)?%|\b\d{2,}\b/g;

/** Remove comments, so corrected prose in docblocks is not re-reported. */
function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^[ \t]*\/\/.*$/gm, "");
}

/**
 * String and template literals, with their interpolation bodies kept, since
 * `${r3(0.772)}` hid a literal inside an interpolation.
 */
function stringLiterals(src) {
  const out = [];
  const re = /`(?:[^`\\]|\\.)*`|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;
  let m;
  while ((m = re.exec(src))) out.push({ text: m[0], index: m.index });
  return out;
}

/** Context around an offender, so a failure names the line rather than a number. */
function lineOf(src, index) {
  return src.slice(0, index).split("\n").length;
}

describe("generated prose carries no figure written as a literal", () => {
  for (const builder of PROSE_BUILDERS) {
    test(`${builder} interpolates its figures`, () => {
      expect(exists(builder)).toBe(true);
      const src = stripComments(read(builder));
      const offenders = [];

      for (const lit of stringLiterals(src)) {
        // Paths, ids and keys are strings too; their digits are not figures.
        if (/^['"`][a-z0-9_\-/.]+['"`]$/i.test(lit.text) && !/\s/.test(lit.text)) continue;
        // "Task 10" is a reference to a benchmark task, not a quantity. Removed
        // before scanning rather than allowlisted as the bare number 10, which
        // would also have hidden "9 of the 10 contributing held-out diseases".
        const scanned = lit.text.replace(/\bTasks?\s+\d+/g, "Task");
        for (const token of scanned.match(MEASUREMENT) || []) {
          const bare = token.replace(/%$/, "");
          if (ALLOWED.has(bare) || ALLOWED.has(token)) continue;
          offenders.push(
            `${builder}:${lineOf(src, lit.index)} — "${token}" in ${lit.text.slice(0, 70)}`
          );
        }
      }

      // Numeric FIELDS, not just prose. `soloHeldOutRocAuc: 0.772` and
      // `benchmarkCohortJoinRate: 0.728` were shipped in the effort asset as
      // data, which the string scan above cannot see — and a figure presented
      // as data rather than prose is if anything the more trusted of the two.
      const fieldLiteral = /^\s*([A-Za-z_][\w]*)\s*:\s*(-?\d+\.\d{2,}|-?\d{3,})\s*,?\s*$/;
      src.split("\n").forEach((line, i) => {
        const m = line.match(fieldLiteral);
        if (!m) return;
        const [, key, value] = m;
        if (ALLOWED.has(value)) return;
        // Schema versions and scales are structure, not measurement.
        if (/^(schemaVersion|pub_count_scale|drug_count_scale|version)$/.test(key)) return;
        offenders.push(`${builder}:${i + 1} — numeric field ${key}: ${value}`);
      });

      expect(offenders).toEqual([]);
    });
  }

  test("the rule bites: a literal figure in builder prose is reported", () => {
    // A guard this permissive could pass vacuously. This proves it does not,
    // by running the same check over the exact historical defects.
    const planted = [
      '`entering the clinic (solo held-out ROC-AUC ${r3(0.772)}), and declined`',
      '"Open Targets 21.04 tractability joined 72.8% of targets in the benchmark"',
      '"Fitted on 11 training diseases and tested on 11 held out"',
      '"the same 15-cancer / 7-non-cancer panel Task 7 stratified"',
      '"and 9 of the 10 contributing held-out diseases were cancers"',
    ];
    for (const sample of planted) {
      const found = (sample.match(MEASUREMENT) || []).filter(
        (t) => !ALLOWED.has(t.replace(/%$/, "")) && !ALLOWED.has(t)
      );
      expect(found.length).toBeGreaterThan(0);
    }
  });

  test("and it does not fire on prose that interpolates", () => {
    // The corrected forms must pass, or the rule is unusable and would be
    // worked around rather than obeyed.
    const corrected = [
      "`entering the clinic (solo held-out ROC-AUC ${r3(compoundCountSoloRoc)}), and declined`",
      "`joined ${(tractabilityJoin * 100).toFixed(1)}% of targets in the Task 8 benchmark`",
      "`Fitted on ${task10.n_train_diseases} training diseases and tested on ${task10.n_test_diseases} held out`",
    ];
    for (const sample of corrected) {
      const found = (sample.match(MEASUREMENT) || []).filter(
        (t) => !ALLOWED.has(t.replace(/%$/, "")) && !ALLOWED.has(t)
      );
      expect(found).toEqual([]);
    }
  });
});

describe("the claims in generated prose are the ones the artifacts support", () => {
  // What no numeric rule can reach: "untested outside oncology" has no figure
  // in it and was false from the moment Task 7 was re-run on 300 diseases.
  const task7 = JSON.parse(read("benchmark/docking/results/task7_cancer_stratification.json"));

  const collect = (value, out) => {
    if (typeof value === "string") out.push(value);
    else if (Array.isArray(value)) value.forEach((v) => collect(v, out));
    else if (value && typeof value === "object") Object.values(value).forEach((v) => collect(v, out));
    return out;
  };
  const allProse = GENERATED_ASSETS.filter(exists)
    .map((f) => collect(JSON.parse(read(f)), []).join("\n"))
    .join("\n");

  test("the assets exist and carry prose to check", () => {
    expect(allProse.length).toBeGreaterThan(2000);
  });

  test("no asset still calls the non-cancer result untested", () => {
    expect(task7.verdict_label).toBe("oncology-specific");
    expect(task7.strata.non_cancer.n_diseases_with_cohort2_data).toBeGreaterThan(50);
    expect(allProse).not.toMatch(/outside oncology this (score|ranking) is untested/i);
    expect(allProse).not.toMatch(/untested outside oncology/i);
    expect(allProse).not.toMatch(/single non-cancer disease/i);
    expect(allProse).not.toMatch(/the one non-cancer disease/i);
    expect(allProse).not.toMatch(/as unvalidated/i);
  });

  test("no asset still describes the 22-disease panel", () => {
    expect(allProse).not.toMatch(/15-cancer/);
    expect(allProse).not.toMatch(/\b11 training diseases\b/);
    expect(allProse).not.toMatch(/\b11 held out\b/);
    expect(allProse).not.toMatch(/9 of the 10\b/);
  });

  test("no asset advertises the withdrawn prior-chemistry score", () => {
    expect(allProse).not.toMatch(/prior-chemistry (score|column) is now shipped/i);
    expect(allProse).not.toMatch(/0\.7894/);
  });
});
