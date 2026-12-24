import React from "react";
import { PainsBadge } from "./benchUi";
import { LLM_NARRATION_LABEL, isModelNarration } from "./shared/llmNarration";
import compoundRanking from "./shared/compoundRanking.generated.json";
import fragmentEvidence from "./shared/fragmentEvidence.generated.json";

const TOP_SHOWN = 15;

/**
 * The first reason is the target-rule verdict, which for a similarity-surfaced
 * compound reads "No established target or class relevance" — true, but it is
 * not what put the compound here. Prefer the reason that did.
 */
function leadReason(row) {
  const reasons = (row.reasoning || []).filter(Boolean);
  if (!reasons.length) return "—";
  const negative = /^no established target/i.test(reasons[0]);
  if (negative) {
    const better = reasons.find((r) => /structural similarity/i.test(r));
    if (better) return better;
  }
  return reasons[0];
}

/**
 * What the similarity column compared against, in the user's terms.
 *
 * Two rankers can run. Where the shipped pack has ligands already measured as
 * potent against this protein, each candidate is scored against all of them
 * plus the co-crystal ligand and keeps its best match. Where it has none, the
 * comparison is the single co-crystal ligand, exactly as before. A user needs
 * to know which one they are looking at, because the benchmarked difference
 * between them is large and the weaker case is not a failure - it is what a
 * target with no known chemistry honestly supports.
 *
 * The figures come from compoundRanking.generated.json, which is built from the
 * committed benchmark result. Nothing here is typed in.
 */
function SimilarityModeNote({ mode }) {
  if (!mode || !mode.available) return null;
  const fused = mode.mode === "group_fusion";
  const cl = compoundRanking.clinicalLibrary;
  const mi = compoundRanking.measuredInactives;
  const mn = compoundRanking.measuredNegatives;
  return (
    <div className="similarity-mode-note">
      <strong>
        {fused
          ? `Ranked against ${mode.referenceCount} reference ligands`
          : "Ranked against the one co-crystal ligand"}
      </strong>
      {fused ? (
        <>
          {" "}
          — the ligand bound in this structure ({mode.cocrystalCompId}) plus{" "}
          {mode.knownLigandCount} already measured as potent against {mode.geneSymbol}. Each
          compound keeps its best match of the set.{" "}
          <span className="muted">
            <>
                Scored against library compounds that were tested against these targets
                and found inactive — a median of {mi.median_negatives_per_target} such
                compounds across {mi.n_targets} targets — this reached{" "}
                {mi.groupFusion_roc_auc.toFixed(4)} mean ROC-AUC. On the{" "}
                {mi.n_compared} targets with a staged structure to compare against, ranking
                by the co-crystal ligand alone scores {mi.singleReference_roc_auc.toFixed(4)}
                — a paired difference of {mi.delta_roc_auc >= 0 ? "+" : ""}
                {mi.delta_roc_auc.toFixed(4)} [{mi.ci_low.toFixed(4)}, {mi.ci_high.toFixed(4)}]
                that is{" "}
                <strong>{mi.demonstrated ? "demonstrated" : "not demonstrated"}</strong>.{" "}
                Counting every compound with no activity record as a negative instead —
                which includes compounds nobody tested — raises the same figure to{" "}
                {cl.groupFusion_roc_auc.toFixed(4)} and EF@1% to{" "}
                {cl.groupFusion_ef_1pct.toFixed(0)}×; treat those as the ceiling.
                On the harder test of telling potent compounds from ones measured and found
                weak, the same ranker is {mn.groupFusion_roc_auc.toFixed(4)} against{" "}
                {mn.singleReference_roc_auc.toFixed(4)}, a difference that is{" "}
                <strong>{mn.demonstrated ? "demonstrated" : "not demonstrated"}</strong>.
            </>
          </span>
          {mode.knownLigandMatches > 0 ? (
            <div className="muted">
              {mode.knownLigandMatches} compound
              {mode.knownLigandMatches === 1 ? " is" : "s are"} identical to a reference
              ligand and so score 1.00 against{" "}
              {mode.knownLigandMatches === 1 ? "itself" : "themselves"}. Those are flagged in
              the table: they are already known for this target, not findings.
            </div>
          ) : null}
        </>
      ) : (
        <>
          {" "}
          — no ligands measured as potent against this target are available
          {mode.reason ? ` (${mode.reason})` : ""}, so the comparison is the co-crystal
          ligand alone.{" "}
          <span className="muted">{compoundRanking.limitationNote}</span>
        </>
      )}
    </div>
  );
}

