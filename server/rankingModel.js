/**
 * The supervised half of the hybrid compound ranker.
 *
 * WHAT THIS IS
 *
 * One L2 logistic regression per target over Morgan r2 2048-bit fingerprints,
 * fitted offline by scripts/build-ranking-models.mjs on that target's known
 * actives against compounds measured against the SAME target and found weak
 * (pChEMBL < 5). Only the weights ship; no training data and no fitting happens
 * in a request.
 *
 * NOT WIRED INTO RANKING. READ THIS BEFORE REINSTATING IT.
 *
 * This was briefly the ordering signal and was reverted. On measured weak
 * binders (Task 18) the hybrid beat group fusion by +0.0519 ROC-AUC at p_holm
 * 0.0027. On the clinical library the app actually screens (Task 19) it LOST to
 * fusion by -0.0245 [-0.0493, -0.0003] at p_holm 0.0476, better on only 7 of 16
 * targets, and the supervised half alone lost by -0.0967. The models are fitted
 * on ChEMBL research compounds; a similarity transfers to a library of drugs and
 * 834 fitted weights do not.
 *
 * The code and the model pack are kept so the question stays measurable by
 * benchmark/docking/scripts/task19_clinical_library_screen.mjs. Nothing in a
 * request path calls it. Anything that reinstates it should beat fusion on the
 * clinical library first, not only on a benchmark panel.
 *
 * WHY IT WAS COMBINED WITH FUSION RATHER THAN REPLACING IT
 *
 * On Task 18's 29 clean targets - measured weak binders, scaffold split, no
 * property matching - the hybrid of this model with group fusion scored +0.0519
 * ROC-AUC against fusion alone at p_holm 0.0027, one of only two configurations
 * to survive Holm correction. The model ALONE had a larger point estimate
 * (+0.0638) and more than twice the per-target variance, and did not survive.
 * Shipping the hybrid is shipping the one that was demonstrated, not the one
 * that looked best.
 *
 * Combination is by RANK, not by score. A log-odds and a Tanimoto are on
 * different scales with no calibration between them, so averaging the raw
 * numbers would silently let whichever has the wider range dominate.
 *
 * HONEST LIMIT
 *
 * Against the ORIGINAL single-reference ranker the hybrid is +0.0783 at p_holm
 * 0.0711 - the interval excludes zero, but it does not clear correction over
 * nine comparisons. This is a demonstrated improvement on what ships today, and
 * not a demonstrated improvement on what shipped before fusion.
 *
 * Like the reference pack, coverage is partial. A target with no model falls
 * back to fusion alone, which falls back to the single reference. Each step down
 * is reported rather than hidden.
 */

import { nodeRequire } from "./nodeRequire.js";

let pack = null;
let tried = false;

function loadModels() {
  if (tried) return pack;
  tried = true;
  try {
    const req = nodeRequire();
    const fs = req("fs");
    const zlib = req("zlib");
    const abs = req.resolve("./data/ranking-models.json.gz");
    if (!fs.existsSync(abs)) return null;
    pack = JSON.parse(zlib.gunzipSync(fs.readFileSync(abs)).toString("utf8"));
  } catch {
    pack = null;
  }
  return pack;
}

/** The fitted model for a gene symbol, or null when none shipped for it. */
export function modelFor(symbol) {
  const p = loadModels();
  if (!p || !symbol) return null;
  const m = p.models?.[String(symbol).toUpperCase()];
  if (!m || !m.w) return null;
  return m;
}

/**
 * Log-odds for one candidate under the target's model.
 * Bits the training data never saw carry no weight, so they contribute nothing.
 */
export function modelScore(model, fingerprintBits) {
  if (!model) return null;
  let z = Number(model.b) || 0;
  for (const bit of fingerprintBits) {
    const w = model.w[bit];
    if (w !== undefined) z += w;
  }
  return z;
}

/**
 * Average the ranks of two scorings of the same candidates.
 *
 * Returns a value per candidate that is higher for better-ranked compounds, so
 * it can be sorted the same way a similarity is. Candidates missing a score on
 * either side keep the side they have, rather than being dropped.
 */
export function rankAverage(primary, secondary) {
  const n = primary.length;
  const rank = (scores) => {
    const order = scores
      .map((s, i) => i)
      .filter((i) => Number.isFinite(scores[i]))
      .sort((a, b) => scores[b] - scores[a]);
    const out = new Array(n).fill(null);
    order.forEach((idx, pos) => {
      out[idx] = pos;
    });
    return out;
  };
  const a = rank(primary);
  const b = rank(secondary);
  const out = new Array(n).fill(null);
  for (let i = 0; i < n; i += 1) {
    if (a[i] === null && b[i] === null) continue;
    if (a[i] === null) out[i] = -b[i];
    else if (b[i] === null) out[i] = -a[i];
    else out[i] = -(a[i] + b[i]) / 2;
  }
  return out;
}

/** Coverage of the shipped model pack, for the interface to describe itself. */
export function rankingModelInfo() {
  const p = loadModels();
  if (!p) return { present: false };
  return {
    present: true,
    generated_at: p.generated_at || null,
    fingerprint: p.fingerprint,
    n_models: p.n_models,
  };
}

export const __testing = {
  resetCache: () => {
    pack = null;
    tried = false;
  },
};

/**
 * Annotate candidates with the hybrid ranking signal, in place.
 *
 * Reads the fingerprint each candidate already has from the similarity pass, so
 * a library is not walked through RDKit twice. Candidates keep their
 * `structuralSimilarity` untouched; the hybrid goes in its own field and is what
 * scoreCandidates orders by when present.
 *
 * Returns what happened, so the interface can say which ranker produced the
 * list rather than leaving a user to assume the best case.
 */
export async function annotateHybridRank(candidates, symbol) {
  const rows = Array.isArray(candidates) ? candidates : [];
  const model = modelFor(symbol);
  if (!rows.length || !model) {
    return {
      available: false,
      scored: 0,
      symbol: symbol || null,
      reason: model ? "No candidates to rank." : `No ranking model shipped for ${symbol || "this target"}.`,
    };
  }

  const { fingerprintBytesFor } = await import("./structuralSimilarity.js");

  const modelScores = [];
  const fusionScores = [];
  for (const c of rows) {
    const smiles = String(c?.canonicalSmiles || c?.smiles || c?.CanonicalSMILES || "").trim();
    const fp = smiles ? await fingerprintBytesFor(smiles) : null;
    modelScores.push(fp ? modelScore(model, setBitsOf(fp)) : null);
    fusionScores.push(Number.isFinite(c?.structuralSimilarity) ? c.structuralSimilarity : null);
  }

  const hybrid = rankAverage(modelScores, fusionScores);
  let scored = 0;
  for (let i = 0; i < rows.length; i += 1) {
    if (hybrid[i] === null) continue;
    rows[i].structuralSimilarityHybrid = hybrid[i];
    scored += 1;
  }

  return {
    available: scored > 0,
    scored,
    symbol,
    modelActives: model.n_actives,
    modelNegatives: model.n_negatives,
    reason: scored ? "" : "No candidate could be scored by the model.",
  };
}

/** Set bit indices of a packed fingerprint. */
function setBitsOf(fp) {
  const out = [];
  for (let byte = 0; byte < fp.length; byte += 1) {
    let v = fp[byte];
    if (!v) continue;
    for (let bit = 0; bit < 8; bit += 1) {
      if (v & (1 << bit)) out.push(byte * 8 + bit);
    }
  }
  return out;
}
