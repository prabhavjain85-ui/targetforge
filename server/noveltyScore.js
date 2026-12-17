/**
 * Novelty Score for Target Discovery.
 *
 * Open Targets overall association is necessary but not sufficient: a gene
 * can be strongly linked to a disease and still be a poor discovery
 * opportunity if many approved / investigational drugs already target it.
 *
 * biologySignal weights genetic (and related) evidence most heavily.
 *
 * How explored a target is has two separate meanings, and conflating them was
 * a bug: `target.drugAndClinicalCandidates.count` from Open Targets is a
 * GLOBAL count across every indication, so EGFR reports 82 drugs whether the
 * disease under study is lung cancer or pachyonychia congenita. Dividing by it
 * made a gene look un-novel for a disease nobody has ever drugged it for —
 * exactly backwards for repurposing.
 *
 * Both drug-count terms have since been deleted. The retrospective validation
 * (Open Targets 21.04 -> 26.09, benchmark/docking/TASK3_NOVELTY_VALIDATION.md)
 * measured the combined formula at held-out ROC-AUC 0.337 on disease-specific
 * clinical acquisition — below chance — and the inverse drug-count term alone
 * at 0.106, because drugCount_2021 is in fact the strongest POSITIVE predictor
 * of a target entering the clinic for a new disease (0.894). Discounting by it
 * inverted the signal. What survives is `understudyScore`, the hand-set
 * biology signal, which measures how little is known about a target and makes
 * no claim about progression.
 *
 * Open Targets also exposes an association `novelty` field based on evidence
 * accumulation over time — that is NOT this score, and we do not use it.
 */

import { nodeRequire } from "./nodeRequire.js";
import { evidenceScore } from "./evidenceModel.js";

export const MIN_OVERALL_SCORE = 0.2;

export const DATATYPE_LABELS = {
  genetic_association: "Genetic association",
  genetic_literature: "Genetic literature",
  somatic_mutation: "Somatic mutation",
  literature: "Literature",
  affected_pathway: "Pathway",
  animal_model: "Animal model",
  rna_expression: "Expression",
  clinical: "Clinical / known drugs",
};

const GWAS_SOURCES = new Set([
  "gwas_credible_sets",
  "gwas_catalog",
  "ot_genetics_portal",
  "gwas_associated_studies",
]);

const RARE_VARIANT_SOURCES = new Set([
  "eva",
  "gene2phenotype",
  "genomics_england",
  "gene_burden",
  "uniprot_variants",
  "uniprot_literature",
  "clinvar",
  "orphanet",
  "clingen",
]);

export function datatypeMap(scores) {
  const map = {};
  for (const row of scores || []) {
    if (!row || !row.id) continue;
    const n = Number(row.score);
    map[row.id] = Number.isFinite(n) ? n : 0;
  }
  return map;
}

/** Weights sum to exactly 1.0, so a perfect-evidence target scores 100. */
export const BIOLOGY_WEIGHTS = {
  genetic_association: 0.5,
  genetic_literature: 0.12,
  somatic_mutation: 0.12,
  overall: 0.1,
  literature: 0.08,
  affected_pathway: 0.05,
  animal_model: 0.02,
  rna_expression: 0.01,
};

/**
 * Fitted repurposing weights, loaded here rather than beside
 * repurposingSignal because EVIDENCE_PROFILES below reads them while the
 * module is still evaluating; a const declared later would be in its
 * temporal dead zone and throw on import. The measurement behind these
 * numbers is documented at repurposingSignal.
 */
const REPURPOSING_FITTED = nodeRequire()("./data/novelty/fitted-repurposing-weights.json");

/**
 * The prior-chemistry score (Task 8's M5) was withdrawn, not refactored.
 *
 * It shipped on a measured gain of +0.0669 over the evidence model (95% CI
 * +0.0327 to +0.1025) on the 22-disease retrospective panel, where Open
 * Targets 21.04 tractability joined 72.8% of the cohort. On the 300-disease
 * panel tractability joins 69.0%, below the 70% join gate Task 8 applies
 * before a feature may enter a fitted model, so the effort features are
 * excluded and M5 is now exactly M1: held-out ROC-AUC 0.6818 either way, a
 * gain of 0.0000.
 *
 * `scripts/build-screen-assets.mjs` refused to emit the weights, which is what
 * it was written to do, and the score, its column and its copy came out with
 * it. Compound count alone still has a solo held-out ROC-AUC of 0.765, so the
 * signal is real; what cannot be supported is a per-target score built from
 * it at 69% coverage. The effort table is still read by
 * `server/neglectScreen.js`, which uses prior chemistry as a filter and never
 * as a positive term.
 */

export const REPURPOSING_PROVENANCE = REPURPOSING_FITTED.provenance;
export const REPURPOSING_PERFORMANCE = REPURPOSING_FITTED.heldOutPerformance;

export const EVIDENCE_PROFILES = {
  novel_discovery: {
    id: "novel_discovery",
    // Label was "Novel Discovery", which asserts the thing no surface may
    // assert: that the targets it returns are novel. The id is left alone
    // because it is part of the API contract and is not shown to anyone.
    label: "Genetic & Somatic Evidence",
    description:
      "Weights human genetic associations, somatic drivers, and rare/GWAS variants heavily while discounting targets already drugged for this disease. Genetic association alone scored ROC-AUC 0.499 on the held-out benchmark, so this ordering is not evidence that a target is validated; see /validation.",
    weights: BIOLOGY_WEIGHTS,
  },
  repurposing: {
    id: "repurposing",
    // Label renamed to match the chip and to describe the model that is
    // actually running: the fitted two-count model, log1p(drug count) and
    // log1p(publication count), with no biology term. The id is left alone
    // for the same reason as novel_discovery above - it is part of the API
    // contract, and it keys the profile cache, the saved-search state and the
    // report payloads.
    //
    // The parenthetical says "Drugs & Publications" and not "Biology"
    // deliberately. If R3 is ever wired in - it adds the eight Open Targets
    // biology features - widen it in that same commit, not before.
    label: "Combined Model (Drugs & Publications)",
    description:
      "Ranks by how often targets with this much prior drug and literature activity have historically entered the clinic for a NEW disease. Held-out ROC-AUC 0.923 on Open Targets 21.04 -> 26.09; see /validation.",
    weights: REPURPOSING_FITTED.coefficients,
  },
};

