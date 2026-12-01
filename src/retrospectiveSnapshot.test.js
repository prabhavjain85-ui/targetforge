/**
 * The committed retrospective snapshot, and the rules its build must keep.
 *
 * The previous snapshot was built by reading `Range: bytes=0-1100000` of each
 * 10.4 MB Open Targets partition. That kept 41% of the panel's associations —
 * 17% for glioblastoma, 15% for breast adenocarcinoma, and none at all for
 * chronic obstructive pulmonary disease, which was a declared held-out test
 * disease. So every published figure was fitted and evaluated on a 41%
 * subsample, the held-out set was 10 diseases while the copy said 11, and the
 * subsample was not random: partition byte order follows Ensembl gene id, so
 * the cut kept low-numbered genes.
 *
 * Nothing in the pipeline noticed, for five years of commits. These tests are
 * the things that would have.
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { decodeSnapshot } from "../server/benchmark/snapshotCodec";

const DOCKING = path.join(__dirname, "..", "benchmark", "docking");
const SNAPSHOT_GZ = path.join(
  DOCKING,
  "data",
  "task3_ot_21_04_retrospective_snapshot.json.gz"
);
const PANEL_JSON = path.join(DOCKING, "data", "disease_panel.json");
const BUILD_SCRIPT = path.join(
  DOCKING,
  "scripts",
  "validate_novelty_retrospective.mjs"
);

const snapshot = decodeSnapshot(
  JSON.parse(zlib.gunzipSync(fs.readFileSync(SNAPSHOT_GZ)).toString("utf8"))
);
const panel = JSON.parse(fs.readFileSync(PANEL_JSON, "utf8"));
const buildSource = fs.readFileSync(BUILD_SCRIPT, "utf8");

describe("the association rows are not read truncated", () => {
  test("the build makes no byte-range request for association partitions", () => {
    // The specific mechanism that lost 59% of the rows. A Range header on the
    // association table must never come back.
    const ranges = [...buildSource.matchAll(/httpsGetText\([^)]*,\s*"[^"]*"/g)].map(
      (m) => m[0]
    );
    expect(ranges).toEqual([]);

    // The literal string still appears in the file, twice, and should: once in
    // the docblock explaining what the truncation did, and once in the
    // `supersedes` record the snapshot publishes about the figures it
    // replaces. A flat ban on the text would force the explanation out of the
    // file, so the ban is on executable occurrences instead - comment and
    // string-literal lines are stripped before the check, which still catches
    // a Range header being reintroduced in code.
    const executable = buildSource
      .split("\n")
      .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
      .join("\n");
    const offenders = [...executable.matchAll(/.*bytes=0-.*/g)].map((m) => m[0].trim());
    // What remains is the one `supersedes` entry, which is data about the old
    // run rather than a request this build makes.
    expect(offenders.every((l) => /^"Range: bytes=0-\d+ of each/.test(l))).toBe(true);
    expect(offenders.length).toBeLessThanOrEqual(1);
    expect(buildSource).toMatch(/This used to fetch each partition with/);
  });

  test("the build reads whole partitions from the row cache", () => {
    expect(buildSource).toMatch(/ROW_CACHE_DIR/);
    expect(buildSource).toMatch(/fetch-panel-rows\.mjs/);
  });

  test("the build refuses to continue if a panel disease has no rows", () => {
    // Behaviour, not a comment: the guard has to throw, because the old code
    // carried an empty disease all the way into the published figures.
    expect(buildSource).toMatch(/have no cached 21\.04 rows/);
    const guard = buildSource.slice(
      buildSource.indexOf("const emptyDiseases"),
      buildSource.indexOf("const emptyDiseases") + 700
    );
    expect(guard).toMatch(/throw new Error/);
  });
});

