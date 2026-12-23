/**
 * The fragment library is a new scope for this pipeline, and the ways it can go
 * wrong are specific: a snapshot that drifts from the Rule-of-Three thresholds
 * the app enforces, an additive exclusion list that silently stops firing and
 * readmits glycerol as a "proven binder", or a record shape that diverges from
 * the other two libraries and breaks the shared screening path.
 *
 * These pin all three, plus the loader contract.
 */
import fs from "fs";
import path from "path";

import {
  hasLibrary,
  listCompoundLibraries,
  resolveLibraryId,
  loadCompoundLibrary,
} from "../server/compoundLibraries";
import {
  RULE_OF_THREE,
  ruleOfThreeCompliance,
  isFragmentLibrary,
  scorePerHeavyAtom,
} from "../server/fragmentCriteria";
import { prefilterApprovedDrug } from "../server/repurposingScreen";

const SNAPSHOT = path.join(process.cwd(), "server", "data", "fragmentLibrary.json");
const EXCLUSIONS = path.join(
  process.cwd(),
  "server",
  "data",
  "fragments",
  "pdb-additive-exclusions.json"
);

const readSnapshot = () => JSON.parse(fs.readFileSync(SNAPSHOT, "utf8"));
const CLINICAL = path.join(process.cwd(), "server", "data", "clinicalLibrary.json");

describe("fragment library registration", () => {
  test("is registered and resolvable", () => {
    expect(hasLibrary("fragments")).toBe(true);
    expect(resolveLibraryId("fragments")).toBe("fragments");
  });

  test("appears in the picker with source and licence for both upstreams", () => {
    const lib = listCompoundLibraries().find((l) => l.id === "fragments");
    expect(lib).toBeTruthy();
    expect(lib.label).toMatch(/fragment/i);
    // Both data sources must be attributed, not just one.
    expect(lib.source).toMatch(/PDB/i);
    expect(lib.source).toMatch(/ChEMBL/i);
    expect(lib.license).toMatch(/CC BY-SA/i);
    expect(lib.license).toMatch(/CC0|public domain/i);
  });

  test("the description says fragments are not screened for potency", () => {
    const lib = listCompoundLibraries().find((l) => l.id === "fragments");
    expect(lib.description).toMatch(/weak|efficiency|growth/i);
  });
});

describe("fragment snapshot", () => {
  test("schema parity with the clinical library", () => {
    const frag = readSnapshot();
    const clinical = JSON.parse(fs.readFileSync(CLINICAL, "utf8"));
    for (const key of [
      "schemaVersion",
      "id",
      "label",
      "description",
      "source",
      "license",
      "generatedAt",
      "selection",
      "counts",
      "compounds",
    ]) {
      expect(frag).toHaveProperty(key);
    }
    expect(frag.counts).toHaveProperty("scanned");
    expect(frag.counts).toHaveProperty("rejected");
    expect(frag.counts).toHaveProperty("kept");
    expect(frag.counts.kept).toBe(frag.compounds.length);

    // Record shape must match the other libraries, or the shared screening path
    // starts reading undefined properties.
    const clinicalKeys = Object.keys(clinical.compounds[0]).sort();
    for (const row of frag.compounds.slice(0, 50)) {
      for (const key of clinicalKeys) {
        expect(row).toHaveProperty(key);
      }
      expect(typeof row.id).toBe("string");
      expect(typeof row.name).toBe("string");
      expect(typeof row.smiles).toBe("string");
      expect(typeof row.mw).toBe("number");
      expect(typeof row.tpsa).toBe("number");
    }
  });

  test("the snapshot's thresholds match the ones the app enforces", () => {
    const sel = readSnapshot().selection;
    expect(sel.maxMolecularWeight).toBe(RULE_OF_THREE.maxMolecularWeight);
    expect(sel.maxClogP).toBe(RULE_OF_THREE.maxClogP);
    expect(sel.maxHBondDonors).toBe(RULE_OF_THREE.maxHBondDonors);
    expect(sel.maxHBondAcceptors).toBe(RULE_OF_THREE.maxHBondAcceptors);
    expect(sel.maxRotatableBonds).toBe(RULE_OF_THREE.maxRotatableBonds);
    expect(sel.maxTPSA).toBe(RULE_OF_THREE.maxTPSA);
  });

  test("every compound passes the stated Ro3 thresholds", () => {
    const { compounds } = readSnapshot();
    expect(compounds.length).toBeGreaterThan(200);
    const offenders = compounds.filter((c) => !ruleOfThreeCompliance(c).compliant);
    expect(offenders.slice(0, 5)).toEqual([]);
  });

  test("both tiers are present and labelled", () => {
    const { compounds } = readSnapshot();
    const tiers = new Set(compounds.map((c) => c.tier));
    expect(tiers.has("A")).toBe(true);
    expect(tiers.has("B")).toBe(true);
  });

  test("records carry a heavy-atom count, which the ranking needs", () => {
    for (const c of readSnapshot().compounds.slice(0, 50)) {
      expect(Number.isFinite(c.heavyAtoms)).toBe(true);
      expect(c.heavyAtoms).toBeGreaterThan(0);
    }
  });

  test("structures are single-component and non-empty", () => {
    for (const c of readSnapshot().compounds.slice(0, 200)) {
      expect(c.smiles.length).toBeGreaterThan(2);
      expect(c.smiles.includes(".")).toBe(false);
    }
  });
});