/**
 * What a fragment screen did differently, and what is not validated.
 *
 * Every figure comes from fragmentEvidence.generated.json, built from the
 * committed benchmark results. Fragments are a new scope for this pipeline and
 * the retrospective behind the rest of it does not cover them, which is stated
 * here rather than left for a user to infer from its absence.
 */
/**
 * The fragment library's validation warning, shown BEFORE a screen is run.
 *
 * The detailed note under the results arrives after a user has already spent a
 * screen and is reading a ranked table — the worst moment to learn the ranking
 * has no demonstrated validity. Fragment screening is also where someone would
 * most reasonably assume the tool knows something, so the warning goes where the
 * library is chosen and is styled as a caution rather than as one hint among
 * several.
 *
 * Figures come from fragmentEvidence.generated.json, built from the committed
 * Task 22 retrospective. If that result is absent the asset build throws, so
 * this cannot silently fall back to a vaguer claim.
 */
function FragmentValidationWarning({ libraryId }) {
  if (libraryId !== "fragments") return null;
  const r = fragmentEvidence.retrospective;
  return (
    <div className="library-warning" role="note">
      <strong>Fragment ranking is not validated.</strong>{" "}
      {r ? (
        <>
          Tested against {r.nPositives} fragments crystallised with {r.nTargets} of these
          targets after {r.cutoff}, this ranking scored{" "}
          {r.shippedRankingRocAuc.toFixed(4)} ROC-AUC against{" "}
          {r.randomControlRocAuc.toFixed(4)} for a random control —{" "}
          <strong>no better than chance</strong>, and no other ranker tested beat the
          control either. The panel is small, so this shows fragment recovery has not
          been demonstrated rather than that it cannot work.
        </>
      ) : (
        <>No fragment-specific validation result is present in this build.</>
      )}{" "}
      Use this library to explore chemistry, not to decide what binds.
    </div>
  );
}

function FragmentModeNote({ mode }) {
  if (!mode || !mode.active) return null;
  const sim = fragmentEvidence.similarityOnFragments;
  return (
    <div className="similarity-mode-note">
      <strong>Fragment screen — ranked by score per heavy atom</strong>{" "}
      — fragments bind weakly by design, so they are screened for efficiency and
      growth potential rather than for direct potency. A fragment loses on raw score
      simply for having fewer atoms to make contacts with.{" "}
      <span className="muted">
        Compounds were filtered on {mode.filterCitation} rather than Lipinski–Veber:
        every fragment passes Lipinski trivially because it is small, so that filter
        would admit the whole library while discriminating nothing. This is a
        size-normalised heuristic score and <strong>not</strong> ligand efficiency — no
        binding energy is computed in this screen, so no ΔG-based efficiency can be.
      </span>
      <div className="muted">
        Similarity to known ligands is shown but did not rank fragments as well as
        drug-sized molecules on the committed benchmark:{" "}
        {sim.fragmentSubsetRocAuc.toFixed(4)} against{" "}
        {sim.fullTestSetRocAuc.toFixed(4)} ROC-AUC across {sim.nTargets} targets, a
        paired difference of {sim.pairedDelta >= 0 ? "+" : ""}
        {sim.pairedDelta.toFixed(4)} [{sim.ciLow.toFixed(4)}, {sim.ciHigh.toFixed(4)}]
        that is <strong>{sim.demonstrated ? "demonstrated" : "not demonstrated"}</strong>.
        Fragments set fewer fingerprint bits ({sim.fragmentOnBitsMedian} against{" "}
        {sim.drugSizedOnBitsMedian} on average), which is the mechanism. It is not the
        ranking signal for this library.
      </div>
      <div className="muted">
        <strong>Not validated:</strong> {fragmentEvidence.validationGap}
      </div>
    </div>
  );
}

function formatSimilarity(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return n.toFixed(2);
}

/**
 * Station 2, library mode: screen a whole committed compound set against the
 * staged structure instead of typing compounds one at a time.
 *
 * Every number here is computed on the server from the committed snapshot.
 * The similarity column is 2D fingerprint resemblance to the ligand bound in
 * this structure — it is not a binding prediction.
 */