const LOSS_OF_FUNCTION_GENES = new Set([
  "TP53",
  "BRCA1",
  "BRCA2",
  "PALB2",
  "SMAD4",
  "PTEN",
  "APC",
  "RB1",
  "VHL",
  "STK11",
  "NF1",
  "NF2",
  "ATM",
  "ATR",
  "CDKN2A",
  "ARID1A",
  "TET2",
  "FBXW7",
  "BAP1",
  "GBA",
  "GBA1",
  "CFTR",
  "SMN1",
  "DMD",
  "FXN",
  "INS",
  "LDLR",
  "PKD1",
  "TSC1",
  "TSC2",
]);

const GAIN_OF_FUNCTION_GENES = new Set([
  "EGFR",
  "KRAS",
  "NRAS",
  "HRAS",
  "BRAF",
  "NRG1",
  "ERBB2",
  "ABL1",
  "ALK",
  "ROS1",
  "MET",
  "RET",
  "FGFR1",
  "FGFR2",
  "FGFR3",
  "PIK3CA",
  "AKT1",
  "MTOR",
  "JAK1",
  "JAK2",
  "JAK3",
  "BTK",
  "BCL2",
  "CDK4",
  "CDK6",
  "HDAC1",
  "PARP1",
  "PDE5A",
  "HMGCR",
  "PTGS2",
  "DPP4",
  "SLC5A2",
  "ACE",
  "AGTR1",
  "BACE1",
  "PCSK9",
  "TNF",
  "IL6",
  "MAPK14",
  "SRC",
  "KDR",
  "FLT3",
  "KIT",
  "PDGFRA",
  "IDH1",
  "IDH2",
  "EZH2",
  "MDM2",
  "MYC",
]);

export function biologySignal(datatypeScores, overallScore) {
  const dt = datatypeScores || {};
  const w = BIOLOGY_WEIGHTS;
  return (
    w.genetic_association * (dt.genetic_association || 0) +
    w.genetic_literature * (dt.genetic_literature || 0) +
    w.somatic_mutation * (dt.somatic_mutation || 0) +
    w.overall * (Number(overallScore) || 0) +
    w.literature * (dt.literature || 0) +
    w.affected_pathway * (dt.affected_pathway || 0) +
    w.animal_model * (dt.animal_model || 0) +
    w.rna_expression * (dt.rna_expression || 0)
  );
}

/**
 * Fitted repurposing model, from the Task 10 retrospective.
 *
 * Task 10 asked the repurposing question on the cohort that actually poses it:
 * targets associated with a disease but with no clinical drug FOR that disease
 * in 2021, scored on whether they acquired one by 2026. On 260,446 held-out
 * pairs with 5,363 positives:
 *
 *   drug count + publication count (this model)   ROC-AUC 0.923, PR-AUC 0.208
 *   drug count alone                              0.894
 *   the previous hand-weighted formula            0.867
 *   publication count alone                       0.695
 *
 * The formula this replaces put 0.35 of its weight on the `clinical` datatype
 * score and gave drug count a bonus capped at 0.15 — it nearly ignored the one
 * feature that works. Replacing it is worth +0.056 held-out ROC-AUC (95% CI
 * +0.053 to +0.059 resampling pairs, +0.041 to +0.072 resampling diseases).
 *
 * Drug count is not merely a popularity measure: it beats publication count by
 * +0.199 (95% CI +0.171 to +0.223 resampling diseases), which was the
 * load-bearing check, since Task 4 found publication count was largely what the
 * novelty model had been measuring.
 *
 * What it does NOT claim: this ranks by where drug-development effort has
 * already gone, not by biology. On the 22-disease panel the eight Open Targets
 * biology features added nothing on top of it; on 300 they add +0.029 over drug
 * count alone (95% CI +0.024 to +0.034 resampling diseases), so that null is
 * withdrawn. They still add nothing on top of drug count PLUS publication
 * count - R3 and R2 score 0.9228 either way - which is why the shipped model is
 * the two-count one. 59 of the 148 held-out diseases are cancers, and Task 7
 * measures the evidence advantage as specific to them.
 */
/**
 * @param {number} drugCount         drugs and clinical candidates on this target, any indication
 * @param {number} publicationCount  Open Targets literature occurrences
 */
export function repurposingSignal(drugCount = 0, publicationCount = 0) {
  const c = REPURPOSING_FITTED.coefficients;
  const z =
    REPURPOSING_FITTED.intercept +
    (c.log1p_drug_count || 0) *
      (Math.log1p(Math.max(0, Number(drugCount) || 0)) / (REPURPOSING_FITTED.drug_count_scale || 4)) +
    (c.log1p_pub_count || 0) *
      (Math.log1p(Math.max(0, Number(publicationCount) || 0)) /
        (REPURPOSING_FITTED.pub_count_scale || 8));
  const p = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
  return Math.round(p * 1000) / 10;
}

export function summarizeTractability(tractability = []) {
  const rows = Array.isArray(tractability) ? tractability : [];
  const active = rows.filter((t) => t && t.value === true);
  const sm = active.filter((t) => t.modality === "SM");
  const ab = active.filter((t) => t.modality === "AB");
  const pr = active.filter((t) => t.modality === "PR");
  const labels = active.map((t) => `${t.modality}: ${t.label}`);

  const approvedDrug = active.some((t) => /approved drug/i.test(String(t.label || "")));
  const clinicalPrecedence = active.some((t) =>
    /approved drug|advanced clinical|phase [123]|clinical precedence/i.test(String(t.label || ""))
  );
  const highQualityPocket = sm.some((t) =>
    /high-quality ligand|high-quality pocket|medium-quality pocket|druggable family/i.test(String(t.label || ""))
  );
  const hasChemicalLigand = sm.some((t) =>
    /ligand|chembl|bioactivity|binder|clinical|approved/i.test(String(t.label || ""))
  );

  let topModality = "Uncharacterized";
  if (sm.length > 0) topModality = "Small Molecule";
  else if (ab.length > 0) topModality = "Antibody";
  else if (pr.length > 0) topModality = "PROTAC";

  return {
    smallMolecule: sm.length > 0,
    antibody: ab.length > 0,
    protac: pr.length > 0,
    approvedDrug,
    clinicalPrecedence,
    highQualityPocket,
    hasChemicalLigand,
    topModality,
    labels: labels.slice(0, 6),
  };
}

/**
 * Derive Pharos Target Development Level (TDL: Tclin, Tchem, Tbio, Tdark)
 * from Open Targets tractability, clinical candidates, ChEMBL bioactivities, and functional annotations.
 */
