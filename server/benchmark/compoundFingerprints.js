/**
 * Fingerprint variants and similarity metrics for the compound-ranking
 * benchmark (Task 15).
 *
 * The shipped ranker in server/structuralSimilarity.js is one configuration:
 * Morgan radius 2, 2048 bits, binary, Tanimoto, against a single reference —
 * the ligand co-crystallised in the staged PDB entry. That configuration is
 * untouched and stays the reproducible baseline. This module exists so the
 * alternatives can be measured against it on the same split.
 *
 * WHAT MINIMALLIB ACTUALLY SUPPORTS
 *
 * Probed rather than assumed, because the answer limits what can be tested:
 *   - get_morgan_fp_as_uint8array              radius, nBits honoured
 *   - get_atom_pair_fp_as_uint8array           nBits honoured, options string required
 *   - get_topological_torsion_fp_as_uint8array nBits honoured, options string required
 *   - get_maccs_fp / get_pattern_fp / get_rdkit_fp also present
 *
 * Feature invariants (FCFP) are NOT reachable. `useFeatures`, `features`,
 * `useFeatureInvariants`, `useChirality` and `useBondTypes` are all accepted
 * without error and all leave the fingerprint byte-identical, while `radius`
 * does change it — so the options ARE parsed and those keys are simply ignored.
 * FCFP is therefore reported as unavailable rather than approximated by some
 * hand-rolled pharmacophore typing, which would be a different descriptor
 * wearing the name.
 */
import { getSparseMorganCountFingerprint } from "../evolution/morganSparseCount.js";

/** Bits set in a byte, for popcount over packed fingerprints. */
const POPCOUNT = new Uint8Array(256);
for (let i = 0; i < 256; i += 1) {
  POPCOUNT[i] = (i & 1) + POPCOUNT[i >> 1];
}

// ---------------------------------------------------------------------------
// Binary fingerprints
// ---------------------------------------------------------------------------

/**
 * Every binary configuration tested. `nBits` is explicit on all of them:
 * atom-pair and torsion throw "Cannot pass non-string to std::string" when
 * called with no options at all, so there is no default to inherit.
 */
export const BINARY_FINGERPRINTS = {
  "morgan_r2_2048": { method: "get_morgan_fp_as_uint8array", opts: { radius: 2, nBits: 2048 } },
  "morgan_r2_4096": { method: "get_morgan_fp_as_uint8array", opts: { radius: 2, nBits: 4096 } },
  "morgan_r2_8192": { method: "get_morgan_fp_as_uint8array", opts: { radius: 2, nBits: 8192 } },
  "morgan_r3_2048": { method: "get_morgan_fp_as_uint8array", opts: { radius: 3, nBits: 2048 } },
  "atom_pair_2048": { method: "get_atom_pair_fp_as_uint8array", opts: { nBits: 2048 } },
  "atom_pair_4096": { method: "get_atom_pair_fp_as_uint8array", opts: { nBits: 4096 } },
  "torsion_2048": { method: "get_topological_torsion_fp_as_uint8array", opts: { nBits: 2048 } },
  "torsion_4096": { method: "get_topological_torsion_fp_as_uint8array", opts: { nBits: 4096 } },
  "maccs": { method: "get_maccs_fp_as_uint8array", opts: null },
  "rdkit_2048": { method: "get_rdkit_fp_as_uint8array", opts: { nBits: 2048 } },
};

/** Packed binary fingerprint, or null if RDKit cannot parse the SMILES. */
export function binaryFingerprint(RDKit, smiles, config) {
  let mol = null;
  try {
    mol = RDKit.get_mol(String(smiles || ""));
    if (!mol) return null;
    const fn = mol[config.method];
    if (typeof fn !== "function") return null;
    const bytes = config.opts
      ? mol[config.method](JSON.stringify(config.opts))
      : mol[config.method]();
    return bytes ? Uint8Array.from(bytes) : null;
  } catch {
    return null;
  } finally {
    if (mol) {
      try {
        mol.delete();
      } catch {
        /* a failed delete must not lose the fingerprint */
      }
    }
  }
}

/** Popcount of a packed fingerprint. */
export function popcount(fp) {
  let n = 0;
  for (let i = 0; i < fp.length; i += 1) n += POPCOUNT[fp[i]];
  return n;
}

function intersectionCount(a, b) {
  const len = Math.min(a.length, b.length);
  let n = 0;
  for (let i = 0; i < len; i += 1) n += POPCOUNT[a[i] & b[i]];
  return n;
}

// ---------------------------------------------------------------------------
// Binary similarity metrics
// ---------------------------------------------------------------------------