describe("the additive exclusion list actually fires", () => {
  test("glycerol, DMSO and PEG are absent from the final set", () => {
    const { compounds } = readSnapshot();
    const ids = new Set(compounds.map((c) => String(c.cid).toUpperCase()));
    // The three the brief names, as PDB component ids.
    for (const additive of ["GOL", "DMS", "PEG"]) {
      expect(ids.has(additive)).toBe(false);
    }
  });

  test("no component from any exclusion category survived", () => {
    const spec = JSON.parse(fs.readFileSync(EXCLUSIONS, "utf8"));
    const excluded = new Set();
    for (const entry of Object.values(spec.categories)) {
      for (const id of entry.comp_ids) excluded.add(id);
    }
    const survivors = readSnapshot()
      .compounds.filter((c) => c.tier === "A")
      .map((c) => String(c.cid).toUpperCase())
      .filter((id) => excluded.has(id));
    expect(survivors).toEqual([]);
  });

  test("the builder recorded how many each category removed", () => {
    const notes = readSnapshot().qualityNotes;
    expect(notes.tierA.additiveRemovedByCategory).toBeTruthy();
    const removed = Object.values(notes.tierA.additiveRemovedByCategory);
    expect(removed.length).toBeGreaterThan(0);
    // An exclusion list that removed nothing is an exclusion list that is not wired up.
    expect(removed.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
  });
});

describe("the screening filter is library-aware", () => {
  test("a fragment library is recognised as one", () => {
    expect(isFragmentLibrary("fragments")).toBe(true);
    expect(isFragmentLibrary("clinical")).toBe(false);
    expect(isFragmentLibrary(undefined)).toBe(false);
  });

  test("fragments are gated on Ro3, and the reason says so", () => {
    const tooPolar = { smiles: "CCO", mw: 280, xlogp: 0.5, hbd: 3, hba: 3, rot: 3, tpsa: 95 };
    const gate = prefilterApprovedDrug(tooPolar, { libraryId: "fragments" });
    expect(gate.keep).toBe(false);
    expect(gate.filter).toBe("rule_of_three");
    expect(gate.reason).toMatch(/TPSA/);
    expect(gate.reason).toMatch(/Lipinski/i);
  });

  test("the same compound is admitted by the drug-library gate, which is the point", () => {
    const tooPolar = { smiles: "CCO", mw: 280, xlogp: 0.5, hbd: 3, hba: 3, rot: 3, tpsa: 95 };
    const gate = prefilterApprovedDrug(tooPolar, { libraryId: "clinical" });
    expect(gate.keep).toBe(true);
    expect(gate.filter).toBe("lipinski_veber");
  });

  test("a compliant fragment passes", () => {
    const ok = { smiles: "c1ccccc1C(=O)N", mw: 200, xlogp: 1.2, hbd: 1, hba: 2, rot: 2, tpsa: 45 };
    expect(prefilterApprovedDrug(ok, { libraryId: "fragments" }).keep).toBe(true);
  });

  test("a missing structure is still rejected for either library", () => {
    for (const libraryId of ["fragments", "clinical"]) {
      expect(prefilterApprovedDrug({ smiles: "" }, { libraryId }).keep).toBe(false);
    }
  });
});

describe("fragment ranking", () => {
  test("size normalisation puts an efficient fragment above a bigger molecule", () => {
    const frag = scorePerHeavyAtom(48, 14);
    const drug = scorePerHeavyAtom(66, 38);
    expect(frag).toBeGreaterThan(drug);
  });

  test("a missing score is absent rather than zero", () => {
    expect(scorePerHeavyAtom(null, 10)).toBeNull();
    expect(scorePerHeavyAtom(undefined, 10)).toBeNull();
    expect(scorePerHeavyAtom(50, 0)).toBeNull();
  });
});

describe("fragment loader", () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  test("caches, so a second call does not refetch", async () => {
    const first = await loadCompoundLibrary("fragments");
    const calls = global.fetch?.mock?.calls?.length ?? 0;
    const second = await loadCompoundLibrary("fragments");
    expect(second.rows).toBe(first.rows);
    expect(global.fetch?.mock?.calls?.length ?? 0).toBe(calls);
  });

  test("falls back to the filesystem when there is no fetch, like the clinical loader", async () => {
    const lib = await loadCompoundLibrary("fragments");
    expect(lib.id).toBe("fragments");
    expect(lib.rows.length).toBeGreaterThan(200);
    expect(lib.generatedAt).toBeTruthy();
    expect(lib.selection).toBeTruthy();
  });

  test("exposes the counts and quality notes the report is written from", async () => {
    const lib = await loadCompoundLibrary("fragments");
    expect(lib.meta.counts.kept).toBe(lib.rows.length);
    expect(lib.meta.qualityNotes.tierA.rejections).toBeTruthy();
    expect(lib.meta.qualityNotes.validation).toMatch(/retrospective/i);
  });
});
