/**
 * The disease panel.
 *
 * The panel is the binding constraint on every model figure in this
 * repository: rows cluster into diseases, so the effective sample for
 * generalisation is the number of held-out disease clusters, not the number of
 * rows. Two things about it therefore have to be true and stay true.
 *
 * First, the committed panel must be what the selection rule produces. A panel
 * that can be edited by hand is a panel that can be edited toward whatever
 * makes a score look good, and nothing downstream would show it.
 *
 * Second, no disease that was held out may become a training disease. Figures
 * have already been published against the previous test split; moving a
 * disease across would invalidate every one of those comparisons silently.
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import {
  selectPanel,
  isMeasurementTrait,
  NON_DISEASE_THERAPEUTIC_AREAS,
  PUBLISHED_PANEL,
  MIN_TARGETS,
} from "../server/benchmark/diseasePanelSelection";

const DATA = path.join(__dirname, "..", "benchmark", "docking", "data");
const committed = JSON.parse(
  fs.readFileSync(path.join(DATA, "disease_panel.json"), "utf8")
);
const readGz = (name) =>
  JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(DATA, name))).toString("utf8"));
const index = readGz("ot_21_04_disease_index.json.gz");
const meta = readGz("ot_21_04_disease_meta.json.gz");
const draw = (size) => selectPanel(index, size, meta);

const splitKey = (panel) =>
  panel.diseases
    .map((d) => `${d.id}:${d.split}`)
    .sort()
    .join(",");

describe("the committed panel is what the rule produces", () => {
  test("re-running the selection reproduces it exactly", () => {
    const fresh = draw(committed.selection.target_size);
    expect(splitKey(fresh)).toBe(splitKey(committed));
  });

  test("the draw is seeded, so it is the same every time", () => {
    const a = draw(committed.selection.target_size);
    const b = draw(committed.selection.target_size);
    expect(splitKey(a)).toBe(splitKey(b));
  });

  test("a different target size gives a different panel", () => {
    // Guards the opposite failure: a selection that ignores its inputs and
    // returns a constant would pass the two tests above.
    const smaller = draw(60);
    expect(smaller.diseases).toHaveLength(60);
    expect(splitKey(smaller)).not.toBe(splitKey(committed));
  });
});

describe("the published diseases keep the splits they were published under", () => {
  test("every one of the 22 is still in the panel", () => {
    const ids = new Set(committed.diseases.map((d) => d.id));
    const missing = PUBLISHED_PANEL.filter((d) => !ids.has(d.id)).map((d) => d.id);
    expect(missing).toEqual([]);
  });

  test("none of them changed side", () => {
    const byId = new Map(committed.diseases.map((d) => [d.id, d]));
    const moved = PUBLISHED_PANEL.filter(
      (d) => byId.get(d.id).split !== d.split
    ).map((d) => `${d.id}: ${d.split} -> ${byId.get(d.id).split}`);
    expect(moved).toEqual([]);
  });

  test("they are marked as pinned, not as drawn", () => {
    const byId = new Map(committed.diseases.map((d) => [d.id, d]));
    for (const d of PUBLISHED_PANEL) {
      expect(byId.get(d.id).source).toBe("published_panel_pinned");
    }
  });
});

describe("the panel is well formed", () => {
  test("no disease appears twice", () => {
    const ids = committed.diseases.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("every disease is on exactly one side, and the split is near even", () => {
    const sides = new Set(committed.diseases.map((d) => d.split));
    expect([...sides].sort()).toEqual(["test", "train"]);
    expect(committed.n_train + committed.n_test).toBe(committed.n_diseases);
    // Within one disease of even. A lopsided split would quietly shrink
    // whichever side is smaller, which is the number the intervals depend on.
    expect(Math.abs(committed.n_train - committed.n_test)).toBeLessThanOrEqual(
      2
    );
  });

  test("drawn diseases clear the association floor", () => {
    const drawn = committed.diseases.filter(
      (d) => d.source === "stratified_hash_draw"
    );
    expect(drawn.length).toBeGreaterThan(0);
    for (const d of drawn) {
      expect(d.n_targets_2021).toBeGreaterThanOrEqual(MIN_TARGETS);
    }
  });

  test("the draw is spread across strata, not concentrated in one", () => {
    const counts = new Map();
    for (const d of committed.diseases) {
      if (d.stratum === null) continue;
      counts.set(d.stratum, (counts.get(d.stratum) || 0) + 1);
    }
    expect(counts.size).toBe(committed.selection.n_strata);
    const sizes = [...counts.values()];
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(2);
  });
});

describe("the panel records what it cannot claim", () => {
  test("the frame limit is stated, because it is not a sample of all diseases", () => {
    expect(committed.selection.frame_limit).toMatch(/not a sample of/i);
    expect(committed.selection.frame_limit).toMatch(/partitions/i);
  });

  test("the parent/child overlap limit is stated", () => {
    expect(committed.selection.overlap_limit).toMatch(/not independent/i);
  });

  test("the index it was drawn from is identified, with its coverage", () => {
    expect(committed.index_partitions_indexed).toBeGreaterThan(0);
    expect(committed.index_partitions_indexed).toBeLessThanOrEqual(
      committed.index_partitions_total
    );
    // The index used to report the number of partitions requested rather than
    // the number that succeeded, so a frame built from 78 claimed 80.
    expect(committed.index_partitions_indexed).toBe(
      index.n_partitions_indexed
    );
    expect(index.partitions).toHaveLength(index.n_partitions_indexed);
  });
});

describe("measurement traits are kept out of the panel", () => {
  const metaById = new Map(meta.terms.map((t) => [t.id, t]));

  test("no panel disease is a measurement trait", () => {
    const traits = committed.diseases
      .filter((d) => isMeasurementTrait(metaById.get(d.id)))
      .map((d) => `${d.id} (${metaById.get(d.id)?.name})`);
    expect(traits).toEqual([]);
  });

  test("the terms that were excluded are listed, with their areas", () => {
    // Listed rather than merely counted: "infection" and "anxiety" are among
    // them, because Open Targets files them under biological process and
    // phenotype. Whether that is the right call is arguable, and the only way
    // it stays arguable is if the list is visible.
    expect(committed.n_traits_excluded_from_frame).toBeGreaterThan(0);
    expect(committed.traits_excluded_from_frame).toHaveLength(
      committed.n_traits_excluded_from_frame
    );
    for (const t of committed.traits_excluded_from_frame) {
      expect(typeof t.name === "string" || t.name === null).toBe(true);
      expect(Array.isArray(t.therapeutic_areas_2021)).toBe(true);
      expect(isMeasurementTrait(metaById.get(t.id))).toBe(true);
    }
  });

  test("the known traits are classified as traits", () => {
    // Named cases from the panel that provoked this rule. Each returned zero
    // acquisitions, by construction rather than by measurement.
    for (const id of [
      "EFO_0005090", // basophil count
      "EFO_0004703", // age at menarche
      "EFO_0005409", // fat body mass
      "EFO_0004847", // age at onset
      "EFO_0002546", // abnormal glucose tolerance
    ]) {
      expect({ id, trait: isMeasurementTrait(metaById.get(id)) }).toEqual({
        id,
        trait: true,
      });
    }
  });

  test("real diseases are not classified as traits", () => {
    for (const id of [
      "EFO_0000249", // Alzheimer's disease
      "EFO_0000222", // acute myeloid leukemia
      "EFO_0000341", // chronic obstructive pulmonary disease
      "EFO_0000764", // HIV infection
    ]) {
      expect({ id, trait: isMeasurementTrait(metaById.get(id)) }).toEqual({
        id,
        trait: false,
      });
    }
  });

  test("a term is excluded only when EVERY area is a non-disease one", () => {
    // Excluding on "any" would drop real diseases that also sit under a
    // phenotype area, which is the more damaging error: a trait left in adds
    // one all-negative cluster, a disease dropped removes a real one.
    const mixed = {
      therapeuticAreas: ["EFO_0001444", "MONDO_0045024"],
    };
    expect(isMeasurementTrait(mixed)).toBe(false);
    expect(isMeasurementTrait({ therapeuticAreas: ["EFO_0001444"] })).toBe(true);
  });

  test("a term with no therapeutic area is excluded", () => {
    expect(isMeasurementTrait({ therapeuticAreas: [] })).toBe(true);
    expect(isMeasurementTrait(undefined)).toBe(true);
  });

  test("the non-disease areas are the three Open Targets uses", () => {
    expect([...NON_DISEASE_THERAPEUTIC_AREAS].sort()).toEqual([
      "EFO_0000651",
      "EFO_0001444",
      "GO_0008150",
    ]);
  });

  test("selecting without the metadata fails rather than quietly keeping traits", () => {
    expect(() => selectPanel(index, 50)).toThrow(/disease metadata/i);
  });
});
