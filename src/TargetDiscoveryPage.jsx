import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Panel } from "./benchUi";
import {
  fetchTargetClinicalActivity,
  getTargetExpressionProfile,
  runTargetDiscovery,
} from "./serverApi";
import DiseaseTypeahead from "./shared/DiseaseTypeahead";
import ClinicalActivityPanel from "./ClinicalActivityPanel";
import { MEASURED, SCORE_CHIPS, TARGET_DISCOVERY_COPY } from "./shared/validationCopy";
import "./validation.css";
import {
  ACTIVE_STATE_KEYS,
  getActiveState,
  saveHistoryEntry,
  setActiveState,
} from "./historyService";
import ReportExportButtons from "./ReportExportButtons";
import { buildTargetDiscoveryReportMarkdown, defaultReportFilename } from "./reportExport";
import TargetTriageMatrix from "./TargetTriageMatrix";
import TargetPocketPreview from "./TargetPocketPreview";

const DEFAULT_CUSTOM_WEIGHTS = {
  genetic_association: 0.9,
  somatic_mutation: 0.65,
  rna_expression: 0.25,
  crispr_screen: 0.55,
  known_drug: 0.15,
};

const CUSTOM_SLIDER_DEFS = [
  { key: "genetic_association", label: "Genetic Association (GWAS / Rare Variant)" },
  { key: "somatic_mutation", label: "Somatic Driver Mutations (COSMIC / IntOGen)" },
  { key: "crispr_screen", label: "CRISPR Screen & Affected Pathway" },
  { key: "rna_expression", label: "RNA Expression Differential" },
  { key: "known_drug", label: "Clinical Precedence (Known Drugs)" },
];

/**
 * How many ranked targets the table shows before the "show all" control.
 *
 * Presentation, not measurement. The evidence floor used to keep this list to
 * a few dozen rows as a side effect of gating which targets could be seen at
 * all; it was removed as a ranking filter because it discarded most of the
 * targets that went on to acquire a drug, so the length limit is explicit now.
 * 50 is the longest list Task 12 evaluates Stage 1 recall over (N = 10, 25,
 * 50), so the default view spans the range the pipeline is reported on.
 */
const DISCOVERY_ROWS_SHOWN = 50;

const TDL_FILTERS = [
  { id: "ALL", label: "All TDLs" },
  { id: "Tclin", label: "Tclin (Approved Drug)" },
  { id: "Tchem", label: "Tchem (Tool Compound)" },
  { id: "Tbio", label: "Tbio (Biological Only)" },
  { id: "Tdark", label: "Tdark (Unexplored)" },
];

function compareDiscoveryField(a, b, key) {
  if (key === "symbol" || key === "geneticLabel" || key === "evidenceSummary") {
    return String(a[key] || "").localeCompare(String(b[key] || ""));
  }
  if (key === "drugCount") return (a.drugCount ?? 0) - (b.drugCount ?? 0);
  if (key === "geneticScore") return (a.geneticScore ?? 0) - (b.geneticScore ?? 0);
  if (key === "publicationCount") return (a.publicationCount ?? 0) - (b.publicationCount ?? 0);
  if (key === "progressionScore") {
    // Out-of-scope targets sort last in either direction rather than as 0,
    // which would read as a low score instead of no score.
    const av = a.progressionScore;
    const bv = b.progressionScore;
    if (av === null && bv === null) return 0;
    if (av === null) return -1;
    if (bv === null) return 1;
    return av - bv;
  }
  if (key === "understudyScore") return (a.understudyScore ?? 0) - (b.understudyScore ?? 0);
  if (key === "evidenceScore") return (a.evidenceScore ?? 0) - (b.evidenceScore ?? 0);
  return (a.noveltyScore ?? 0) - (b.noveltyScore ?? 0);
}

/** Value at the given quantile of a numeric list (nulls excluded). */
function quantile(values, q) {
  const xs = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!xs.length) return null;
  const idx = (xs.length - 1) * q;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return lo === hi ? xs[lo] : xs[lo] + (xs[hi] - xs[lo]) * (idx - lo);
}

/**
 * A target high on one score and low on the other is the case this split
 * exists to surface, so it is marked within the current result set.
 */
function divergenceFor(row, cuts) {
  if (!cuts || row.progressionScore === null || row.progressionScore === undefined) return null;
  const u = row.understudyScore;
  const p = row.progressionScore;
  if (!Number.isFinite(u) || !Number.isFinite(p)) return null;
  if (u >= cuts.understudyHigh && p <= cuts.progressionLow) {
    return {
      label: "understudied",
      tooltip:
        "Top quartile for understudy, bottom quartile for progression in this result set: little is known about it, and the fitted model does not favour it.",
    };
  }
  if (u <= cuts.understudyLow && p >= cuts.progressionHigh) {
    return {
      label: "progressing",
      tooltip:
        "Bottom quartile for understudy, top quartile for progression in this result set: comparatively well studied, and the fitted model favours it.",
    };
  }
  return null;
}