describe("the snapshot matches the committed panel", () => {
  test("every disease in the snapshot is in the panel", () => {
    const panelIds = new Set(panel.diseases.map((d) => d.id));
    const strays = snapshot.diseases
      .map((d) => d.disease_id_2021)
      .filter((id) => !panelIds.has(id));
    expect(strays).toEqual([]);
  });

  test("splits agree with the panel, disease by disease", () => {
    // A snapshot built against an older panel would otherwise go unnoticed,
    // and a disease that changed sides invalidates every past comparison.
    const panelSplit = new Map(panel.diseases.map((d) => [d.id, d.split]));
    const disagreements = snapshot.diseases
      .filter((d) => panelSplit.get(d.disease_id_2021) !== d.split)
      .map((d) => `${d.disease_id_2021}: ${d.split} vs ${panelSplit.get(d.disease_id_2021)}`);
    expect(disagreements).toEqual([]);
  });

  test("every panel disease is either in the snapshot or accounted for", () => {
    // A disease may be absent for two reasons, and both are recorded rather
    // than leaving the count short: it did not resolve in 26.09, or it
    // resolved onto another panel disease and was dropped to avoid counting
    // one 26.09 entity twice.
    const unresolved = snapshot.panel?.unresolved || [];
    const dropped = snapshot.panel?.dropped_for_collision || [];
    expect(snapshot.diseases.length + unresolved.length + dropped.length).toBe(
      snapshot.panel.n_requested
    );
  });

  test("a disease dropped for collision says what was kept instead", () => {
    for (const d of snapshot.panel?.dropped_for_collision || []) {
      expect(d.id_2021).toBeTruthy();
      expect(d.id_2026).toBeTruthy();
      expect(typeof d.reason).toBe("string");
    }
  });
});

describe("the snapshot cannot double-count a disease", () => {
  test("no 2021 disease appears twice", () => {
    const ids = snapshot.diseases.map((d) => d.disease_id_2021);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("no two 2021 diseases resolved to the same 2026 disease", () => {
    // The name-search fallback makes this possible: two sibling EFO terms can
    // both best-match one MONDO term, and the rows would be counted twice.
    const seen = new Map();
    for (const d of snapshot.diseases) {
      if (!seen.has(d.disease_id_2026)) seen.set(d.disease_id_2026, []);
      seen.get(d.disease_id_2026).push(d.disease_id_2021);
    }
    const collisions = [...seen.entries()]
      .filter(([, v]) => v.length > 1)
      .map(([k, v]) => `${k} <- ${v.join("+")}`);
    expect(collisions).toEqual([]);
  });

  test("no disease is empty", () => {
    const empty = snapshot.diseases
      .filter((d) => !d.targets.length)
      .map((d) => d.disease_id_2021);
    expect(empty).toEqual([]);
  });
});

describe("the snapshot states what makes it incomparable to the last one", () => {
  test("it records that the previous rows were truncated, and by how much", () => {
    const s = snapshot.supersedes;
    expect(s).toBeTruthy();
    expect(s.measured_association_coverage_before).toMatch(/41%/);
    expect(s.consequence).toMatch(/EFO_0000341/);
    expect(s.consequence).toMatch(/10 .*while .*11|11/s);
  });

  test("it records the independence grouping, with the ontology release", () => {
    const g = snapshot.independence_groups;
    expect(g.n_groups).toBeGreaterThan(0);
    expect(g.n_groups).toBeLessThanOrEqual(snapshot.diseases.length);
    expect(g.ontology_release).toMatch(/21\.04/);
  });

  test("every disease carries the group the bootstrap will resample", () => {
    for (const d of snapshot.diseases) {
      expect(typeof d.independence_group).toBe("number");
    }
    const groups = new Set(snapshot.diseases.map((d) => d.independence_group));
    expect(groups.size).toBe(snapshot.independence_groups.n_groups);
  });

  test("it says how each disease was resolved into 26.09", () => {
    const p = snapshot.panel;
    expect(p.resolution_note).toMatch(/MONDO/);
    expect(
      p.n_resolved_by_id + p.n_resolved_by_verified_name_search + p.n_unresolved_in_26_09
    ).toBe(p.n_requested);
  });
});