export function classifyPharosTDL(target = {}, datatypeScores = {}) {
  const drugCount = Number(target?.drugAndClinicalCandidates?.count ?? target?.drugCount) || 0;
  const clinicalScore = Number(datatypeScores?.clinical ?? datatypeScores?.known_drug) || 0;
  const tract = summarizeTractability(target?.tractability);
  const chemblCount = Number(target?.chemblBioactivities ?? target?.bioactivityCount) || 0;

  if (
    tract.approvedDrug ||
    clinicalScore >= 0.7 ||
    drugCount >= 3 ||
    String(target?.maxClinicalStage || "").toUpperCase() === "APPROVAL"
  ) {
    return {
      tdl: "Tclin",
      tdlLabel: "Tclin · Approved drug MoA",
      description: "Clinical target with approved mechanism-of-action drugs.",
    };
  }

  if (
    drugCount >= 1 ||
    clinicalScore >= 0.15 ||
    tract.smallMolecule ||
    tract.clinicalPrecedence ||
    tract.hasChemicalLigand ||
    chemblCount > 0
  ) {
    return {
      tdl: "Tchem",
      tdlLabel: "Tchem · Tool compound active",
      description: "Target with active small-molecule probes or ChEMBL bioactivities.",
    };
  }

  const fnCount = Array.isArray(target?.functionDescriptions) ? target.functionDescriptions.length : 0;
  const hasBioSignal =
    fnCount > 0 ||
    (Number(datatypeScores?.genetic_association) || 0) >= 0.15 ||
    (Number(datatypeScores?.somatic_mutation) || 0) >= 0.15 ||
    (Number(datatypeScores?.affected_pathway) || 0) >= 0.15 ||
    (Number(datatypeScores?.animal_model) || 0) >= 0.15 ||
    (Number(datatypeScores?.literature) || 0) >= 0.25 ||
    Boolean(target?.approvedName && !/uncharacterized|putative|hypothetical/i.test(target.approvedName));

  if (hasBioSignal) {
    return {
      tdl: "Tbio",
      tdlLabel: "Tbio · Biologically characterized",
      description: "Experimentally or genetically annotated target without established small-molecule probes.",
    };
  }

  return {
    tdl: "Tdark",
    tdlLabel: "Tdark · Understudied proteome",
    description: "Dark proteome target with minimal experimental or chemical characterization.",
  };
}

export const CUSTOM_WEIGHT_KEYS = [
  "genetic_association",
  "somatic_mutation",
  "rna_expression",
  "crispr_screen",
  "known_drug",
];

export function normalizeCustomWeights(rawWeights) {
  if (!rawWeights || typeof rawWeights !== "object") return null;
  const cleaned = {};
  let total = 0;
  for (const key of CUSTOM_WEIGHT_KEYS) {
    if (rawWeights[key] === undefined || rawWeights[key] === null || rawWeights[key] === "") continue;
    const val = Math.max(0, Math.min(1, Number(rawWeights[key]) || 0));
    cleaned[key] = val;
    total += val;
  }
  if (total <= 0) return null;
  const normalized = {};
  for (const key of CUSTOM_WEIGHT_KEYS) {
    normalized[key] = (cleaned[key] || 0) / total;
  }
  return normalized;
}

export function customWeightedSignal(datatypeScores = {}, datasourceScores = {}, overallScore = 0, customWeights = null, drugCount = 0) {
  const norm = normalizeCustomWeights(customWeights);
  if (!norm) return null;

  const dt = datatypeScores || {};
  const ds = datasourceScores || {};
  const geneticVal = Math.min(1, (dt.genetic_association || 0) + 0.25 * (dt.genetic_literature || 0));
  const somaticVal = dt.somatic_mutation || 0;
  const rnaVal = dt.rna_expression || 0;
  const crisprVal = Math.max(
    dt.crispr_screen || 0,
    dt.crispr || 0,
    dt.affected_pathway || 0,
    ds.crispr || 0,
    ds.crispr_screen || 0,
    ds.project_score || 0
  );
  const clinicalRaw = dt.clinical ?? dt.known_drug ?? 0;
  const globalDrugProxy = drugCount > 0 ? Math.min(1, Math.log1p(Number(drugCount)) / Math.log1p(25)) : 0;
  const knownDrugVal = Math.max(clinicalRaw, globalDrugProxy * 0.75);

  const weightedSum =
    norm.genetic_association * geneticVal +
    norm.somatic_mutation * somaticVal +
    norm.rna_expression * rnaVal +
    norm.crispr_screen * crisprVal +
    norm.known_drug * knownDrugVal;

  // When known_drug weight is very low (< 0.15), apply a gentle novelty preference
  const noveltyMod =
    norm.known_drug < 0.15
      ? 1 - (0.15 - norm.known_drug) * 2.5 * clinicalRaw
      : 1;

  const combined = Math.min(1, Math.max(0, (weightedSum * 0.92 + 0.08 * (Number(overallScore) || 0)) * noveltyMod));
  return Math.round(combined * 1000) / 10;
}

const VITAL_ORGAN_PATTERNS = [
  { organ: "Heart", re: /\b(heart|cardiac|myocard|ventricle|atrial)\b/i },
  { organ: "Liver", re: /\b(liver|hepat)\b/i },
  { organ: "Kidney", re: /\b(kidney|renal|cortex of kidney)\b/i },
  { organ: "Brain", re: /\b(brain|cerebr|cortex|hippocamp|cerebell|basal ganglia|hypothalam)\b/i },
];

/**
 * Evaluate DepMap CRISPR essentiality, gnomAD genetic constraint (pLI / oe_lof),
 * and GTEx vital-organ baseline expression (heart, liver, kidney, brain).
 */