/** Links to /validation and carries the held-out figure verbatim. */
function ValidationChip({ text }) {
  return (
    <a
      className="score-validation-chip"
      href="/validation"
      title={text}
      aria-label={text}
      onClick={(e) => e.stopPropagation()}
    >
      i
    </a>
  );
}

/**
 * Replaces NoveltyInfoTip, which described the drug-penalty formula
 * (biology / (1 + drugCount)) that was removed after it measured below
 * chance. Every figure comes from MEASURED so this tooltip and /validation
 * cannot state the same quantity differently.
 */
function EvidenceInfoTip() {
  return (
    <span className="score-tip">
      <button
        type="button"
        className="score-tip-btn"
        aria-label="How the evidence strength score is calculated"
      >
        i
      </button>
      <span className="score-tip-pop" role="tooltip">
        <strong>{TARGET_DISCOVERY_COPY.evidenceTipTitle}</strong>
        <span className="score-tip-lead">{TARGET_DISCOVERY_COPY.evidenceTipLead}</span>
        <ul>
          <li>
            <b>Biology:</b> genetic association weighted most, then rare-variant literature, somatic mutation,
            overall Open Targets score, literature, pathway, animal model.
          </li>
          <li>
            <b>Measured:</b> held-out ROC-AUC {MEASURED.understudy.rocUndrugged} on targets with no existing
            drug, {MEASURED.understudy.rocAllTargets} across all targets. Genetic association on its own scores{" "}
            {MEASURED.geneticAlone.rocCohort2} — chance — so evidence recorded in Open Targets is not evidence
            that a target is validated.
          </li>
          <li>
            <b>Not a drug penalty any more:</b> the 1 / (1 + drug count) term this score used to carry took it
            to ROC-AUC {MEASURED.removedNoveltyFormula.roc}, below chance, and was deleted. Drug count is a
            column you can sort on instead.
          </li>
        </ul>
        <span className="score-tip-lead">{TARGET_DISCOVERY_COPY.evidenceTipNotNovelty}</span>
      </span>
    </span>
  );
}