export function tanimotoBinary(a, b) {
  if (!a || !b) return null;
  const inter = intersectionCount(a, b);
  const union = popcount(a) + popcount(b) - inter;
  return union === 0 ? 0 : inter / union;
}

export function diceBinary(a, b) {
  if (!a || !b) return null;
  const inter = intersectionCount(a, b);
  const total = popcount(a) + popcount(b);
  return total === 0 ? 0 : (2 * inter) / total;
}

/**
 * Tversky similarity, asymmetric.
 *
 *   S = c / (c + alpha * (|ref| - c) + beta * (|probe| - c))
 *
 * `alpha` weights features present in the REFERENCE and absent from the probe;
 * `beta` weights the reverse. alpha < beta forgives a probe that is larger than
 * the reference, which is the case this benchmark needs: a co-crystal ligand is
 * usually a fragment-sized hit and the library compounds are bigger, so plain
 * Tanimoto penalises every candidate for atoms the reference never had. The
 * size distributions are reported alongside so the asymmetry is justified by
 * measurement rather than by assertion.
 */
export function tverskyBinary(ref, probe, alpha = 0.3, beta = 0.7) {
  if (!ref || !probe) return null;
  const c = intersectionCount(ref, probe);
  const refOnly = popcount(ref) - c;
  const probeOnly = popcount(probe) - c;
  const denom = c + alpha * refOnly + beta * probeOnly;
  return denom === 0 ? 0 : c / denom;
}

// ---------------------------------------------------------------------------
// Count fingerprints, via the existing sparse helper
// ---------------------------------------------------------------------------

/** @returns {Map<number, number>|null} */
export function countFingerprint(RDKit, smiles, radius = 2) {
  let mol = null;
  try {
    mol = RDKit.get_mol(String(smiles || ""));
    if (!mol) return null;
    const m = getSparseMorganCountFingerprint(mol, radius);
    return m && m.size ? m : null;
  } catch {
    return null;
  } finally {
    if (mol) {
      try {
        mol.delete();
      } catch {
        /* as above */
      }
    }
  }
}

function countSum(m) {
  let s = 0;
  for (const v of m.values()) s += v;
  return s;
}

/** Tanimoto over counts: sum(min) / (sum(a) + sum(b) - sum(min)). */
export function tanimotoCount(a, b) {
  if (!a || !b) return null;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let inter = 0;
  for (const [k, v] of small) {
    const w = large.get(k);
    if (w !== undefined) inter += Math.min(v, w);
  }
  const union = countSum(a) + countSum(b) - inter;
  return union === 0 ? 0 : inter / union;
}

export function diceCount(a, b) {
  if (!a || !b) return null;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let inter = 0;
  for (const [k, v] of small) {
    const w = large.get(k);
    if (w !== undefined) inter += Math.min(v, w);
  }
  const total = countSum(a) + countSum(b);
  return total === 0 ? 0 : (2 * inter) / total;
}

/** MinMax: sum(min) / sum(max) over the union of keys. */
export function minMaxCount(a, b) {
  if (!a || !b) return null;
  let mins = 0;
  let maxes = 0;
  const seen = new Set();
  for (const [k, v] of a) {
    const w = b.get(k) || 0;
    mins += Math.min(v, w);
    maxes += Math.max(v, w);
    seen.add(k);
  }
  for (const [k, v] of b) {
    if (seen.has(k)) continue;
    mins += Math.min(0, v);
    maxes += Math.max(0, v);
  }
  return maxes === 0 ? 0 : mins / maxes;
}

// ---------------------------------------------------------------------------
// Group fusion
// ---------------------------------------------------------------------------

export const FUSION_RULES = {
  max: (sims) => (sims.length ? Math.max(...sims) : null),
  mean: (sims) => (sims.length ? sims.reduce((a, b) => a + b, 0) / sims.length : null),
  sum: (sims) => (sims.length ? sims.reduce((a, b) => a + b, 0) : null),
};

/**
 * Score one candidate against a reference SET.
 *
 * `sum` is deliberately kept even though it is a monotone transform of `mean`
 * at fixed reference-set size, and therefore gives an identical ranking and
 * identical ROC-AUC, BEDROC and EF for every target here. It is reported so
 * that equality is visible in the results table rather than being something a
 * reader has to work out — and so that if the set size ever varies per
 * candidate, the two would separate and the table would show it.
 */
export function fuseSimilarities(sims, rule = "max") {
  const fn = FUSION_RULES[rule];
  if (!fn) throw new Error(`unknown fusion rule: ${rule}`);
  const clean = sims.filter((s) => typeof s === "number" && Number.isFinite(s));
  return fn(clean);
}