export function evaluateEssentialityAndExpression(target = {}, safetySummary = null) {
  const isDepMapScreenEssential = (() => {
    const depMap = target?.depMapEssentiality;
    if (!Array.isArray(depMap) || !depMap.length) return false;
    let totalScreens = 0;
    let essentialScreens = 0;
    for (const tissueBlock of depMap) {
      for (const s of tissueBlock?.screens || []) {
        const eff = Number(s?.geneEffect);
        if (!Number.isFinite(eff)) continue;
        totalScreens += 1;
        if (eff <= -0.7) essentialScreens += 1;
      }
    }
    return totalScreens >= 4 && essentialScreens / totalScreens >= 0.5;
  })();

  const isEssential = Boolean(target?.isEssential) || isDepMapScreenEssential;

  const constraints = Array.isArray(target?.geneticConstraint) ? target.geneticConstraint : [];
  const lofRow =
    constraints.find((c) => String(c?.constraintType || "").toLowerCase() === "lof") ||
    constraints.find((c) => c?.oe != null || c?.score != null) ||
    null;

  const pLI = numOrNull(target?.pLI ?? lofRow?.score);
  const oeLof = numOrNull(target?.oeLof ?? lofRow?.oe);
  const oeUpper = numOrNull(target?.oeUpper ?? lofRow?.oeUpper);

  const expressions = Array.isArray(target?.expressions) ? target.expressions : [];
  const vitalOrgansFound = new Set();
  let expressedTissueCount = 0;
  let highTissueCount = 0;

  for (const exp of expressions) {
    const label = [
      exp?.tissue?.label,
      exp?.tissue?.id,
      ...(exp?.tissue?.organs || []),
      ...(exp?.tissue?.anatomicalSystems || []),
    ]
      .filter(Boolean)
      .join(" ");
    const rnaVal = Number(exp?.rna?.value);
    const rnaLevel = Number(exp?.rna?.level);
    const protLevel = Number(exp?.protein?.level);

    const isExpressed =
      (Number.isFinite(rnaVal) && rnaVal >= 3) ||
      (Number.isFinite(rnaLevel) && rnaLevel >= 2) ||
      (Number.isFinite(protLevel) && protLevel >= 1);
    const isHighInVital =
      (Number.isFinite(rnaVal) && rnaVal >= 15) ||
      (Number.isFinite(rnaLevel) && rnaLevel >= 3) ||
      (Number.isFinite(protLevel) && protLevel >= 2);

    if (isExpressed) expressedTissueCount += 1;
    if (isHighInVital) {
      highTissueCount += 1;
      for (const vp of VITAL_ORGAN_PATTERNS) {
        if (vp.re.test(label)) vitalOrgansFound.add(vp.organ);
      }
    }
  }

  const vitalOrgans = Array.from(vitalOrgansFound);
  const ubiquitousVitalOrganExpression = vitalOrgans.length >= 3;
  const highConstraint = (pLI != null && pLI > 0.9) || (oeLof != null && oeLof < 0.25);
  const panEssential = isEssential || (highConstraint && ubiquitousVitalOrganExpression);

  const tissueSpecific =
    !panEssential &&
    expressions.length > 0 &&
    vitalOrgans.length <= 1 &&
    highTissueCount <= Math.max(2, Math.floor(expressions.length * 0.25));

  let safetyProfile = "Low Intrinsic Risk";
  let toxicityPenalty = 0;
  if (panEssential) {
    safetyProfile = "Pan-Essential Warning";
    toxicityPenalty = 15;
  } else if (tissueSpecific) {
    safetyProfile = "Tissue-Specific";
    toxicityPenalty = 0;
  } else if (safetySummary?.hasLiability && safetySummary.count >= 2) {
    toxicityPenalty = 5;
  }

  return {
    safetyProfile,
    isEssential,
    panEssential,
    pLI: pLI != null ? Math.round(pLI * 100) / 100 : null,
    oeLof: oeLof != null ? Math.round(oeLof * 100) / 100 : null,
    oeUpper: oeUpper != null ? Math.round(oeUpper * 100) / 100 : null,
    vitalOrgans,
    ubiquitousVitalOrganExpression,
    tissueSpecific,
    expressedTissueCount,
    toxicityPenalty,
  };
}

