/**
 * The reference-ligand pack decides whether a user gets group fusion or the
 * single-reference ranker. Both paths matter: fusion is the measured
 * improvement, and the fallback is what a target with no known chemistry
 * honestly supports. A silent failure in either direction would misrepresent
 * the ranking, so the contract is pinned here.
 */
import {
  referenceSetFor,
  referencePackInfo,
  symbolFor,
  PCHEMBL_MIN,
} from "../server/knownActives.js";

describe("reference ligand lookup", () => {
  test("resolves a staged protein by gene symbol", () => {
    const pack = { bySymbol: { EGFR: [["CHEMBL1", "CCO", 8.1]] }, byAccession: {} };
    expect(symbolFor({ queryName: "egfr" }, pack)).toBe("EGFR");
  });

  test("falls back to the UniProt accession when the symbol is not a pack key", () => {
    const pack = {
      bySymbol: { EGFR: [["CHEMBL1", "CCO", 8.1]] },
      byAccession: { P00533: "EGFR" },
    };
    // A structure titled by something other than the gene still resolves.
    expect(symbolFor({ queryName: "ERBB1", uniprotId: "P00533" }, pack)).toBe("EGFR");
  });

  test("returns no symbol when the protein carries neither", () => {
    expect(symbolFor({}, { bySymbol: {}, byAccession: {} })).toBe(null);
  });

  test("a target absent from the pack falls back, and says why", () => {
    const got = referenceSetFor({ queryName: "ZZZ_NOT_A_TARGET" });
    expect(got.available).toBe(false);
    expect(got.references).toEqual([]);
    // The reason is shown to a user, so it has to name the target.
    expect(got.reason).toMatch(/ZZZ_NOT_A_TARGET|gene symbol|pack/i);
  });

  test("a protein with no identifiers falls back rather than throwing", () => {
    const got = referenceSetFor({});
    expect(got.available).toBe(false);
    expect(got.references).toEqual([]);
  });

  test("never throws for malformed input, because a ranking request depends on it", () => {
    for (const bad of [null, undefined, 0, "", [], { queryName: 42 }, { uniprotId: {} }]) {
      expect(() => referenceSetFor(bad)).not.toThrow();
      expect(referenceSetFor(bad).references).toEqual([]);
    }
  });

  test("the potency floor is the documented one", () => {
    expect(PCHEMBL_MIN).toBe(6);
  });

  test("pack info reports presence either way without throwing", () => {
    const info = referencePackInfo();
    expect(typeof info.present).toBe("boolean");
    if (info.present) {
      expect(info.targets_with_ligands).toBeGreaterThan(0);
      expect(info.pchembl_min).toBe(PCHEMBL_MIN);
    }
  });

  test("when the pack is present, a covered target yields usable references", () => {
    const info = referencePackInfo();
    if (!info.present) {
      // The pack is a build artifact; its absence is a valid state for this test.
      expect(referenceSetFor({ queryName: "EGFR" }).available).toBe(false);
      return;
    }
    const got = referenceSetFor({ queryName: "EGFR" });
    if (!got.available) return; // EGFR need not be in every build of the pack.
    expect(got.references.length).toBeGreaterThan(0);
    for (const r of got.references) {
      expect(typeof r.smiles).toBe("string");
      expect(r.smiles.length).toBeGreaterThan(0);
      expect(r.pchembl).toBeGreaterThanOrEqual(PCHEMBL_MIN);
    }
    // Most potent first, so a truncated set keeps the strongest ligands.
    const p = got.references.map((r) => r.pchembl);
    expect([...p].sort((a, b) => b - a)).toEqual(p);
  });

  test("the limit caps the reference set", () => {
    const info = referencePackInfo();
    if (!info.present) return;
    const got = referenceSetFor({ queryName: "EGFR" }, { limit: 3 });
    if (!got.available) return;
    expect(got.references.length).toBeLessThanOrEqual(3);
  });
});
