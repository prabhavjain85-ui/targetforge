import React from "react";
import { PainsBadge } from "./benchUi";
import { LLM_NARRATION_LABEL, isModelNarration } from "./shared/llmNarration";
import compoundRanking from "./shared/compoundRanking.generated.json";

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
  const hybrid = mode.mode === "hybrid_model_plus_fusion";
  const fused = hybrid || mode.mode === "group_fusion";
  const b = compoundRanking.benchmark;
  const mn = compoundRanking.measuredNegatives;
  const hy = compoundRanking.hybrid;
  return (
    <div className="similarity-mode-note">
      <strong>
        {hybrid
          ? `Ranked by a model fitted for ${mode.geneSymbol}, combined with ${mode.referenceCount} reference ligands`
          : fused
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
            {hybrid ? (
              <>
                On {mn.n_targets} targets scored against compounds measured and found weak,
                this combination reached {hy.roc_auc.toFixed(4)} mean ROC-AUC. Against group
                fusion alone that is {hy.vsFusion.delta >= 0 ? "+" : ""}
                {hy.vsFusion.delta.toFixed(4)} and{" "}
                <strong>
                  {hy.vsFusion.demonstrated ? "demonstrated" : "not demonstrated"}
                </strong>
                ; against ranking by the co-crystal ligand alone it is{" "}
                {hy.vsSingleReference.delta >= 0 ? "+" : ""}
                {hy.vsSingleReference.delta.toFixed(4)} and{" "}
                <strong>
                  {hy.vsSingleReference.demonstrated ? "demonstrated" : "not demonstrated"}
                </strong>
                . The model was fitted on {mode.modelActives} known actives against{" "}
                {mode.modelNegatives} measured weak binders for this target.
              </>
            ) : (
              <>
                Against compounds measured against these targets and found weak, this
                scored {mn.groupFusion_roc_auc.toFixed(4)} mean ROC-AUC on {mn.n_targets}{" "}
                targets against {mn.singleReference_roc_auc.toFixed(4)} for the
                single-reference ranker — a difference of{" "}
                {mn.delta_roc_auc >= 0 ? "+" : ""}
                {mn.delta_roc_auc.toFixed(4)} that is{" "}
                <strong>{mn.demonstrated ? "demonstrated" : "not demonstrated"}</strong>.
                Against property-matched decoys from an unrelated library it reached{" "}
                {compoundRanking.groupFusion.roc_auc.toFixed(4)} on {b.n_targets} targets;
                treat that as the ceiling rather than the expectation.
              </>
            )}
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

          <SimilarityModeNote mode={result.similarityMode} />

          <div className="score-table-wrap">
            <table className="score-table candidate-score-table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Compound</th>
                  <th>Score</th>
                  <th>
                    {result.similarityMode?.mode === "group_fusion" ||
                    result.similarityMode?.mode === "hybrid_model_plus_fusion"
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
            {result.similarityMode?.mode === "hybrid_model_plus_fusion"
              ? compoundRanking.hybridNote
              : result.similarityMode?.mode === "group_fusion"
                ? compoundRanking.methodNote
                : "The similarity column is Morgan fingerprint (radius 2, 2048-bit) Tanimoto against the ligand co-crystallised in this structure — chemical resemblance only."}
            {result.similarityMode?.mode === "group_fusion" ||
            result.similarityMode?.mode === "hybrid_model_plus_fusion"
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