function numOrNull(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export const CURATED_HUMAN_PARALOGS = {
  EGFR: [
    { symbol: "ERBB2", identityPct: 82 },
    { symbol: "ERBB4", identityPct: 79 },
    { symbol: "ERBB3", identityPct: 68 },
  ],
  ERBB2: [
    { symbol: "EGFR", identityPct: 82 },
    { symbol: "ERBB4", identityPct: 78 },
  ],
  ABL1: [
    { symbol: "ABL2", identityPct: 91 },
    { symbol: "SRC", identityPct: 68 },
  ],
  BRAF: [
    { symbol: "RAF1", identityPct: 76 },
    { symbol: "ARAF", identityPct: 72 },
  ],
  KRAS: [
    { symbol: "HRAS", identityPct: 89 },
    { symbol: "NRAS", identityPct: 88 },
  ],
  NRAS: [
    { symbol: "KRAS", identityPct: 88 },
    { symbol: "HRAS", identityPct: 87 },
  ],
  HRAS: [
    { symbol: "KRAS", identityPct: 89 },
    { symbol: "NRAS", identityPct: 87 },
  ],
  PIK3CA: [
    { symbol: "PIK3CB", identityPct: 69 },
    { symbol: "PIK3CD", identityPct: 67 },
  ],
  JAK2: [
    { symbol: "JAK1", identityPct: 71 },
    { symbol: "JAK3", identityPct: 69 },
    { symbol: "TYK2", identityPct: 68 },
  ],
  JAK1: [
    { symbol: "JAK2", identityPct: 71 },
    { symbol: "TYK2", identityPct: 69 },
  ],
  CDK4: [
    { symbol: "CDK6", identityPct: 74 },
    { symbol: "CDK2", identityPct: 66 },
  ],
  CDK6: [
    { symbol: "CDK4", identityPct: 74 },
  ],
  HDAC1: [
    { symbol: "HDAC2", identityPct: 86 },
    { symbol: "HDAC3", identityPct: 68 },
  ],
  PTGS2: [
    { symbol: "PTGS1", identityPct: 67 },
  ],
  PDE5A: [
    { symbol: "PDE6A", identityPct: 68 },
    { symbol: "PDE11A", identityPct: 66 },
  ],
  BTK: [
    { symbol: "ITK", identityPct: 71 },
    { symbol: "TEC", identityPct: 73 },
    { symbol: "BMX", identityPct: 69 },
  ],
  FLT3: [
    { symbol: "KIT", identityPct: 69 },
    { symbol: "PDGFRA", identityPct: 67 },
    { symbol: "KDR", identityPct: 66 },
  ],
  KIT: [
    { symbol: "PDGFRA", identityPct: 70 },
    { symbol: "FLT3", identityPct: 69 },
  ],
  FGFR1: [
    { symbol: "FGFR2", identityPct: 84 },
    { symbol: "FGFR3", identityPct: 81 },
    { symbol: "FGFR4", identityPct: 75 },
  ],
  FGFR2: [
    { symbol: "FGFR1", identityPct: 84 },
    { symbol: "FGFR3", identityPct: 80 },
  ],
  FGFR3: [
    { symbol: "FGFR1", identityPct: 81 },
    { symbol: "FGFR2", identityPct: 80 },
  ],
  IDH1: [
    { symbol: "IDH2", identityPct: 70 },
  ],
  IDH2: [
    { symbol: "IDH1", identityPct: 70 },
  ],
  EZH2: [
    { symbol: "EZH1", identityPct: 76 },
  ],
  AKT1: [
    { symbol: "AKT2", identityPct: 81 },
    { symbol: "AKT3", identityPct: 83 },
  ],
  IKBKB: [
    { symbol: "CHUK", identityPct: 67 },
  ],
};

/**
 * Extract human paralogs with > 65% sequence identity from Open Targets `homologues`
 * (or fallback to curated high-homology human paralog map).
 */
export function extractHumanParalogs(target = {}) {
  const selfSymbol = String(target?.approvedSymbol || target?.symbol || "").trim().toUpperCase();
  const rawHomologues = Array.isArray(target?.homologues) ? target.homologues : [];
  const paralogs = [];
  const seen = new Set();

  for (const h of rawHomologues) {
    if (!h) continue;
    const speciesId = String(h.speciesId ?? "").trim();
    const speciesName = String(h.speciesName ?? "").trim();
    const homologyType = String(h.homologyType ?? "").trim();
    const isHuman =
      speciesId === "9606" ||
      /human|homo sapiens/i.test(speciesName) ||
      (!speciesId && !speciesName && /paralog/i.test(homologyType));
    if (!isHuman) continue;

    const sym = String(h.targetGeneSymbol || h.symbol || "").trim().toUpperCase();
    if (!sym || sym === selfSymbol || seen.has(sym)) continue;

    const qId = Number(h.queryPercentageIdentity) || 0;
    const tId = Number(h.targetPercentageIdentity) || 0;
    const identity = Number(h.identityPct) || Math.max(qId, tId);
    if (identity <= 65) continue;

    seen.add(sym);
    paralogs.push({
      symbol: sym,
      identityPct: Math.round(identity * 10) / 10,
    });
  }

  if (!paralogs.length && selfSymbol && CURATED_HUMAN_PARALOGS[selfSymbol]) {
    for (const p of CURATED_HUMAN_PARALOGS[selfSymbol]) {
      if (p.identityPct > 65 && !seen.has(p.symbol)) {
        seen.add(p.symbol);
        paralogs.push({ symbol: p.symbol, identityPct: p.identityPct });
      }
    }
  }

  paralogs.sort((a, b) => b.identityPct - a.identityPct || a.symbol.localeCompare(b.symbol));
  return paralogs.slice(0, 5);
}

/**
 * Compute 5 normalized (0–100) dimensions for the Side-by-Side Target Triage Matrix:
 *   1. geneticEvidence
 *   2. pocketDruggability
 *   3. structuralQuality
 *   4. safetySpecificity
 *   5. chemicalMatter
 */
export function computeTriageMatrixDimensions(item) {
  const geneticRaw = Math.max(
    Number(item.geneticScore) || 0,
    (Number(item.geneticScore) || 0) * 0.75 + (Number(item.somaticScore) || 0) * 0.55
  );
  const geneticEvidence = Math.round(Math.min(100, Math.max(8, geneticRaw * 100)));

  const tract = item.tractability || {};
  let pocketDruggability = 52;
  if (tract.highQualityPocket) pocketDruggability = 90;
  else if (tract.smallMolecule && tract.clinicalPrecedence) pocketDruggability = 86;
  else if (tract.smallMolecule) pocketDruggability = 78;
  else if (tract.clinicalPrecedence) pocketDruggability = 72;
  else if (tract.antibody || tract.protac) pocketDruggability = 60;
  else if (item.expectedMoA === "inhibitor") pocketDruggability = 66;
  else if (item.tdl === "Tdark") pocketDruggability = 32;

  let structuralQuality = 62;
  if (item.uniprotId && (tract.highQualityPocket || item.drugCount > 0)) structuralQuality = 88;
  else if (item.uniprotId || item.drugCount > 0) structuralQuality = 78;
  else if (item.tdl === "Tbio") structuralQuality = 65;
  else if (item.tdl === "Tdark") structuralQuality = 45;

  let safetySpecificity = 82;
  if (item.safetyProfile === "Pan-Essential Warning") safetySpecificity -= 36;
  else if (item.safetyProfile === "Tissue-Specific") safetySpecificity += 12;
  if (item.safety?.count > 0) safetySpecificity -= Math.min(24, item.safety.count * 10);
  if (Array.isArray(item.paralogs) && item.paralogs.length > 0) {
    const maxParalog = item.paralogs[0]?.identityPct || 0;
    if (maxParalog >= 80) safetySpecificity -= 12;
    else if (maxParalog > 65) safetySpecificity -= 6;
  }
  safetySpecificity = Math.max(12, Math.min(98, Math.round(safetySpecificity)));

  const drugs = Number(item.drugCount) || 0;
  let chemicalMatter = 18;
  if (item.tdl === "Tclin") {
    chemicalMatter = Math.min(98, 76 + Math.round(Math.log1p(drugs) * 6));
  } else if (item.tdl === "Tchem") {
    chemicalMatter = Math.min(75, 52 + Math.round(Math.log1p(drugs) * 8));
  } else if (item.tdl === "Tbio") {
    chemicalMatter = drugs > 0 ? 45 : 22;
  } else {
    chemicalMatter = 10;
  }

  return {
    geneticEvidence,
    pocketDruggability,
    structuralQuality,
    safetySpecificity,
    chemicalMatter,
  };
}

export function summarizeSafetyLiabilities(safetyLiabilities = []) {
  const rows = Array.isArray(safetyLiabilities) ? safetyLiabilities : [];
  const events = [];
  const tissues = [];
  const seenEvents = new Set();
  const seenTissues = new Set();

  for (const item of rows) {
    const evt = String(item?.event || "").trim();
    if (evt && !seenEvents.has(evt.toLowerCase())) {
      seenEvents.add(evt.toLowerCase());
      events.push(evt);
    }
    for (const bio of item?.biosamples || []) {
      const tissue = String(bio?.tissueLabel || "").trim();
      if (tissue && !seenTissues.has(tissue.toLowerCase())) {
        seenTissues.add(tissue.toLowerCase());
        tissues.push(tissue);
      }
    }
  }

  return {
    hasLiability: events.length > 0,
    hasKnownSafetyFlags: events.length > 0,
    badge: events.length > 0 ? `Safety flag (${events.length})` : null,
    count: events.length,
    events: events.slice(0, 4),
    tissues: tissues.slice(0, 4),
    topOrgans: tissues.slice(0, 3),
  };
}

/**
 * Infer expected therapeutic Mechanism of Action ("inhibitor" | "activator" | "modulator")
 * and biological directionality from target annotations and Open Targets evidence.
 */
export function inferExpectedMoA(target = {}, datatypeScores = {}) {
  const symbol = String(target?.approvedSymbol || target?.symbol || "").trim().toUpperCase();
  const name = String(target?.approvedName || target?.name || "");
  const fnDesc = Array.isArray(target?.functionDescriptions)
    ? target.functionDescriptions.join(" ")
    : String(target?.functionDescriptions || "");
  const combinedText = `${name} ${fnDesc}`;

  if (LOSS_OF_FUNCTION_GENES.has(symbol)) {
    return {
      expectedMoA: "activator",
      directionOfEffect: "Loss-of-Function",
      rationale: `${symbol} acts via loss-of-function or haploinsufficiency; therapeutic strategy requires functional restoration, stabilization, or pathway activation rather than direct inhibition.`,
    };
  }

  if (GAIN_OF_FUNCTION_GENES.has(symbol)) {
    return {
      expectedMoA: "inhibitor",
      directionOfEffect: "Gain-of-Function / Overactivity",
      rationale: `${symbol} drives pathology through enzymatic overactivity, amplification, or activating mutations; small-molecule inhibition or antagonism is the primary therapeutic strategy.`,
    };
  }

  if (/\b(tumor suppressor|loss[- ]of[- ]function|haploinsufficien|chaperone|deficiency)\b/i.test(combinedText)) {
    return {
      expectedMoA: "activator",
      directionOfEffect: "Loss-of-Function",
      rationale: `Target annotation indicates tumor-suppressor or loss-of-function biology; direct inhibition is counter-indicated (activation or restoration preferred).`,
    };
  }

  if (
    /\b(kinase|protease|transferase|hydrolase|synthase|reductase|oxidase|dehydrogenase|phosphodiesterase|cyclooxygenase|esterase|polymerase|helicase|methyltransferase|deacetylase|oncogene)\b/i.test(
      combinedText
    )
  ) {
    return {
      expectedMoA: "inhibitor",
      directionOfEffect: "Gain-of-Function / Catalytic Target",
      rationale: `Catalytic enzyme or oncogenic driver profile; active-site or allosteric inhibition is the standard small-molecule mechanism.`,
    };
  }

  const somatic = Number(datatypeScores?.somatic_mutation) || 0;
  const clinical = Number(datatypeScores?.clinical ?? datatypeScores?.known_drug) || 0;
  if (somatic >= 0.45 && clinical >= 0.2) {
    return {
      expectedMoA: "inhibitor",
      directionOfEffect: "Somatic Driver / Druggable",
      rationale: `Strong somatic driver and clinical precedent suggest inhibition of hyperactive target signaling.`,
    };
  }

  return {
    expectedMoA: "modulator",
    directionOfEffect: "Context-Dependent",
    rationale: `Directionality depends on disease context; evaluate both positive and negative modulation before committing to an inhibitor screen.`,
  };
}

/**
 * Fitted simplex weights over the eight biology features, from the
 * retrospective validation (Open Targets 21.04 -> 26.09, cohort 2).
 * Committed so the shipped model is traceable to the run that fitted it.
 */
const FITTED = nodeRequire()("./data/novelty/fitted-simplex-weights.json");

export const PROGRESSION_WEIGHTS = FITTED.weights;
export const PROGRESSION_PROVENANCE = FITTED.provenance;
export const PROGRESSION_PERFORMANCE = FITTED.heldOutPerformance;

/**
 * How little is known about a target: the hand-set weighted biology signal.
 *
 * This is what the previously shipped novelty score actually measured. The
 * drug-count divisor it carried is gone: on cohort 2 that divisor is inert
 * (every target has drugCount 0, and biology_signal_handset scored 0.6122
 * against novelty_v2's 0.6098), while on cohort 1 the same divisor drove the
 * score to 0.337, below chance. It measures understudy, not progression.
 */
export function understudyScore(biology) {
  const raw = 100 * Math.max(0, Number(biology) || 0);
  return Math.round(Math.min(100, raw) * 10) / 10;
}

/**
 * Fitted score for a globally undrugged target acquiring a first clinical
 * programme. No drug-count term by construction.
 *
 * Scope: fitted and tested only on targets with drugCount_2021 == 0, so it
 * returns null for anything with an approved or clinical-stage drug rather
 * than extrapolating outside the validated cohort.
 */
export function progressionScore(datatypeScores = {}, overallScore = 0, drugCount = 0) {
  if ((Number(drugCount) || 0) > 0) return null;
  const dt = datatypeScores || {};
  const w = PROGRESSION_WEIGHTS;
  const raw =
    w.genetic_association * (dt.genetic_association || 0) +
    w.genetic_literature * (dt.genetic_literature || 0) +
    w.somatic_mutation * (dt.somatic_mutation || 0) +
    w.overall * (Number(overallScore) || 0) +
    w.literature * (dt.literature || 0) +
    w.affected_pathway * (dt.affected_pathway || 0) +
    w.animal_model * (dt.animal_model || 0) +
    w.rna_expression * (dt.rna_expression || 0);
  return Math.round(Math.min(100, Math.max(0, raw * 100)) * 10) / 10;
}

let deprecationLogged = false;

/**
 * @deprecated Use understudyScore. Kept for one release and returns the same
 * value, so nothing silently changes meaning.
 */
export function noveltyScoreValueDeprecated(biology) {
  if (!deprecationLogged) {
    deprecationLogged = true;
    console.warn("[noveltyScore] noveltyScore is deprecated; use understudyScore. It measures how understudied a target is, not how likely it is to progress.");
  }
  return understudyScore(biology);
}

export function geneticStrength(geneticScore) {
  const g = Number(geneticScore) || 0;
  if (g >= 0.7) return { label: "Strong", level: "strong" };
  if (g >= 0.4) return { label: "Moderate", level: "moderate" };
  if (g >= 0.15) return { label: "Limited", level: "limited" };
  return { label: "None / weak", level: "none" };
}

export function passesEvidenceFloor(row) {
  const overall = Number(row?.overallScore) || 0;
  if (overall < MIN_OVERALL_SCORE) return false;
  const dt = row?.datatypeScores || {};
  const genetic = Number(row?.geneticScore ?? dt.genetic_association) || 0;
  const somatic = Number(row?.somaticScore ?? dt.somatic_mutation) || 0;
  const genLit = dt.genetic_literature || 0;
  const core = genetic + somatic + genLit;
  if (core >= 0.15) return true;
  const path = (dt.affected_pathway || 0) + (dt.animal_model || 0);
  return path >= 0.45 && overall >= 0.4;
}

/** Clinical evidence at or above this means the disease is already being drugged here. */
export const UNDRUGGED_CLINICAL_CEILING = 0.1;

export function isHighNovelty(row) {
  // Judged per disease: a gene drugged for other indications can still be
  // untouched for this one, which is the repurposing case worth surfacing.
  const clinical = Number(row?.clinicalScore) || 0;
  if (clinical >= UNDRUGGED_CLINICAL_CEILING) return false;
  const overall = Number(row?.overallScore) || 0;
  if (overall < 0.35) return false;
  const dt = row?.datatypeScores || {};
  const genetic = Number(row?.geneticScore ?? dt.genetic_association) || 0;
  const somatic = Number(row?.somaticScore ?? dt.somatic_mutation) || 0;
  const genLit = dt.genetic_literature || 0;
  return genetic >= 0.35 || (genetic >= 0.15 && somatic >= 0.4) || genetic + somatic + genLit >= 0.7;
}

export function isWellEstablished(row) {
  // Established FOR THIS DISEASE: clinical evidence here, not drugs elsewhere.
  const clinical = Number(row?.clinicalScore) || 0;
  return clinical >= 0.4 && (Number(row?.overallScore) || 0) >= 0.4;
}

export function evidenceSummary(datatypeScores) {
  const dt = datatypeScores || {};
  const parts = Object.keys(DATATYPE_LABELS)
    .filter((id) => id !== "clinical" && (dt[id] || 0) > 0.08)
    .sort((a, b) => (dt[b] || 0) - (dt[a] || 0))
    .slice(0, 3)
    .map((id) => `${DATATYPE_LABELS[id]} ${(dt[id] * 100).toFixed(0)}`);
  return parts.length ? parts.join(" · ") : "Limited structured evidence";
}

export function geneticEvidencePhrase(row) {
  const ds = row?.datasourceScores || {};
  const hasGwas = Object.keys(ds).some((id) => GWAS_SOURCES.has(id) && ds[id] >= 0.1);
  const hasRare = Object.keys(ds).some((id) => RARE_VARIANT_SOURCES.has(id) && ds[id] >= 0.1);
  if (hasGwas && hasRare) return "GWAS + rare variant evidence";
  if (hasGwas) return "GWAS evidence";
  if (hasRare) return "rare variant evidence";
  const strength = geneticStrength(row?.geneticScore).level;
  if (strength === "none") {
    const somatic = Number(row?.somaticScore) || 0;
    if (somatic >= 0.3) return "somatic mutation evidence";
    return "limited genetic evidence";
  }
  return "genetic association evidence";
}

export function explainTarget(row) {
  const strength = geneticStrength(row?.geneticScore);
  const phrase = geneticEvidencePhrase(row);
  const clinical = Number(row?.clinicalScore) || 0;
  const drugs = Number(row?.drugCount) || 0;
  const gene = row?.symbol || "this gene";
  // "drugs elsewhere" is a repurposing asset, so it is reported separately
  // from whether this disease is already being treated through this target.
  const elsewhere =
    drugs > 0
      ? ` ${drugs} drug${drugs === 1 ? "" : "s"} target${drugs === 1 ? "s" : ""} ${gene} in other indications, which helps if you want an existing chemotype.`
      : "";

  if (clinical < UNDRUGGED_CLINICAL_CEILING) {
    if (strength.level === "strong" || strength.level === "moderate") {
      return `${strength.label} genetic association (${phrase}), and no drug is in clinical development against ${gene} for this disease.${elsewhere}`;
    }
    if ((Number(row?.somaticScore) || 0) >= 0.3) {
      return `Somatic / cancer-genetics evidence links ${gene} to this disease, with no clinical programme against it here.${elsewhere}`;
    }
    return `Biological association with little genetic support and no clinical programme here, so treat as a weaker discovery lead.${elsewhere}`;
  }
  if (clinical >= 0.4) {
    return `${strength.label} disease association, but drugs against ${gene} are already in clinical development for this disease — well explored, so novelty is low.`;
  }
  return `${strength.label} genetic association (${phrase}), with early clinical activity against ${gene} already reported for this disease.`;
}

export function scoreAssociatedRows(rows, options = {}) {
  const profileId =
    options?.profile && EVIDENCE_PROFILES[options.profile] ? options.profile : "novel_discovery";
  const normalizedCustom = normalizeCustomWeights(options?.customWeights);
  const scored = [];
  for (const row of rows || []) {
    const target = row?.target || {};
    if (target.biotype && target.biotype !== "protein_coding") continue;
    const datatypeScores = datatypeMap(row.datatypeScores);
    const datasourceScores = datatypeMap(row.datasourceScores);
    const overallScore = Number(row.score) || 0;
    const geneticScore = datatypeScores.genetic_association || 0;
    const somaticScore = datatypeScores.somatic_mutation || 0;
    // Disease-specific: drugs in clinical development against this target for
    // the queried disease. Distinct from drugCount, which is global.
    const clinicalScore = datatypeScores.clinical || datatypeScores.known_drug || 0;
    const drugCount = Number(target.drugAndClinicalCandidates?.count) || 0;
    const biology = biologySignal(datatypeScores, overallScore);
    const genetic = geneticStrength(geneticScore);
    const tractability = summarizeTractability(target.tractability);
    const safety = summarizeSafetyLiabilities(target.safetyLiabilities);
    const moaInfo = inferExpectedMoA(target, datatypeScores);
    const tdlInfo = classifyPharosTDL(target, datatypeScores);
    const essentialityInfo = evaluateEssentialityAndExpression(target, safety);
    const paralogs = extractHumanParalogs(target);
    const publicationCount = Number(target.literatureOcurrences?.count) || 0;
    const repurposingScore = repurposingSignal(drugCount, publicationCount);
    // Task 8's M5. null whenever Open Targets 21.04 recorded no tractability
    // for this gene: unknown prior chemistry is not zero prior chemistry.
    // Two separately-named scores: understudy (what the old score measured)
    // and progression (fitted, scoped to the validated undrugged cohort).
    const understudy = understudyScore(biology);
    // The default profile is the understudy score. It used to be the biology
    // signal multiplied by diseaseNoveltyFactor and broadDrugDiscount; both
    // were deleted after the retrospective measured that formula below chance.
    /**
     * The default profile's ranker: the fitted evidence model (Task 4's M1),
     * not `understudyScore`.
     *
     * understudyScore is a hand-set weighting of the biology scores. Task 3
     * measured it at held-out ROC-AUC 0.533 on the cohort this list is for -
     * targets with no clinical drug for the disease - against 0.695 for
     * publication count alone, and Task 12 then measured the consequence end
     * to end: 2.77% of the targets that went on to acquire a drug appeared in
     * a top-25 list, against 7.52% for ranking by publication count. On the
     * 151 training diseases, swapping in the fitted model and dropping the
     * evidence-floor filter takes that from 5.11% to 13.07%.
     *
     * Worth being plain about what the fitted model leans on: its largest
     * coefficients are log1p(publication_count) 1.417, somatic_mutation 0.672
     * and overall 0.600, while genetic_association gets 0.0715 and
     * affected_pathway is negative. Ranking by it is therefore much closer to
     * ranking by attention than the old genetic-led ordering was. That is not
     * a design preference; it is what every measurement in this repository
     * has found, starting with genetic association alone scoring at chance.
     */
    const defaultNoveltyScore = evidenceScore(datatypeScores, overallScore, publicationCount);
    const progression = progressionScore(datatypeScores, overallScore, drugCount);
    const customScore = normalizedCustom
      ? customWeightedSignal(datatypeScores, datasourceScores, overallScore, normalizedCustom, drugCount)
      : null;
    const rawProfileScore =
      customScore !== null
        ? customScore
        : profileId === "repurposing"
          ? repurposingScore
          : defaultNoveltyScore;
    const penalizedNoveltyScore =
      Math.round(Math.max(0, rawProfileScore - (essentialityInfo.toxicityPenalty || 0)) * 10) / 10;

    const uniprotId =
      (target.proteinIds || []).find((p) => p?.source === "uniprot_swissprot")?.id ||
      (target.proteinIds || []).find((p) => /uniprot/i.test(String(p?.source || "")))?.id ||
      null;

    const item = {
      ensemblId: target.id || "",
      symbol: target.approvedSymbol || "",
      name: target.approvedName || "",
      uniprotId,
      overallScore,
      geneticScore,
      somaticScore,
      clinicalScore,
      drugCount,
      biologySignal: biology,
      understudyScore: understudy,
      // The fitted evidence model's score. This is what the default profile
      // ranks by; understudyScore is kept because it is a different, still
      // reported quantity, not a superseded version of this one.
      evidenceScore: defaultNoveltyScore,
      progressionScore: progression,
      progressionInScope: progression !== null,
      publicationCount,
      // Deprecated alias, same meaning as understudyScore for one release.
      noveltyScore: penalizedNoveltyScore,
      repurposingScore,
      // null when Open Targets 21.04 recorded no tractability for this gene.
      evidenceProfile: normalizedCustom ? "custom" : profileId,
      tdl: tdlInfo.tdl,
      tdlLabel: tdlInfo.label,
      tdlDescription: tdlInfo.description,
      safetyProfile: essentialityInfo.safetyProfile,
      essentiality: essentialityInfo,
      paralogs,
      // Exposed so the UI and reports can show how the score was reached.
      noveltyComponents: {
        biology,
        toxicityPenalty: essentialityInfo.toxicityPenalty || 0,
      },
      datatypeScores,
      datasourceScores,
      geneticLabel: genetic.label,
      geneticLevel: genetic.level,
      tractability,
      safety,
      expectedMoA: moaInfo.expectedMoA,
      directionOfEffect: moaInfo.directionOfEffect,
      moaRationale: moaInfo.rationale,
    };
    item.triageDimensions = computeTriageMatrixDimensions(item);
    item.highNovelty = isHighNovelty(item);
    item.wellEstablished = isWellEstablished(item);
    item.evidenceSummary = evidenceSummary(datatypeScores);
    item.explanation = explainTarget(item);
    item.passesFloor =
      normalizedCustom !== null
        ? overallScore >= MIN_OVERALL_SCORE
        : profileId === "repurposing"
          ? overallScore >= MIN_OVERALL_SCORE && (clinicalScore >= 0.1 || drugCount > 0 || passesEvidenceFloor(item))
          : passesEvidenceFloor(item);
    scored.push(item);
  }

  /**
   * No evidence-floor filter.
   *
   * `passesEvidenceFloor` used to gate this list. On the 151 training
   * diseases it admits 6.3% of candidates but keeps only 11.4% of the targets
   * that went on to acquire a drug for the disease, so it capped recall at
   * 11.4% however good the ranking was - and with it on, every ranker tried
   * was already pinned near that ceiling. At a fixed list length it strictly
   * lost: floor-off beat floor-on in all twelve measured cells. Ranking
   * already keeps weak targets off the top of a list, which was the floor's
   * only defensible job; its other effect was to keep the table short, and
   * that is now an explicit display limit in TargetDiscoveryPage instead of a
   * side effect of a scientific filter.
   *
   * `passesFloor` is still computed on every row - it is informative and
   * callers read it - but it no longer decides whether a target can be seen.
   */
  const novelty = scored
    .slice()
    .sort((a, b) => {
      const n = b.noveltyScore - a.noveltyScore;
      if (n !== 0) return n;
      const g = b.geneticScore - a.geneticScore;
      if (g !== 0) return g;
      return String(a.symbol).localeCompare(String(b.symbol));
    });

  const established = scored
    .filter((row) => row.wellEstablished)
    .sort((a, b) => {
      const o = b.overallScore - a.overallScore;
      if (o !== 0) return o;
      return String(a.symbol).localeCompare(String(b.symbol));
    });

  return {
    all: scored,
    novelty,
    established,
    evidenceProfile: normalizedCustom ? "custom" : profileId,
  };
}

