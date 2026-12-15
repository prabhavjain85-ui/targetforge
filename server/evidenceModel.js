/**
 * The fitted evidence model (Task 4's M1), in one place.
 *
 * This lived in `server/neglectScreen.js`, which was the only consumer while
 * the neglect screen was the only surface ranking by it. Task 12 then measured
 * the whole discovery pipeline end to end and found Stage 1 target selection
 * loses almost everything: at N=25 the Discovery arm recovered 2.77% of the
 * recoverable pairs, against 7.52% for ranking by publication count alone.
 * The cause was that target discovery ranked by `understudyScore` - a hand-set
 * weighting of the biology scores, measured at held-out ROC-AUC 0.533 on this
 * cohort - while the fitted model that beats it sat in an asset used only by
 * another page.
 *
 * So it moves here, where both surfaces can import it downward.
 * `neglectScreen.js` re-exports every name it used to own, so nothing that
 * imported from there has to change.
 *
 * The model contains log1p(publication_count) and the eight Open Targets
 * biology datatype scores, and no term for drug count, compound count or any
 * other measure of prior effort, by construction.
 * `assertNoEffortTermInEvidence` runs at import and throws if that ever stops
 * being true.
 */
import { nodeRequire } from "./nodeRequire.js";

const M1 = nodeRequire()("./data/novelty/fitted-m1-weights.json");

export const EVIDENCE_MODEL = {
  id: M1.id,
  featureOrder: M1.feature_order,
  heldOutRocAuc: M1.heldOutPerformance.rocAuc,
  heldOutPrAuc: M1.heldOutPerformance.prAuc,
  scopeLimit: M1.scopeLimit,
  comparators: M1.comparators,
  caveat: M1.caveat,
  provenance: M1.provenance,
};

/**
 * Guard, not decoration: fails loudly if an effort feature ever reaches the
 * evidence model. Effort must not be able to raise a target's score on any
 * surface, and a future edit to the weights asset could silently break that.
 */
const EFFORT_FEATURE_PATTERN =
  /drug|compound|precedence|tractab|clinical|ligand|chembl|molecule|phase/i;

export function assertNoEffortTermInEvidence(featureOrder = M1.feature_order) {
  const offenders = (featureOrder || []).filter((f) => EFFORT_FEATURE_PATTERN.test(String(f)));
  if (offenders.length) {
    throw new Error(
      `the evidence model must contain no measure of prior effort, but carries: ${offenders.join(", ")}. ` +
        "Task 8 declined to ship such a score; see server/evidenceModel.js."
    );
  }
  return true;
}
assertNoEffortTermInEvidence();

/**
 * Evidence score, 0-100, from the fitted M1 coefficients.
 *
 * Deliberately a monotone rescale of the fitted logit, not a recalibration:
 * the ordering is the model's, and the 0-100 is presentation only. Because it
 * is monotone, ranking by this is ranking by the fitted model, which is what
 * the held-out ROC-AUC in `EVIDENCE_MODEL` was measured on.
 */
export function evidenceScore(datatypeScores = {}, overallScore = 0, publicationCount = 0) {
  const dt = datatypeScores || {};
  const coef = M1.coefficients;
  let z = M1.intercept;
  for (const name of M1.feature_order) {
    let x;
    if (name === "log1p_pub_count") {
      x = Math.log1p(Math.max(0, Number(publicationCount) || 0)) / (M1.pub_count_scale || 8);
    } else if (name === "overall") {
      x = Number(overallScore) || 0;
    } else {
      x = Number(dt[name]) || 0;
    }
    z += (Number(coef[name]) || 0) * x;
  }
  const p = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
  return Math.round(p * 1000) / 10;
}