export default function LibraryScreenPanel({
  protein,
  libraries,
  libraryId,
  setLibraryId,
  running,
  error,
  progress,
  result,
  onRun,
  onCancel,
  onPromote,
}) {
  const selected = (libraries || []).find((l) => l.id === libraryId) || null;
  const rows = result?.ranking || [];
  const top = rows.slice(0, TOP_SHOWN);

  return (
    <div className="library-screen">
      <div className="search-row">
        <select
          value={libraryId}
          onChange={(e) => setLibraryId(e.target.value)}
          disabled={running}
          aria-label="Compound library"
        >
          {(libraries || []).map((lib) => (
            <option key={lib.id} value={lib.id}>
              {lib.label} (~{lib.approxCount.toLocaleString()})
            </option>
          ))}
        </select>
        {running ? (
          <button className="btn" onClick={onCancel} type="button">
            Cancel
          </button>
        ) : (
          <button
            className="btn btn-candidate"
            onClick={() => onRun()}
            type="button"
            disabled={!protein}
          >
            Screen library
          </button>
        )}
      </div>

      <FragmentValidationWarning libraryId={libraryId} />

      {selected && (
        <div className="hint">
          {selected.description} Source: {selected.source}. {selected.license}.
        </div>
      )}
      {!protein && <div className="hint">Stage a target structure in Station 1 first.</div>}

      {running && (
        <div className="library-progress">
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progress?.percent ?? 0}%` }} />
          </div>
          <div className="hint">{progress?.message || "Screening…"}</div>
        </div>
      )}

      {error && <div className="error-msg">{error}</div>}

      {result && !running && (
        <>
          <div className="library-summary">
            <strong>{rows.length.toLocaleString()}</strong> of{" "}
            {Number(result.librarySize || 0).toLocaleString()} compounds scored against{" "}
            {result.target?.pdb_id}
            {result.library?.label ? ` · ${result.library.label}` : ""}
            {result.fromDailyCache ? " · reused today's cached screen" : ""}
          </div>

          <FragmentModeNote mode={result.fragmentMode} />
          <SimilarityModeNote mode={result.similarityMode} />

          <div className="score-table-wrap">
            <table className="score-table candidate-score-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Compound</th>
                  <th>Score</th>
                  {result.rankBy === "score_per_heavy_atom" ? (
                    <th>Score / heavy atom</th>
                  ) : null}
                  <th>
                    {result.similarityMode?.mode === "group_fusion"
                      ? "Best similarity to a known ligand"
                      : "Similarity to bound ligand"}
                  </th>
                  <th>Top reason</th>
                </tr>
              </thead>
              <tbody>
                {top.map((row) => {
                  const sim = formatSimilarity(row.structuralSimilarity);
                  return (
                    <tr key={row.cid}>
                      <td className="mono">{row.rank}</td>
                      <td>
                        <div className="result-id">{row.name}</div>
                        <div className="score-title">
                          {row.cid}
                          {row.maxPhase ? ` · phase ${row.maxPhase}` : ""}
                        </div>
                        <PainsBadge result={row.pains} tipId={`lib-pains-${row.cid}`} />
                      </td>
                      <td className="mono score-num">{row.score}/100</td>
                      {result.rankBy === "score_per_heavy_atom" ? (
                        <td className="mono score-num">
                          {Number.isFinite(row.scorePerHeavyAtom)
                            ? row.scorePerHeavyAtom.toFixed(2)
                            : "—"}
                          {Number.isFinite(row.heavyAtoms) ? (
                            <div className="known-ligand-flag">{row.heavyAtoms} heavy atoms</div>
                          ) : null}
                        </td>
                      ) : null}
                      <td className="mono">
                        {sim ? `${sim} Tanimoto` : "—"}
                        {row.structuralSimilarityKnownLigand ? (
                          <div className="known-ligand-flag">
                            already a known ligand for this target
                            {typeof row.structuralSimilarityKnownLigand === "string" &&
                            row.structuralSimilarityKnownLigand.startsWith("CHEMBL")
                              ? ` (${row.structuralSimilarityKnownLigand})`
                              : ""}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div className="score-title">{leadReason(row)}</div>
                        {isModelNarration(row) && (
                          <div className="llm-narration-label">{LLM_NARRATION_LABEL}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="library-actions">
            <button type="button" className="btn btn-candidate" onClick={() => onPromote(5)}>
              Send top 5 to shortlist
            </button>
            <button type="button" className="btn" onClick={() => onRun({ force: true })}>
              Re-run screen
            </button>
          </div>

          <div className="lipinski-note">
            heuristic-v2 is a drug-likeness and liability filter, not a binding or activity prediction (held-out ROC-AUC 0.523 against 0.520 for random).
            {result.similarityMode?.mode === "group_fusion"
              ? compoundRanking.methodNote
              : "The similarity column is Morgan fingerprint (radius 2, 2048-bit) Tanimoto against the ligand co-crystallised in this structure — chemical resemblance only."}
            {result.similarityMode?.mode === "group_fusion"
              ? ` ${compoundRanking.limitationNote}`
              : ""}
            {result.library?.generatedAt
              ? ` Library snapshot: ${new Date(result.library.generatedAt).toISOString().slice(0, 10)}.`
              : ""}
          </div>
        </>
      )}
    </div>
  );
}
