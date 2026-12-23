/**
 * Known potent ligands for the staged target, used as the reference SET for
 * group fusion in structuralSimilarity.js.
 *
 * WHY THIS READS A FILE AND NEVER THE NETWORK
 *
 * Fusion needs the ligands already measured as potent against the staged
 * protein. Resolving those from ChEMBL live was measured at 2.8-21 s for the
 * accession-to-target step alone, with a second call of similar cost behind it.
 * Blocking compound ranking on that would be a clear regression, so the lookup
 * happens offline in scripts/build-reference-ligands.mjs and the result ships
 * as server/data/reference-ligands.json.gz. Everything here is a local map
 * read: no fetch, no timeout, and no failure mode that can slow a request.
 *
 * COVERAGE IS PARTIAL, AND THAT IS REPORTED RATHER THAN HIDDEN
 *
 * The pack covers the targets most likely to be staged, not every protein. A
 * target outside it, or one with no measured ligands at all, returns an empty
 * set and the caller keeps the single-reference behaviour exactly. That is the
 * honest outcome: fusion has nothing to fuse for a protein with no known
 * chemistry, and the interface says which case the user is looking at.
 *
 * The pack is gzipped and so cannot go through require(). The path is resolved
 * with require.resolve, whose base is server/ in both runtimes, rather than
 * import.meta.url, which Jest's CommonJS transform rejects - the same reason
 * neglectScreen.js loads the effort table this way.
 */

import { nodeRequire } from "./nodeRequire.js";

/** Potency floor. pChEMBL 6 is 1 uM, the usual cut for "potent enough to learn from". */
export const PCHEMBL_MIN = 6;

let pack = null;
let packTried = false;

function loadPack() {
  if (packTried) return pack;
  packTried = true;
  try {
    const req = nodeRequire();
    const fs = req("fs");
    const zlib = req("zlib");
    const abs = req.resolve("./data/reference-ligands.json.gz");
    if (!fs.existsSync(abs)) return null;
    pack = JSON.parse(zlib.gunzipSync(fs.readFileSync(abs)).toString("utf8"));
  } catch {
    pack = null;
  }
  return pack;
}

/** Gene symbol for the staged protein, as the pack keys it. */
export function symbolFor(protein, p) {
  const direct = String(protein?.queryName || protein?.gene_symbol || "")
    .trim()
    .toUpperCase();
  if (direct && p?.bySymbol?.[direct]) return direct;

  const acc = String(protein?.uniprotId || protein?.uniprot_id || "")
    .trim()
    .toUpperCase();
  if (acc && p?.byAccession?.[acc]) return p.byAccession[acc];

  return direct || null;
}

/**
 * Reference ligands for the staged target, most potent first.
 *
 * @returns {{references: Array<{moleculeChemblId: string, smiles: string, pchembl: number}>,
 *            symbol: string|null, available: boolean, reason: string}}
 */
export function referenceSetFor(protein, { limit = 40 } = {}) {
  const p = loadPack();
  const none = (reason, symbol = null) => ({
    references: [],
    symbol,
    available: false,
    reason,
  });

  if (!p) return none("No reference-ligand pack is present in this build.");

  const symbol = symbolFor(protein, p);
  if (!symbol) return none("This structure has no gene symbol to look up.");

  const rows = p.bySymbol?.[symbol];
  if (!Array.isArray(rows) || !rows.length) {
    return none(`no ligands measured at pChEMBL >= ${PCHEMBL_MIN} are on file for ${symbol}`, symbol);
  }

  const references = [];
  for (const row of rows.slice(0, limit)) {
    if (!Array.isArray(row)) continue;
    const [moleculeChemblId, smiles, pchembl] = row;
    if (!smiles) continue;
    references.push({ moleculeChemblId, smiles, pchembl });
  }
  if (!references.length) {
    return none(`the reference pack has no usable ligand records for ${symbol}`, symbol);
  }
  return { references, symbol, available: true, reason: "" };
}

/** Coverage of the shipped pack, so the interface can describe itself honestly. */
export function referencePackInfo() {
  const p = loadPack();
  if (!p) return { present: false };
  return {
    present: true,
    generated_at: p.generated_at || null,
    pchembl_min: p.pchembl_min,
    refs_per_target: p.refs_per_target,
    targets_with_ligands: p.targets_with_ligands,
    total_ligands: p.total_ligands,
  };
}

export const __testing = {
  resetCache: () => {
    pack = null;
    packTried = false;
  },
};