function DiscoveryTable({
  rows,
  sortKey,
  sortDir,
  onSort,
  onFindStructures,
  selectedPreviewSymbol,
  onInspectPocket,
  disease,
  onRedesignFailedDrug,
}) {
  const [expandedExpression, setExpandedExpression] = useState({});
  const [expressionProfiles, setExpressionProfiles] = useState({});
  // Fetched only when a row opens: the heaviest target measured pulled 1.55 MB
  // of trial records, and about 75% of rows have no clinical history at all.
  const [clinicalActivity, setClinicalActivity] = useState({});
  const [clinicalLoading, setClinicalLoading] = useState({});

  const sorted = useMemo(() => {
    const mul = sortDir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const cmp = compareDiscoveryField(a, b, sortKey);
      if (cmp !== 0) return cmp * mul;
      return String(a.symbol).localeCompare(String(b.symbol));
    });
  }, [rows, sortKey, sortDir]);

  const cols = [
    { key: "symbol", label: "Target / gene", sortable: true },
    // First of the score columns, because it is the one the rows are ordered
    // by. Until it was added, every score column was something to inspect and
    // none of them was the ranking, so sorting by "Understudy" replaced an
    // ordering the user had no way to see.
    { key: "evidenceScore", label: "Evidence score", sortable: true, chip: SCORE_CHIPS.evidence },
    { key: "understudyScore", label: "Understudy", sortable: true, chip: SCORE_CHIPS.understudy },
    { key: "progressionScore", label: "Progression", sortable: true, chip: SCORE_CHIPS.progression },
    { key: "publicationCount", label: "Publications", sortable: true, chip: SCORE_CHIPS.publications },
    { key: "geneticScore", label: "Genetic evidence", sortable: true },
    { key: "drugCount", label: "Drugs (any indication)", sortable: true },
    { key: "evidenceSummary", label: "Key evidence summary", sortable: false },
  ];

  // Quartile cuts over the current result set, for the divergence marker.
  const divergenceCuts = useMemo(() => {
    const us = rows.map((r) => r.understudyScore).filter((v) => Number.isFinite(v));
    const ps = rows.map((r) => r.progressionScore).filter((v) => Number.isFinite(v));
    if (us.length < 4 || ps.length < 4) return null;
    return {
      understudyHigh: quantile(us, 0.75),
      understudyLow: quantile(us, 0.25),
      progressionHigh: quantile(ps, 0.75),
      progressionLow: quantile(ps, 0.25),
    };
  }, [rows]);

  const toggleExpression = (symbol, ensemblId, safetyOrgans = []) => {
    const opening = !expandedExpression[symbol];
    setExpandedExpression((prev) => ({
      ...prev,
      [symbol]: !prev[symbol],
    }));
    if (opening && !(symbol in expressionProfiles)) {
      getTargetExpressionProfile(symbol, { ensemblId })
        .then((profile) => setExpressionProfiles((prev) => ({ ...prev, [symbol]: profile })))
        .catch(() => setExpressionProfiles((prev) => ({ ...prev, [symbol]: null })));
    }
    if (opening && !(symbol in clinicalActivity)) {
      setClinicalLoading((prev) => ({ ...prev, [symbol]: true }));
      fetchTargetClinicalActivity(ensemblId, {
        diseaseId: disease?.id || "",
        diseaseName: disease?.name || "",
        safetyOrgans,
      })
        .then((activity) => setClinicalActivity((prev) => ({ ...prev, [symbol]: activity })))
        .catch(() => setClinicalActivity((prev) => ({ ...prev, [symbol]: null })))
        .finally(() => setClinicalLoading((prev) => ({ ...prev, [symbol]: false })));
    }
  };

  return (
    <div className="score-table-wrap discovery-table-wrap">
      <table className="score-table candidate-score-table discovery-table">
        <thead>
          <tr>
            {cols.map((col) => {
              const active = sortKey === col.key;
              const ariaSort = active ? (sortDir === "asc" ? "ascending" : "descending") : "none";
              return (
                <th key={col.key} aria-sort={ariaSort}>
                  {col.sortable ? (
                    <button type="button" className={"score-th" + (active ? " active" : "")} onClick={() => onSort(col.key)}>
                      {col.label}
                      {col.chip ? <ValidationChip text={col.chip} /> : null}
                      <span className="sort-ind" aria-hidden="true">
                        {active ? (sortDir === "asc" ? "\u25b2" : "\u25bc") : "\u2195"}
                      </span>
                    </button>
                  ) : (
                    <span className="score-th">{col.label}</span>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const isExpanded = Boolean(expandedExpression[r.symbol]);
            const expProfile = isExpanded ? expressionProfiles[r.symbol] : null;
            const isPreviewing = selectedPreviewSymbol === r.symbol;
            const divergence = divergenceFor(r, divergenceCuts);

            return (
              <React.Fragment key={r.ensemblId || r.symbol}>
                <tr className={r.highNovelty ? "high-novelty" : r.wellEstablished ? "established-target" : ""}>
                  <td>
                    <div className="result-id">{r.symbol}</div>
                    <div className="score-title">{r.name}</div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                      {r.tdl ? (
                        <span
                          className="novelty-badge"
                          title={r.tdlDescription || r.tdlLabel || r.tdl}
                          style={{
                            background:
                              r.tdl === "Tclin"
                                ? "rgba(34, 197, 94, 0.14)"
                                : r.tdl === "Tchem"
                                  ? "rgba(56, 189, 248, 0.14)"
                                  : r.tdl === "Tbio"
                                    ? "rgba(168, 85, 247, 0.14)"
                                    : "rgba(148, 163, 184, 0.14)",
                            color:
                              r.tdl === "Tclin"
                                ? "#4ade80"
                                : r.tdl === "Tchem"
                                  ? "#38bdf8"
                                  : r.tdl === "Tbio"
                                    ? "#c084fc"
                                    : "#cbd5e1",
                            border: "1px solid currentColor",
                          }}
                        >
                          {r.tdl}
                        </span>
                      ) : null}
                      {r.highNovelty ? (
                        <span className="novelty-badge undrugged">
                          {TARGET_DISCOVERY_COPY.undruggedBadge}
                        </span>
                      ) : null}
                      {r.wellEstablished && !r.highNovelty ? (
                        <span className="novelty-badge established">Well-established</span>
                      ) : null}
                      {r.expectedMoA ? (
                        <span
                          className="novelty-badge"
                          title={`Directionality of effect: ${r.directionOfEffect || "context-dependent"} → ${r.expectedMoALabel || r.expectedMoA}`}
                          style={{
                            background: r.expectedMoA === "activator" ? "rgba(245, 158, 11, 0.14)" : "rgba(56, 189, 248, 0.14)",
                            color: r.expectedMoA === "activator" ? "#fbbf24" : "#38bdf8",
                            border: "1px solid currentColor",
                          }}
                        >
                          {r.expectedMoA === "activator"
                            ? "⚡ Activator / LoF target"
                            : r.expectedMoA === "inhibitor"
                              ? "🛡️ Inhibitor / GoF target"
                              : "⚖️ Modulator"}
                        </span>
                      ) : null}
                      {r.safetyProfile ? (
                        <span
                          className="novelty-badge"
                          style={{
                            background:
                              r.safetyProfile === "Pan-Essential Warning"
                                ? "rgba(239, 68, 68, 0.16)"
                                : r.safetyProfile === "Tissue-Specific"
                                  ? "rgba(34, 197, 94, 0.14)"
                                  : "rgba(148, 163, 184, 0.12)",
                            color:
                              r.safetyProfile === "Pan-Essential Warning"
                                ? "#f87171"
                                : r.safetyProfile === "Tissue-Specific"
                                  ? "#4ade80"
                                  : "#94a3b8",
                            border: "1px solid currentColor",
                          }}
                        >
                          {r.safetyProfile === "Pan-Essential Warning"
                            ? "⚠️ Pan-Essential Warning"
                            : r.safetyProfile}
                        </span>
                      ) : null}
                    </div>
                    {r.tractability?.topModality ? (
                      <div className="score-title" style={{ marginTop: 4 }}>
                        Tractability: {r.tractability.topModality}
                      </div>
                    ) : null}
                    {Array.isArray(r.paralogs) && r.paralogs.length > 0 ? (
                      <div className="score-title" style={{ marginTop: 2, color: "#cbd5e1" }}>
                        Homologous paralogs (&gt;65%):{" "}
                        {r.paralogs
                          .slice(0, 3)
                          .map((p) => `${p.symbol} (${p.identityPct}%)`)
                          .join(", ")}
                      </div>
                    ) : null}
                    {r.safety?.hasKnownSafetyFlags ? (
                      <div className="score-title" style={{ color: "#f87171", marginTop: 2 }}>
                        ⚠️ {r.safety.badge}
                        {r.safety.topOrgans?.length ? ` (${r.safety.topOrgans.join(", ")})` : ""}
                      </div>
                    ) : null}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                      <button
                        type="button"
                        className={"btn-expression-toggle" + (isExpanded ? " active" : "")}
                        onClick={() => toggleExpression(r.symbol, r.ensemblId, r.safety?.topOrgans || [])}
                        aria-expanded={isExpanded}
                        title="View tissue expression distribution and clinical trial history"
                      >
                        <span>🧬 Tissue Expression &amp; Clinical Trials</span>
                        <span>{isExpanded ? "▲" : "▼"}</span>
                      </button>
                      {onInspectPocket ? (
                        <button
                          type="button"
                          className={"btn-expression-toggle" + (isPreviewing ? " active" : "")}
                          onClick={() => onInspectPocket(r)}
                          title="Inspect 3D binding pocket and conformation in-place"
                        >
                          <span>🔬 3D Pocket Preview</span>
                        </button>
                      ) : null}
                    </div>
                  </td>
                  <td className="mono score-num">{(r.evidenceScore ?? 0).toFixed(1)}</td>
                  <td className="mono score-num">
                    {(r.understudyScore ?? 0).toFixed(1)}
                    {divergence ? (
                      <span className="divergence-flag" title={divergence.tooltip}>
                        {divergence.label}
                      </span>
                    ) : null}
                  </td>
                  <td className="mono score-num">
                    {r.progressionScore === null || r.progressionScore === undefined ? (
                      <span
                        className="score-out-of-scope"
                        title="Not scored: this target already has an approved or clinical-stage drug, outside the validated cohort."
                      >
                        —
                      </span>
                    ) : (
                      r.progressionScore.toFixed(1)
                    )}
                  </td>
                  <td className="mono">{(r.publicationCount ?? 0).toLocaleString()}</td>
                  <td>
                    <div className={"genetic-strength " + r.geneticLevel}>{r.geneticLabel}</div>
                    <div className="score-title">{(r.geneticScore * 100).toFixed(0)} genetic score</div>
                  </td>
                  <td className="mono">{r.drugCount}</td>
                  <td>
                    <div className="repurpose-blurb">{r.explanation}</div>
                    <div className="score-title">{r.evidenceSummary}</div>
                    <button type="button" className="btn btn-target discovery-handoff" onClick={() => onFindStructures(r)}>
                      Find PDB structures for this target
                    </button>
                  </td>
                </tr>
                {isExpanded && expProfile && (
                  <tr className="expression-expanded-row">
                    <td colSpan={7}>
                      <div className="expression-drawer-card">
                        <div className="expression-header-row">
                          <div className="expression-title-group">
                            <h4 className="expression-title">
                              Gene Expression Context & Tissue Specificity — {r.symbol}
                            </h4>
                            <span className={"expression-badge " + expProfile.specificity}>
                              {expProfile.specificityBadge}
                            </span>
                          </div>
                          <span className="mono hint" style={{ margin: 0 }}>
                            {expProfile.available
                              ? `Primary: ${expProfile.primaryTissue} (${expProfile.primaryTpm} TPM) · tau ${expProfile.tau}`
                              : "No expression data"}
                          </span>
                        </div>

                        <div className="expression-intro">
                          A target expressed narrowly in diseased tissue is generally a safer, more selective drug target
                          than one expressed broadly throughout the body, since broad expression raises the risk of
                          systemic off-target and mechanism-based side effects.
                        </div>

                        <div className="expression-synthesis-box">
                          <strong>{expProfile.available ? "Physiological Specificity Assessment" : "No Expression Data"}</strong>
                          {expProfile.available ? expProfile.synthesis : expProfile.reason}
                        </div>

                        {expProfile.available && (
                          <div className="expression-chart-wrap">
                            <div className="expression-chart-header">
                              <span>Tissue / Anatomical System</span>
                              <span>Baseline RNA (TPM)</span>
                            </div>
                            <div className="expression-bar-list">
                              {expProfile.tissues.slice(0, 8).map((tissue) => (
                                <div key={tissue.id} className="expression-bar-row">
                                  <div className="expression-tissue-meta">
                                    <span className="expression-tissue-name">{tissue.name}</span>
                                    <span className="expression-tissue-system">{tissue.organSystem}</span>
                                  </div>
                                  <div className="expression-bar-track" title={`${tissue.name}: ${tissue.tpm} TPM`}>
                                    <div
                                      className={
                                        "expression-bar-fill" +
                                        (tissue.id === expProfile.tissues[0].id ? " primary-tissue" : "")
                                      }
                                      style={{ width: `${tissue.relativePercent}%` }}
                                    />
                                  </div>
                                  <div className="expression-bar-val mono">{tissue.tpm} TPM</div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <ClinicalActivityPanel
                          symbol={r.symbol}
                          activity={clinicalActivity[r.symbol]}
                          loading={Boolean(clinicalLoading[r.symbol])}
                          onRedesignFailedDrug={onRedesignFailedDrug}
                        />

                        <div className="expression-limit-note">
                          <strong>Methodology note:</strong>{" "}
                          {expProfile.available ? (
                            <>
                              Median TPM per tissue from {expProfile.source?.name}, across {expProfile.source?.tissueCount}{" "}
                              GTEx tissues for healthy adult donors. Specificity is the tau index (Yanai et al., 2005):
                              tau = Σ(1 − x<sub>i</sub>/x<sub>max</sub>)/(n − 1), where 0 is even expression everywhere and 1
                              is a single tissue. Expression in diseased or inflamed tissue can differ from healthy baseline.
                            </>
                          ) : (
                            <>
                              TargetForge shows GTEx medians from the Open Targets Platform and nothing else. When a gene has
                              no GTEx profile, no values are shown — earlier versions of this page filled the gap with
                              generated numbers, which has been removed.
                            </>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function TargetDiscoveryPage() {
  const navigate = useNavigate();

  const savedActive = useMemo(() => getActiveState(ACTIVE_STATE_KEYS.TARGET_DISCOVERY), []);
  const [query, setQuery] = useState(() => savedActive?.query || "");
  const [profile, setProfile] = useState(() => savedActive?.profile || "novel_discovery");
  const [customSlidersOpen, setCustomSlidersOpen] = useState(() => Boolean(savedActive?.customSlidersOpen));
  const [customWeights, setCustomWeights] = useState(() => savedActive?.customWeights || DEFAULT_CUSTOM_WEIGHTS);
  const [useCustomWeights, setUseCustomWeights] = useState(() => Boolean(savedActive?.useCustomWeights));
  const [tdlFilter, setTdlFilter] = useState(() => savedActive?.tdlFilter || "ALL");
  const [previewTarget, setPreviewTarget] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(() => savedActive?.result || null);
  const [view, setView] = useState(() => savedActive?.view || "novelty");
  const [sort, setSort] = useState(() => savedActive?.sort || { key: "noveltyScore", dir: "desc" });
  const [showAllRows, setShowAllRows] = useState(false);
  const reqId = useRef(0);

  useEffect(() => {
    setActiveState(ACTIVE_STATE_KEYS.TARGET_DISCOVERY, {
      query,
      profile,
      customSlidersOpen,
      customWeights,
      useCustomWeights,
      tdlFilter,
      result,
      view,
      sort,
    });
  }, [query, profile, customSlidersOpen, customWeights, useCustomWeights, tdlFilter, result, view, sort]);

  const runSearch = async (
    raw,
    diseaseHint = null,
    profileOverride = null,
    customWeightsOverride = undefined
  ) => {
    const q = String(raw || query).trim();
    const activeProfile = profileOverride || profile;
    const activeCustomWeights =
      customWeightsOverride !== undefined
        ? customWeightsOverride
        : useCustomWeights
          ? customWeights
          : null;
    if (!q && !diseaseHint) return;
    const myReq = ++reqId.current;
    setLoading(true);
    setError("");
    setResult(null);
    setPreviewTarget(null);
    setView(activeProfile === "repurposing" ? "established" : "novelty");
    setSort({ key: "noveltyScore", dir: "desc" });
    try {
      const callOpts = { diseaseHint, profile: activeProfile };
      if (activeCustomWeights) {
        callOpts.customWeights = activeCustomWeights;
      }
      const data = await runTargetDiscovery(q, callOpts);
      if (reqId.current !== myReq) return;
      if (data.error) {
        setError(data.error);
        return;
      }
      setResult(data);

      const diseaseLabel = data?.disease?.name || q;
      const targetsList = data?.novelty || data?.targets || [];
      const topTarget = targetsList[0];
      const summaryText = topTarget
        ? `${targetsList.length} targets identified · Top lead: ${topTarget.symbol} (score ${(topTarget.profileScore ?? topTarget.noveltyScore)?.toFixed(1) ?? "n/a"})`
        : `${targetsList.length} candidate targets identified for ${diseaseLabel}`;

      saveHistoryEntry({
        type: "target-discovery",
        title: `Target Discovery: ${diseaseLabel}`,
        summary: summaryText,
        inputs: {
          query: q,
          profile: activeCustomWeights ? "custom" : activeProfile,
          diseaseName: diseaseLabel,
          diseaseId: data?.disease?.id || null,
        },
        snapshot: {
          result: data,
          query: q,
          profile: activeProfile,
          view: activeProfile === "repurposing" ? "established" : "novelty",
          sort: { key: "noveltyScore", dir: "desc" },
        },
      });
    } catch (e) {
      if (reqId.current === myReq) setError(e.message || "Target discovery failed.");
    } finally {
      if (reqId.current === myReq) setLoading(false);
    }
  };

  const onProfileChange = (nextProfile) => {
    setProfile(nextProfile);
    setUseCustomWeights(false);
    if (query.trim() || result?.disease) {
      runSearch(query || result?.disease?.name, result?.disease || null, nextProfile, null);
    }
  };

  const handleSliderChange = (key, val) => {
    const next = { ...customWeights, [key]: Number(val) };
    setCustomWeights(next);
    setUseCustomWeights(true);
  };

  const applyCustomWeights = () => {
    setUseCustomWeights(true);
    if (query.trim() || result?.disease) {
      runSearch(query || result?.disease?.name, result?.disease || null, profile, customWeights);
    }
  };

  const resetCustomWeights = () => {
    setCustomWeights(DEFAULT_CUSTOM_WEIGHTS);
    setUseCustomWeights(false);
    if (query.trim() || result?.disease) {
      runSearch(query || result?.disease?.name, result?.disease || null, profile, null);
    }
  };

  const onSort = (key) => {
    setSort((prev) => {
      if (prev.key === key) return { key, dir: prev.dir === "desc" ? "asc" : "desc" };
      return { key, dir: key === "symbol" || key === "geneticLabel" ? "asc" : "desc" };
    });
  };

  const onFindStructures = (row) => {
    const symbol = row?.symbol || "";
    if (!symbol) return;
    const params = new URLSearchParams({
      q: symbol,
      from: "target-discovery",
    });
    if (row?.expectedMoA) params.set("moa", row.expectedMoA);
    if (row?.uniprotId) params.set("uniprot", row.uniprotId);
    navigate(`/?${params.toString()}`);
  };

  const onInspectPocket = (row) => {
    setPreviewTarget((prev) => (prev?.symbol === row?.symbol ? null : row));
  };

  const onRedesignFailedDrug = ({ symbol, drugName, mode, reason }) => {
    const params = new URLSearchParams();
    if (drugName) params.set("drug", drugName);
    if (mode) params.set("mode", mode);
    if (symbol) params.set("target", symbol);
    if (reason) params.set("reason", reason);
    navigate(`/evolution?${params.toString()}`);
  };

  const onCommitTargetAndPocket = (targetRow, structureRow) => {
    const symbol = targetRow?.symbol || "";
    const stagedProtein = {
      ...structureRow,
      queryName: symbol || structureRow?.id,
      symbol,
      expectedMoA: targetRow?.expectedMoA,
      uniprotId: targetRow?.uniprotId || structureRow?.uniprotId,
      tdl: targetRow?.tdl,
      safetyProfile: targetRow?.safetyProfile,
      paralogs: targetRow?.paralogs || [],
    };
    const existingBench = getActiveState(ACTIVE_STATE_KEYS.BENCH) || {};
    setActiveState(ACTIVE_STATE_KEYS.BENCH, {
      ...existingBench,
      protein: stagedProtein,
      aiResult: null,
    });
    const params = new URLSearchParams({
      q: symbol || structureRow?.id || "",
      from: "target-discovery",
      committed: "1",
    });
    if (targetRow?.expectedMoA) params.set("moa", targetRow.expectedMoA);
    if (targetRow?.uniprotId) params.set("uniprot", targetRow.uniprotId);
    navigate(`/?${params.toString()}`);
  };

  const rankedRows = useMemo(() => {
    const baseRows = view === "established" ? result?.established || [] : result?.novelty || [];
    if (tdlFilter === "ALL") return baseRows;
    return baseRows.filter((r) => (r.tdl || "Tbio") === tdlFilter);
  }, [view, result, tdlFilter]);

  /**
   * The ranked list is no longer pre-filtered by the evidence floor, which cut
   * it to a few dozen rows by discarding most of the targets that went on to
   * acquire a drug. It can now run to hundreds, so the table shows the top of
   * the ranking and offers the rest.
   *
   * DISCOVERY_ROWS_SHOWN is presentation, not measurement: 50 is the longest
   * list Task 12 evaluates Stage 1 recall over, so the default view spans the
   * range the pipeline is reported on.
   */
  const rows = useMemo(
    () => (showAllRows ? rankedRows : rankedRows.slice(0, DISCOVERY_ROWS_SHOWN)),
    [rankedRows, showAllRows]
  );

  useEffect(() => {
    setShowAllRows(false);
  }, [view, tdlFilter, result]);

  const hiddenRowCount = Math.max(0, rankedRows.length - rows.length);
  const headline = (result?.novelty || []).filter((r) => r.highNovelty).slice(0, 8);
  const diseaseName = result?.disease?.name || "";

  return (
    <>
      <div className="hero">
        <div className="hero-eyebrow">TargetForge · target discovery</div>
        <h1>Target Discovery</h1>
        <p>{TARGET_DISCOVERY_COPY.lead}</p>
      </div>

      <div className="grid with-scores">
        <Panel eyebrow="Open Targets Platform" title="Search a disease" kind="target">
          <div className="discovery-profile-bar" style={{ marginBottom: 12 }}>
            <div className="hint" style={{ marginBottom: 6, fontWeight: 600 }}>
              Evidence Weighting Profile:
            </div>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "center",
              }}
            >
              <div className="view-toggle" role="radiogroup" aria-label="Evidence weighting profile">
                <button
                  type="button"
                  role="radio"
                  aria-checked={profile === "novel_discovery" && !useCustomWeights}
                  className={"chip" + (profile === "novel_discovery" && !useCustomWeights ? " active" : "")}
                  onClick={() => onProfileChange("novel_discovery")}
                >
                  Genetic &amp; Somatic Evidence (Genetics &amp; CRISPR weighted)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={profile === "repurposing" && !useCustomWeights}
                  className={"chip" + (profile === "repurposing" && !useCustomWeights ? " active" : "")}
                  onClick={() => onProfileChange("repurposing")}
                >
                  Repurposing (Clinical Precedence &amp; Tractability)
                </button>
              </div>
              <button
                type="button"
                className={"chip" + (customSlidersOpen || useCustomWeights ? " active" : "")}
                aria-expanded={customSlidersOpen}
                onClick={() => setCustomSlidersOpen((o) => !o)}
              >
                {useCustomWeights ? "⚙️ Custom Evidence Weights (Active)" : "⚙️ Custom Evidence Weights"}
              </button>
            </div>

            {customSlidersOpen && (
              <div
                data-testid="custom-evidence-weights-panel"
                style={{
                  marginTop: 10,
                  padding: 12,
                  borderRadius: 8,
                  background: "rgba(15, 23, 42, 0.65)",
                  border: "1px solid rgba(148, 163, 184, 0.24)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 8,
                    flexWrap: "wrap",
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 13, fontWeight: 600, color: "#e2e8f0" }}>
                    Custom Datatype Pillar Weights (0.0 – 1.0)
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="chip active" onClick={applyCustomWeights}>
                      Apply Custom Weights
                    </button>
                    <button type="button" className="chip" onClick={resetCustomWeights}>
                      Reset to Preset
                    </button>
                  </div>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                    gap: 10,
                  }}
                >
                  {CUSTOM_SLIDER_DEFS.map((slider) => {
                    const val = Number(customWeights[slider.key] ?? 0.5);
                    return (
                      <label
                        key={slider.key}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 4,
                          fontSize: 12,
                          color: "#cbd5e1",
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between" }}>
                          <span>{slider.label}</span>
                          <span className="mono">{val.toFixed(2)}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max="1"
                          step="0.05"
                          aria-label={slider.label}
                          value={val}
                          onChange={(e) => handleSliderChange(slider.key, e.target.value)}
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="search-row discovery-search-row">
            <DiseaseTypeahead
              value={query}
              onChange={setQuery}
              onSelect={(hit) => {
                setQuery(hit.name);
                runSearch(hit.name, hit);
              }}
              onSubmit={(raw) => runSearch(raw)}
              placeholder="Disease name (e.g. pancreatic cancer, chronic myeloid leukemia)"
            />
            <button className="btn btn-target" onClick={() => runSearch(query)} disabled={loading || !query.trim()}>
              {loading ? <span className="spinner" /> : null}
              Search
            </button>
          </div>
          <div className="hint">
            Autocomplete and associations come from the Open Targets Platform GraphQL API. Results are cached by
            disease ID for 24 hours.
          </div>
          {error && <div className="error-msg">{error}</div>}
          {loading && (
            <div className="repurpose-progress" role="status" aria-live="polite">
              <div className="repurpose-progress-label">Querying Open Targets for associated targets…</div>
            </div>
          )}
          {!loading && !result && !error && (
            <div className="empty-state">
              Search a disease to list the protein targets Open Targets records evidence for, with the drug count
              for each shown as its own column.
            </div>
          )}
        </Panel>
      </div>

      {result && (
        <div className="handoff-panel">
          <Panel
            eyebrow={TARGET_DISCOVERY_COPY.undruggedPanelEyebrow}
            title={`Targets for ${diseaseName}`}
            kind="candidate"
          >
            {result.fromCache && (
              <div className="source-pill">
                Reused today's Open Targets results for {result.disease.id} — cache-first, no new API call
              </div>
            )}
            <div className="hint" style={{ marginTop: result.fromCache ? 10 : 0 }}>
              Resolved to <span className="mono">{result.disease.id}</span>
              {result.disease.associationCount
                ? ` · ${result.disease.associationCount.toLocaleString()} associations in Open Targets, showing the top ${result.fetchedCount} by overall score`
                : ""}
              . Known-drug counts use <span className="mono">target.drugAndClinicalCandidates.count</span> (the
              current schema; the older <span className="mono">knownDrugs</span> field is gone).
            </div>

            {/*
              Was a .recommend "winner" callout headed "Undrugged, genetically
              supported leads" / "High-novelty targets", which presented the one
              combination the benchmark argues against as the page's
              recommendation. Now a neutral grouping that states the direction,
              and the figure shown is the evidence score the table sorts on
              rather than the deprecated noveltyScore alias.

              The old heading also carried a literal "🆕" escape in
              JSX text rather than an emoji, so users were shown the escape
              sequence. Removed with the block.
            */}
            {headline.length > 0 && view === "novelty" && (
              <div className="evidence-group-note">
                <div className="evidence-group-title">
                  {TARGET_DISCOVERY_COPY.undruggedGroupLabel} — {diseaseName}
                </div>
                <div className="evidence-group-caveat">
                  {headline.length} gene{headline.length === 1 ? "" : "s"} with recorded evidence and no
                  approved or clinical drug for this disease. This is not a shortlist: Task 8 measured existing
                  compound count as the strongest single predictor of a target reaching the clinic (held-out
                  ROC-AUC {MEASURED.tractability.compoundCount}), so the absence of chemistry points away from
                  progression rather than towards it.
                </div>
                <ul className="rank-bullets">
                  {headline.map((row) => (
                    <li key={row.ensemblId}>
                      <b>{row.symbol}</b> (evidence {(row.understudyScore ?? 0).toFixed(1)}) —{" "}
                      {row.explanation}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="discovery-toolbar" style={{ flexWrap: "wrap", gap: 8 }}>
              <div className="view-toggle" role="tablist" aria-label="Result view">
                <button
                  type="button"
                  className={"chip" + (view === "novelty" ? " active" : "")}
                  onClick={() => {
                    setView("novelty");
                    setSort({ key: "noveltyScore", dir: "desc" });
                  }}
                >
                  No drug for this disease · {result.novelty.length}
                </button>
                <button
                  type="button"
                  className={"chip" + (view === "established" ? " active" : "")}
                  onClick={() => {
                    setView("established");
                    setSort({ key: "noveltyScore", dir: "desc" });
                  }}
                >
                  Well-established targets · {result.established.length}
                </button>
              </div>
              <EvidenceInfoTip />
              <ReportExportButtons
                compact
                label="Export report"
                filename={defaultReportFilename("target-discovery-report", diseaseName)}
                getMarkdown={() =>
                  buildTargetDiscoveryReportMarkdown({
                    result,
                    query,
                    view,
                  })
                }
              />
            </div>

            <div
              className="tdl-filter-bar"
              role="group"
              aria-label="Filter targets by Pharos Target Development Level"
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                alignItems: "center",
                marginTop: 8,
                marginBottom: 10,
              }}
            >
              <span className="hint" style={{ margin: 0, marginRight: 4 }}>
                Pharos TDL Filter:
              </span>
              {TDL_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={"chip" + (tdlFilter === f.id ? " active" : "")}
                  onClick={() => setTdlFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {view === "established" && (
              <div className="hint">
                High overall association and three or more existing approved or investigational drugs. These are
                the already-explored end of the same Open Targets result — useful context, not the discovery default.
              </div>
            )}

            <TargetTriageMatrix
              rows={rows}
              selectedPreviewSymbol={previewTarget?.symbol || null}
              onInspectPocket={onInspectPocket}
              onFindStructures={onFindStructures}
            />

            {previewTarget && (
              <TargetPocketPreview
                target={previewTarget}
                onCommitToBench={onCommitTargetAndPocket}
                onClose={() => setPreviewTarget(null)}
              />
            )}

            {rows.length === 0 ? (
              <div className="empty-state">
                {tdlFilter !== "ALL"
                  ? `No targets in this view matched Pharos TDL filter "${tdlFilter}".`
                  : view === "established"
                    ? "No well-established (high association, many existing drugs) targets in this result set."
                    : "Open Targets records no target associations for this disease."}
              </div>
            ) : (
              <DiscoveryTable
                rows={rows}
                sortKey={sort.key}
                sortDir={sort.dir}
                onSort={onSort}
                onFindStructures={onFindStructures}
                selectedPreviewSymbol={previewTarget?.symbol || null}
                onInspectPocket={onInspectPocket}
                disease={result?.disease || null}
                onRedesignFailedDrug={onRedesignFailedDrug}
              />
            )}

            {hiddenRowCount > 0 && (
              <div className="discovery-show-more">
                <button type="button" className="btn btn-ghost-sm" onClick={() => setShowAllRows(true)}>
                  Show all {rankedRows.length} ranked targets
                </button>
                <span className="hint" style={{ margin: 0 }}>
                  Showing the top {rows.length} by evidence score. The remaining {hiddenRowCount} rank
                  below them; they are not excluded.
                </span>
              </div>
            )}
            {showAllRows && rankedRows.length > DISCOVERY_ROWS_SHOWN && (
              <div className="discovery-show-more">
                <button type="button" className="btn btn-ghost-sm" onClick={() => setShowAllRows(false)}>
                  Show top {DISCOVERY_ROWS_SHOWN} only
                </button>
              </div>
            )}

            <div className="lipinski-note">
              Association and drug counts are from the{" "}
              <a href="https://platform.opentargets.org" target="_blank" rel="noreferrer">
                Open Targets Platform
              </a>
              . The evidence and progression columns are TargetForge rankings, unrelated to Open Targets&apos; own
              recency-based <span className="mono">novelty</span> field, which this app does not use. A high
              evidence score means the literature already supports the target, not that it is unexplored and not
              that it is druggable. Held-out performance for both columns, and for the formula that was removed
              for scoring below chance, is on the{" "}
              <a href="/validation">validation page</a>.
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

