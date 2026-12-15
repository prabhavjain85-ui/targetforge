/**
 * Single source for every user-visible validation string.
 *
 * Each figure here traces to a committed file under benchmark/. Nothing is
 * computed, re-rounded or inferred at render time; src/methodologyProvenance
 * .test.js reads the artifacts back and fails if any of these strings carries
 * a number the benchmarks do not contain.
 *
 * Do not add adjectives. Where a component failed validation it is reported
 * as having failed, not softened. Where a result is negative it is stated as
 * the finding, not framed as a partial success.
 */

export {
  VALIDATION_GENERATOR,
  VALIDATION_GENERATED_AT,
  VALIDATION_PRODUCED_BY_COMMIT,
  VALIDATION_COMMIT_SHORT,
  VALIDATION_RUN_LINE,
  VALIDATION_SOURCE_FILES,
  // Explicit .js extension: seoConfig.js imports this module, and seoConfig is
  // loaded as plain Node ESM by scripts/inject-seo-html.mjs during the build,
  // where extensionless specifiers do not resolve. A deploy already failed on
  // exactly this; src/nodeEsmBuildChain.test.js now guards the whole chain.
} from "./validationProvenance.js";

export const VALIDATION_SOURCES = {
  task3Json: "benchmark/docking/results/task3_novelty_validation.json",
  task3Md: "benchmark/docking/TASK3_NOVELTY_VALIDATION.md",
  task1Md: "benchmark/docking/TASK1_BASELINES.md",
  task2Md: "benchmark/docking/TASK2_DECOY_BENCHMARK.md",
  task4Json: "benchmark/docking/results/task4_attention_control.json",
  task4Md: "benchmark/docking/TASK4_ATTENTION_CONTROL.md",
  task8Json: "benchmark/docking/results/task8_tractability.json",
  task7Json: "benchmark/docking/results/task7_cancer_stratification.json",
  task10Json: "benchmark/docking/results/task10_repurposing_validation.json",
  cancerLabels: "benchmark/docking/data/disease_cancer_labels.json",
  redock: "benchmark/docking/results/redock_multiseed.json",
  pairs: "benchmark/docking/results/pair_sanity_checks.json",
  enrichment: "benchmark/docking/results/enrichment.json",
  approved25: "benchmark/docking/results/approved_25.json",
};

/* ------------------------------------------------------------------------- *
 * MEASURED: every numeric performance figure any page may show.
 *
 * The pages used to carry their own numbers in JSX text, which is how
 * /methodology came to quote the superseded Task 1 figures while /validation
 * quoted Task 2's. A figure now exists once, here, and every surface
 * interpolates it. src/methodologyProvenance.test.js reads the committed
 * artifacts back, checks each value below against them, and fails if a
 * three-decimal figure appears as literal text in a page file.
 *
 * Values are strings, not numbers: the rendered form is part of the fact.
 * Re-rounding 0.0175 to 0.018 on one page and not another is exactly the
 * drift this object exists to stop. Minus signs are U+2212, as in the copy.
 *
 * Docking figures are deliberately absent. They live in VINA_MEASURED in
 * src/shared/dockingStatus.js, which is their one source of truth.
 * ------------------------------------------------------------------------- */
export const MEASURED = {
  /** Task 3, cohort 2: targets with no approved or clinical drug in 2021. */
  understudy: {
    rocUndrugged: "0.610",
    rocAllTargets: "0.533",
    prUndrugged: "0.033",
    prAllTargets: "0.024",
  },
  progression: { roc: "0.675", pr: "0.051", precisionAt25: "0.36" },
  publications: { roc: "0.666", pr: "0.053" },

  /**
   * Genetic association on its own: chance in both cohorts. This is why no
   * page may call a target "genetically validated". Open Targets records the
   * evidence; in this benchmark the evidence did not predict progression.
   */
  geneticAlone: {
    rocCohort1: "0.499",
    rocCohort2: "0.485",
    /** Share of the fitted cohort-2 simplex. Literature takes 0.7243. */
    simplexWeight: "0.0121",
  },
  literatureSimplexWeight: "0.7243",

  /** The formula that shipped until the retrospective measured it. */
  removedNoveltyFormula: { roc: "0.337", inverseDrugCountAlone: "0.106" },

  /** Task 4: does Open Targets biology beat counting papers? */
  attention: {
    publicationsOnly: "0.666",
    publicationsPlusBiology: "0.682",
    biologyOnly: "0.621",
    deltaRoc: "+0.016",
    deltaRocCiPairs: "+0.010 to +0.022",
    deltaRocCiDiseases: "+0.005 to +0.027",
    deltaPr: "+0.005",
    deltaPrCiPairs: "+0.002 to +0.008",
    deltaPrCiDiseases: "+0.001 to +0.009",
    /**
     * Biology alone against publication count alone, which on the 22-disease
     * panel came out positive and here does not: the eight biology features on
     * their own rank WORSE than counting papers, with an interval well clear
     * of zero. Stated because the earlier panel's ordering was quoted as
     * evidence that the biology carried signal of its own. That panel's own
     * figures are not repeated here - they no longer trace to any committed
     * file, because the artifacts holding them were overwritten by this run.
     */
    biologyOnlyDelta: "−0.045",
    biologyOnlyCiDiseases: "−0.066 to −0.025",
  },

  /** Task 7: is that an oncology result? */
  cancerStratification: {
    heldOutCancers: "59",
    cancerPairs: "111,248",
    cancerPositives: "2,258",
    cancerDelta: "+0.044",
    cancerCiPairs: "+0.032 to +0.058",
    cancerCiDiseases: "+0.024 to +0.068",
    cancerPublicationsOnly: "0.663",
    cancerPublicationsPlusBiology: "0.709",
    nonCancerDiseases: "89",
    nonCancerPairs: "110,943",
    nonCancerPositives: "2,895",
    nonCancerDelta: "+0.003",
    nonCancerCi: "−0.005 to +0.010",
    nonCancerPublicationsOnly: "0.666",
    nonCancerPublicationsPlusBiology: "0.669",
    /** India's recorded burden, for the scope tension on the neglect screen. */
    indiaCancerShareOfDalys: "6.0%",
  },

  /**
   * Task 8: does anything else beat counting papers?
   *
   * No sub-block for a shipped model here, and that is the finding rather than
   * an omission. Task 8's M5 — the prior-chemistry score — shipped on the
   * 22-disease panel at held-out ROC-AUC 0.7894 against 0.7225 for the
   * evidence model refitted on the same rows. On this panel the five effort
   * features join 69.0% of the cohort, below the 70% join gate Task 8 applies
   * before a feature may enter a fitted model, so they are excluded; M5 then
   * contains exactly M1's features and the measured gain is 0.0000. The score,
   * its column and its copy were withdrawn. See the docblock in
   * server/noveltyScore.js, which is where the withdrawal is recorded.
   *
   * `everything` and `genePropertiesOnly` are the same number for the same
   * reason: with the effort features gone, M3 and M4 are the same model.
   */
  tractability: {
    everything: "0.666",
    everythingPr: "0.060",
    everythingPrecisionAt25: "0.360",
    gainOverPublications: "+0.000",
    gainOverPublicationsCi: "−0.008 to +0.009",
    genePropertiesOnly: "0.666",
    genePropertyDelta: "−0.016",
    genePropertyCi: "−0.022 to −0.008",
    genePropertyCiDiseases: "−0.029 to −0.004",
    compoundCount: "0.765",
    bestGeneProperty: "0.601",
    tractabilityJoinRate: "69.0%",
    joinRateGate: "70%",
  },

  /** Task 10: the fitted model that replaced the hand-weighted formula. */
  repurposing: {
    shipped: "0.923",
    shippedPr: "0.208",
    shippedPrecisionAt25: "0.600",
    drugCountAlone: "0.894",
    drugCountAlonePr: "0.188",
    publicationsAlone: "0.695",
    publicationsAlonePr: "0.059",
    handWeighted: "0.867",
    handWeightedPr: "0.116",
    handWeightedPrecisionAt25: "0.400",
    gain: "+0.056",
    gainCiPairs: "+0.053 to +0.059",
    gainCiDiseases: "+0.041 to +0.072",
    drugBeatsPublications: "+0.199",
    drugBeatsPublicationsCi: "+0.190 to +0.208",
    precisionAt25Delta: "+0.200",
    precisionAt25DeltaCi: "−0.080 to +0.560",
    heldOutPairs: "260,446",
    heldOutPositives: "5,363",
  },

  /** Task 2: the compound triage benchmark. */
  compoundTriage: {
    tanimoto: "0.662",
    tanimotoBedroc20: "0.617",
    heuristicV2: "0.523",
    ruleTableOnly: "0.482",
    random: "0.520",
    targetsPassingDecoyChecks: "14/15",
    meanAveBias: "0.099",
  },

  /**
   * Cohort shape, quoted wherever a figure is attributed.
   *
   * The panel was 11 training and 11 held-out diseases until the retrospective
   * was rebuilt on 300. `independenceGroups` is the resampling unit the
   * disease-clustered intervals actually use: held-out diseases whose
   * candidate rows overlap are pooled, so 148 diseases resample as 147 groups.
   */
  cohort: {
    trainingDiseases: "151",
    heldOutDiseases: "148",
    independenceGroups: "147",
    heldOutPairs: "222,191",
    heldOutPositives: "5,153",
    baseRate: "2.3%",
    window: "Open Targets 21.04 → 26.09",
  },
};
export const SCORE_CHIPS = {
  // Scoped to both cohorts: the column renders for every target, but the
  // undrugged figure was measured only on targets with no approved or clinical
  // drug in 2021. On the cohort that includes drugged targets the same signal
  // scores lower, and both are stated.
  //
  // The closing clause departs from the brief, which asked for "Ranks how
  // little is known about a target". It is the one wording changed, because
  // measurement shows that sentence inverted: the score is 100 x the biology
  // signal, which RISES with evidence, so a well-studied target scores 72.8
  // against 3.7 for a barely-studied one. The drug-count and clinical-score
  // terms that made the old score point the other way were deleted after the
  // retrospective measured them below chance, and nothing replaced them.
  //
  // Interpolated from MEASURED rather than written out, so the chip cannot
  // drift from the figure the same file states two hundred lines above. These
  // were literals until the panel grew from 22 diseases to 300 and every one
  // of them had to be found and changed by hand.
  understudy:
    `Evidence strength score — held-out ROC-AUC ${MEASURED.understudy.rocUndrugged} on targets with no ` +
    `existing drug, ${MEASURED.understudy.rocAllTargets} across all targets (PR-AUC ` +
    `${MEASURED.understudy.prUndrugged} / ${MEASURED.understudy.prAllTargets}), ` +
    `${MEASURED.cohort.window}, ${MEASURED.cohort.heldOutDiseases} held-out diseases. Ranks how much ` +
    "evidence already supports a target, so well-studied targets score highest. It is " +
    "not a novelty score and not a prediction that a target will yield a drug.",
  progression:
    `Progression score — held-out ROC-AUC ${MEASURED.progression.roc} (PR-AUC ` +
    `${MEASURED.progression.pr}), precision@25 ${MEASURED.progression.precisionAt25}, ` +
    `${MEASURED.cohort.window}, ${MEASURED.cohort.heldOutDiseases} held-out diseases. Fitted on ` +
    `${MEASURED.cohort.trainingDiseases} training diseases. Modest: about 9 true positives in a ` +
    "top-25 list.",
  /**
   * There is no prior-chemistry chip.
   *
   * Task 8's M5 shipped one, worded so a reader learned first what the score
   * recorded rather than how well it performed. On the 300-disease panel the
   * effort features fall below Task 8's join gate, M5 degenerates to M1, and
   * the score was withdrawn along with its column. The absence is deliberate:
   * see the docblock on MEASURED.tractability above.
   */
  /**
   * The column that says what the list is actually sorted by.
   *
   * Added because the table was confusing in a way worth fixing: every score
   * column was something to look at, and none of them was the ordering. The
   * rows are ranked by this model, which uses publication count and the eight
   * Open Targets biology scores - two of which have columns here, four of
   * which have none, including somatic mutation, its second-largest term.
   *
   * The figure is the one Task 4 measured, on the globally-undrugged cohort.
   * The list this column sits in is the disease-undrugged cohort, which is a
   * different and larger set, and no fitted figure for this model exists on
   * it; the chip says which cohort it comes from rather than implying the
   * number was measured on the rows being shown.
   */
  evidence:
    `Evidence score — the fitted model this list is sorted by: publication count plus ` +
    `the eight Open Targets biology scores. Held-out ROC-AUC ${MEASURED.attention.publicationsPlusBiology} ` +
    `(PR-AUC 0.058), precision@25 0.44, measured on targets with no approved or clinical ` +
    `drug anywhere in 2021, ${MEASURED.cohort.window}, ${MEASURED.cohort.heldOutDiseases} held-out ` +
    `diseases. Its largest terms are publication count and somatic mutation; genetic ` +
    `association carries almost none of it. Like the evidence strength score it rises with ` +
    "evidence, so it is not a measure of novelty and not a prediction that a target will " +
    "yield a drug.",
  publications:
    `Publication count — held-out ROC-AUC ${MEASURED.publications.roc} (PR-AUC ` +
    `${MEASURED.publications.pr}) on the same benchmark, higher than the hand-weighted ` +
    "evidence score. Shown so you can see when a target is novel only in the sense of " +
    "being unstudied. Close to the progression score, which is mostly the same signal.",
};
/**
 * Copy for the /neglect-screen page.
 *
 * The screen inverts the Task 8 finding: prior medicinal-chemistry effort
 * predicts clinical progression better than anything else measured, so the
 * zero-effort tail is what the field has passed over. Most of it is passed over
 * for good reasons, so every string here is written to surface the tail with
 * its caveats rather than to present it as a list of opportunities.
 */
export const NEGLECT_SCREEN_COPY = {
  title: "Strong evidence, no chemistry",
  intro:
    "Targets with substantial biological evidence for a disease and no recorded " +
    "medicinal-chemistry effort, shown against India's disease burden. This is the " +
    "inverse of what predicts success: Task 8 measured existing compound count as " +
    "the strongest single predictor of a target entering the clinic (held-out " +
    `ROC-AUC ${MEASURED.tractability.compoundCount}), so this list is deliberately ` +
    "made of targets that signal predicts against.",
  /**
   * The one paragraph that stays inline above the input. Normal prose, one
   * bolded phrase, no stacking: the detail it used to carry (the evidence
   * axis and its oncology scope, effort as a filter, unknown effort not being
   * zero) now lives once each in the limitations panel, so nothing is said
   * twice and nothing competes for emphasis.
   */
  lead:
    "This screen lists targets with substantial biological evidence for a disease " +
    "and little or no recorded medicinal chemistry, ranked by evidence and weighted " +
    "by India's disease burden. They are not opportunities: a target with good " +
    "biology and no compounds is usually one the field has already looked at and " +
    "left, and the reasons are rarely published. What the ranking can and cannot " +
    "support is set out below the results.",
  emptyState:
    "Pick one or more diseases above. Each selection shows its India DALY burden and " +
    "whether it falls inside the range the evidence ranking was validated on.",
  notOpportunities:
    "These are not opportunities. A target with strong evidence and no compounds is " +
    "usually one the field has looked at and left, and the reasons — no tractable " +
    "pocket, no assay, no tool compound, an unpublished failure — are not in any " +
    "public dataset. The screen surfaces the tail; judging it is your job.",
  /**
   * "Untested outside cancer" was true on the 22-disease panel, which had one
   * non-cancer held-out disease. It is not true now: there are 89 of them,
   * with 2,895 positives, which is enough to have detected the cancer
   * stratum's +0.044 had it been there. The sentence therefore reports a
   * negative result rather than an absence of evidence - a weaker claim for
   * the screen to rest on, and the accurate one.
   */
  evidenceAxis:
    `The evidence axis is the fitted M1 model: log1p publication count plus the ` +
    `eight Open Targets biology scores, held-out ROC-AUC ${MEASURED.attention.publicationsPlusBiology} ` +
    `against ${MEASURED.attention.publicationsOnly} for publication count alone. Task 7 ` +
    `measured that advantage as a cancer effect: on the ${MEASURED.cancerStratification.heldOutCancers} ` +
    `held-out cancers biology adds ${MEASURED.cancerStratification.cancerDelta} ` +
    `(95% CI ${MEASURED.cancerStratification.cancerCiDiseases}), while on the ` +
    `${MEASURED.cancerStratification.nonCancerDiseases} held-out non-cancers it adds ` +
    `${MEASURED.cancerStratification.nonCancerDelta} (95% CI ${MEASURED.cancerStratification.nonCancerCi}), ` +
    "which includes zero. Outside cancer the eight biology features do not rank " +
    "better than counting papers.",
  effortIsAFilter:
    "Effort is a filter, never a positive term. Task 8 declined to ship a score " +
    "using compound count because such a score ranks highest the targets a user " +
    "could have found without it. Nothing about prior effort can raise a target's " +
    "position here; it only decides whether the row appears at all.",
  unknownIsNotZero:
    "Missing effort data is not zero effort. Open Targets 21.04 tractability joined " +
    `only ${MEASURED.tractability.tractabilityJoinRate} of targets in the benchmark, so ` +
    "a target with no record has unknown " +
    "prior chemistry and is excluded from these results rather than shown as neglected.",
  contextOnly:
    "pLI, LOEUF, DepMap and GTEx are shown as context only. On the 300-disease panel " +
    "Task 8 measured them as making the ranking worse, not merely as adding nothing: " +
    `keeping only those gene properties gave ROC-AUC ${MEASURED.tractability.genePropertiesOnly} ` +
    `against ${MEASURED.attention.publicationsPlusBiology} without them, a paired ` +
    `difference of ${MEASURED.tractability.genePropertyDelta} (95% CI ` +
    `${MEASURED.tractability.genePropertyCi}), an interval that excludes zero. ` +
    "They do not enter the ranking.",
  /**
   * Verbatim, above the per-target checklist. It is the single most important
   * sentence on the page: the screen's output looks like a list of unpursued
   * targets and is not one.
   */
  cannotEstablishUnpursued:
    "This screen cannot establish that a target is unpursued. Open Targets records " +
    "approved and clinical-stage drugs, not failed, abandoned or unpublished " +
    "programmes. The checks below are what decide it, and they are yours to make.",
  checklistNote:
    "Outbound links only — nothing here queries a patent office or a trial registry. " +
    "Ticks are remembered in your browser alone: they are never sent anywhere and are " +
    "not treated as a finding. CTRI does not support linking a query, so its row opens " +
    "the search page and shows the term to paste.",
  /**
   * Part 4, prior-art disclosure. TDL names were checked against the IDG/Pharos
   * literature before shipping: Tclin, Tchem, Tbio and Tdark are current, and
   * Tbio — well-characterised biology without a potent small molecule — is the
   * class this screen selects for.
   */
  priorArtTitle: "This idea is not original to TargetForge",
  priorArt:
    "Looking for targets with good biology and no chemistry is an established " +
    "programme, not a new one. The NIH Common Fund's Illuminating the Druggable " +
    "Genome initiative and its Pharos portal already classify every human protein by " +
    "target development level: Tclin (an approved drug acts through a known " +
    "mechanism), Tchem (binds a small molecule potently, without an approved drug), " +
    "Tbio (biology is well characterised but no potent small molecule is known) and " +
    "Tdark (little is known at all). \"Strong evidence, no chemistry\" is approximately " +
    "Tbio, and this repository reimplements that classification itself — see the TDL " +
    "column and filter on the target discovery page.\n" +
    "What is added here is narrower than the idea: weighting by India's recorded " +
    "disease burden, and an evidence model whose held-out performance has been " +
    "measured rather than asserted. The classification is theirs.",
  priorArtLinkLabel: "Pharos (NIH IDG)",
  priorArtHref: "https://pharos.nih.gov/",
  burdenSourceCaveat:
    "Burden is WHO Global Health Estimates national DALYs for India, not the ICMR / " +
    "PHFI / IHME India State-Level Disease Burden Initiative series: that output is " +
    "published as a PDF of typeset tables and the IHME results tool has no open bulk " +
    "endpoint, so these figures will not match published GBD India numbers and carry " +
    "no state-level detail. No market size, per-capita income or other commercial " +
    "proxy enters the ranking.",
};

export const VALIDATION_INTRO =
  "Every score in TargetForge with its measured performance on held-out data. " +
  "Scores that perform at chance are listed as such. Where a component failed " +
  "validation it is disabled rather than shipped with a caveat.";

export const VALIDATION_SECTIONS = [
  {
    id: "target-scores",
    title: "Target scores",
    source: VALIDATION_SOURCES.task3Json,
    body:
      "Retrospective validation, Open Targets 21.04 (May 2021) → 26.09 (September " +
      `2026). 300 diseases split by disease into ${MEASURED.cohort.trainingDiseases} training and ` +
      `${MEASURED.cohort.heldOutDiseases} held out. Cohort: targets with no approved or ` +
      `clinical drug in 2021 (n=${MEASURED.cohort.heldOutPairs} held-out pairs, ` +
      `${MEASURED.cohort.heldOutPositives} positives, base rate ${MEASURED.cohort.baseRate}).\n` +
      `Understudy score: ROC-AUC ${MEASURED.understudy.rocUndrugged} (PR-AUC ${MEASURED.understudy.prUndrugged}).\n` +
      `Progression score (fitted): ROC-AUC ${MEASURED.progression.roc} (PR-AUC ${MEASURED.progression.pr}).\n` +
      `Publication count baseline: ROC-AUC ${MEASURED.publications.roc} (PR-AUC ${MEASURED.publications.pr}).\n` +
      `Genetic association alone: ROC-AUC ${MEASURED.geneticAlone.rocCohort2}.\n` +
      // Interpolated, and no longer re-rounded here. This sentence read
      // "0.814 ... and 0.018" while the artifact and /methodology said 0.8135
      // and 0.0175 — two pages stating the same quantity differently, which
      // is the drift MEASURED exists to prevent.
      `The fitted progression weights place ${MEASURED.literatureSimplexWeight} of the simplex ` +
      `on the literature feature and ${MEASURED.geneticAlone.simplexWeight} on genetic ` +
      "association, so this score behaves largely as a publication-count proxy. Publication " +
      `count alone scores ${MEASURED.publications.roc} against the fitted model's ` +
      `${MEASURED.progression.roc}; treat the two columns as near-duplicate signals rather ` +
      "than independent evidence.\n" +
      "The previously shipped novelty formula, biology ÷ (1 + drug count), scored " +
      `ROC-AUC ${MEASURED.removedNoveltyFormula.roc} on disease-specific clinical acquisition ` +
      `— below chance. The inverse drug-count term alone scored ` +
      `${MEASURED.removedNoveltyFormula.inverseDrugCountAlone}. It has been removed.\n` +
      "Direction, stated plainly because it is easy to misread: the evidence " +
      "strength score rises with evidence, so the best-studied targets score " +
      "highest. Removing the drug-count and clinical-score terms was what the " +
      "measurement required, but those terms were also the only part of the old " +
      "score that pointed towards unexplored targets. No score here ranks targets " +
      "by novelty. Drug count is shown as its own column so you can filter on it " +
      "yourself rather than have it folded into a single number.",
  },
  {
    id: "repurposing",
    title: "Repurposing score",
    source: VALIDATION_SOURCES.task10Json,
    body:
      "Measured on the cohort that actually asks the repurposing question: targets " +
      "associated with a disease in 2021 that had no clinical drug for that disease, " +
      `scored on whether they acquired one by 2026. ${MEASURED.cohort.trainingDiseases} training ` +
      `and ${MEASURED.cohort.heldOutDiseases} held-out diseases; ${MEASURED.repurposing.heldOutPairs} ` +
      `held-out pairs, ${MEASURED.repurposing.heldOutPositives} positives, base rate 2.1%.\n` +
      `Drug count + publication count (shipped): ROC-AUC ${MEASURED.repurposing.shipped} ` +
      `(PR-AUC ${MEASURED.repurposing.shippedPr}, precision@25 ${MEASURED.repurposing.shippedPrecisionAt25}).\n` +
      `Drug count alone: ROC-AUC ${MEASURED.repurposing.drugCountAlone} (PR-AUC ${MEASURED.repurposing.drugCountAlonePr}).\n` +
      `Publication count alone: ROC-AUC ${MEASURED.repurposing.publicationsAlone} (PR-AUC ${MEASURED.repurposing.publicationsAlonePr}).\n` +
      `The previous hand-weighted formula: ROC-AUC ${MEASURED.repurposing.handWeighted} (PR-AUC ${MEASURED.repurposing.handWeightedPr}).\n` +
      "This is the strongest result on this page, and it replaced a score that put " +
      "0.35 of its weight on disease-specific clinical evidence and capped drug count " +
      "at a 0.15 bonus — nearly ignoring the one feature that works. The replacement " +
      `is worth ${MEASURED.repurposing.gain} held-out ROC-AUC (95% CI ` +
      `${MEASURED.repurposing.gainCiPairs} resampling pairs, ${MEASURED.repurposing.gainCiDiseases} ` +
      "resampling diseases).\n" +
      "Drug count is not just a popularity measure, which was the check that " +
      `mattered: it beats publication count by ${MEASURED.repurposing.drugBeatsPublications} ` +
      `(95% CI ${MEASURED.repurposing.drugBeatsPublicationsCi} resampling pairs).\n` +
      // On the 22-disease panel the eight biology features added nothing here.
      // On 300 they add +0.029 over drug count with a disease-clustered
      // interval clear of zero, so that null is withdrawn rather than
      // restated. The recommended model is still the two-count one: biology
      // buys nothing further once publication count is already in.
      "Adding the eight Open Targets biology features on top of drug count is worth " +
      "+0.029 (95% CI +0.024 to +0.034 resampling diseases), but nothing further on " +
      "top of drug count plus publication count, which is why the shipped model is " +
      "the two-count one.\n" +
      `The old formula showed a LOWER precision@25 (${MEASURED.repurposing.handWeightedPrecisionAt25} ` +
      `against ${MEASURED.repurposing.shippedPrecisionAt25}). A paired bootstrap puts that ` +
      `difference at ${MEASURED.repurposing.precisionAt25Delta} with a 95% CI of ` +
      `${MEASURED.repurposing.precisionAt25DeltaCi}, which includes zero, so the top of the ` +
      "list is not where the evidence for the replacement lies; the whole-list ROC-AUC " +
      "difference is.\n" +
      "What this does not support: the score ranks by how often the field has already " +
      "drugged a target elsewhere. That is a statement about where effort has gone, " +
      `not about biology, and it cannot tell you a repurposing hypothesis is correct. ` +
      `${MEASURED.cancerStratification.heldOutCancers} of the ${MEASURED.cohort.heldOutDiseases} ` +
      "held-out diseases are cancers, and Task 7 measures the evidence advantage as " +
      "specific to them.",
  },
  {
    id: "attention-control",
    title: "Do the biology scores beat counting papers?",
    source: VALIDATION_SOURCES.task4Json,
    body:
      "Because the fitted model is mostly a publication-count proxy, the question " +
      "worth testing is whether Open Targets evidence adds anything once attention " +
      `is controlled for. Three nested models on the same cohort, fitted on the ` +
      `${MEASURED.cohort.trainingDiseases} training diseases and evaluated on the ` +
      `${MEASURED.cohort.heldOutDiseases} held out.\n` +
      `Publication count alone: ROC-AUC ${MEASURED.attention.publicationsOnly} (PR-AUC ${MEASURED.publications.pr}).\n` +
      `Publication count + the 8 biology features: ROC-AUC ${MEASURED.attention.publicationsPlusBiology} (PR-AUC 0.058).\n` +
      `The 8 biology features alone: ROC-AUC ${MEASURED.attention.biologyOnly} (PR-AUC 0.037).\n` +
      `Paired difference, biology added to publication count: ROC-AUC ${MEASURED.attention.deltaRoc} ` +
      `(95% CI ${MEASURED.attention.deltaRocCiPairs}), PR-AUC ${MEASURED.attention.deltaPr} ` +
      `(95% CI ${MEASURED.attention.deltaPrCiPairs}). Both intervals exclude zero, so the ` +
      "evidence scores do add ranking signal beyond attention.\n" +
      // The 22-disease panel gave +0.054 here and a disease-clustered interval
      // that only just cleared zero. On 300 diseases the gain is a third of
      // that and the clustered interval is tighter: the effect was overstated
      // by the small panel, and the two figures are now reported as the same
      // quantity measured two ways rather than a headline and a caveat.
      `The gain is smaller than the 22-disease panel reported, and it survives ` +
      `clustering. The held-out rows are not independent: they pool into ` +
      `${MEASURED.cohort.independenceGroups} independence groups by measured row overlap, ` +
      `and resampling those groups gives ROC-AUC ${MEASURED.attention.deltaRocCiDiseases} and ` +
      `PR-AUC ${MEASURED.attention.deltaPrCiDiseases}. Both still exclude zero, which the ` +
      "earlier panel's PR-AUC interval did not.\n" +
      `The biology features alone are WORSE than counting papers, not better: ` +
      `${MEASURED.attention.biologyOnlyDelta} (95% CI ${MEASURED.attention.biologyOnlyCiDiseases} ` +
      "resampling independence groups), an interval clear of zero. On the 22-disease " +
      "panel they ranked above publication count, and that ordering was quoted as " +
      "evidence the biology carried signal of its own. It does not: it is an addition " +
      "to attention and nothing else.\n" +
      "Only the literature feature is substantially explained by publication count " +
      "(R² 0.407). The next largest is RNA expression at 0.044 and the rest are " +
      "lower, so residualising each feature against attention changes little: " +
      "somatic mutation in fact ranks better residualised (0.683) than raw (0.529).\n" +
      `Scope limit, measured rather than assumed: the panel is 111 cancers and 189 ` +
      `non-cancers, and ${MEASURED.cancerStratification.heldOutCancers} of the ` +
      `${MEASURED.cohort.heldOutDiseases} held-out diseases are cancers. Read every figure ` +
      "in this section as an oncology result — the next section measures why.",
  },
  {
    id: "cancer-stratification",
    title: "Is that an oncology result?",
    source: VALIDATION_SOURCES.task7Json,
    body:
      "The signal above is carried by somatic mutation evidence, which in Open " +
      "Targets comes largely from cancer genomics. So the same comparison was run " +
      "separately on the cancer and non-cancer held-out diseases, with the " +
      "cancer/non-cancer labelling committed as its own file so it can be disputed.\n" +
      `On the ${MEASURED.cancerStratification.heldOutCancers} held-out cancers ` +
      `(${MEASURED.cancerStratification.cancerPairs} pairs, ${MEASURED.cancerStratification.cancerPositives} ` +
      `positives) the biology features add ${MEASURED.cancerStratification.cancerDelta} over ` +
      `publication count (95% CI ${MEASURED.cancerStratification.cancerCiPairs} resampling pairs, ` +
      `${MEASURED.cancerStratification.cancerCiDiseases} resampling diseases) — nearly three ` +
      `times the ${MEASURED.attention.deltaRoc} measured across everything.\n` +
      // This paragraph said the non-cancer question was underpowered, which was
      // true of one disease and 22 positives. It is not true of 89 diseases and
      // 2,895 positives, which would have found the cancer stratum's effect
      // several times over. The finding is now a measured negative, and is
      // reported as the finding rather than as a limitation of the panel.
      `Outside cancer it does not hold, and that is now measured rather than ` +
      `underpowered. On the ${MEASURED.cancerStratification.nonCancerDiseases} held-out ` +
      `non-cancers (${MEASURED.cancerStratification.nonCancerPairs} pairs, ` +
      `${MEASURED.cancerStratification.nonCancerPositives} positives) the same comparison gives ` +
      `${MEASURED.cancerStratification.nonCancerDelta} (95% CI ${MEASURED.cancerStratification.nonCancerCi}), ` +
      `which includes zero: publication count alone scores ` +
      `${MEASURED.cancerStratification.nonCancerPublicationsOnly} and adding the eight biology ` +
      `features gives ${MEASURED.cancerStratification.nonCancerPublicationsPlusBiology}. That is ` +
      `enough data to have found the cancer stratum's ${MEASURED.cancerStratification.cancerDelta} ` +
      "had it been there.\n" +
      "Residualised somatic mutation reads 0.715 on the cancers and 0.666 on the " +
      "non-cancers. That the residual still ranks outside cancer is not evidence that " +
      "the biology features add anything there; the comparison that answers that " +
      "question is the one above, and it includes zero.\n" +
      "So the earlier \"untested outside oncology\" is withdrawn. It is tested, and " +
      "negative. Every ROC-AUC figure in the previous section should be read as driven " +
      "by its cancer stratum.",
  },
  {
    id: "tractability-features",
    title: "Does anything else beat counting papers?",
    source: VALIDATION_SOURCES.task8Json,
    body:
      "The same cohort and split, with five more pre-2021 feature groups added: " +
      "Open Targets 21.04 tractability, ChEMBL protein class, gnomAD v2.1.1 pLI " +
      "and LOEUF, DepMap 21Q2 CRISPR essentiality, and GTEx v8 expression " +
      "selectivity. Every source is dated before May 2021.\n" +
      // The join gate is the whole story of this section on the 300-disease
      // panel, so it is stated before any model figure rather than as a
      // footnote: on 22 diseases tractability cleared the gate and the effort
      // features entered the model; on 300 it does not and they do not.
      `Three feature groups were dropped for joining under ${MEASURED.tractability.joinRateGate} ` +
      `of targets, and Open Targets tractability is one of them: it joins ` +
      `${MEASURED.tractability.tractabilityJoinRate} on this panel, where on the 22-disease ` +
      "panel it cleared the gate. Everything below is therefore gene properties " +
      "only — pLI, LOEUF, three DepMap measures, two GTEx measures — and the two " +
      "models that used to differ by the effort features are now the same model.\n" +
      `Publication count alone: ROC-AUC ${MEASURED.attention.publicationsOnly}. Plus the 8 ` +
      `biology features: ${MEASURED.attention.publicationsPlusBiology}. Plus everything that ` +
      `joined: ${MEASURED.tractability.everything} (PR-AUC ${MEASURED.tractability.everythingPr}, ` +
      `precision@25 ${MEASURED.tractability.everythingPrecisionAt25}), a paired difference of ` +
      `${MEASURED.tractability.gainOverPublications} against publication count (95% CI ` +
      `${MEASURED.tractability.gainOverPublicationsCi}), which includes zero.\n` +
      `Against the evidence model the gene properties make the ranking worse: ` +
      `${MEASURED.tractability.genePropertiesOnly} against ${MEASURED.attention.publicationsPlusBiology}, ` +
      `a paired difference of ${MEASURED.tractability.genePropertyDelta} (95% CI ` +
      `${MEASURED.tractability.genePropertyCi}; ${MEASURED.tractability.genePropertyCiDiseases} ` +
      "resampling diseases), an interval that excludes zero. On the 22-disease panel " +
      "this difference spanned zero and the conclusion was that the gene properties add " +
      "nothing. On 300 diseases the conclusion is stronger against them.\n" +
      `The best gene property is pLI at ${MEASURED.tractability.bestGeneProperty}; DepMap ` +
      "essentiality and GTEx selectivity sit at chance.\n" +
      `The compound-count signal is still there — the number of high-quality compounds ` +
      `that already existed for a target in 2021 scores ${MEASURED.tractability.compoundCount} ` +
      "on its own, close to what the 22-disease panel measured — but it is measured on " +
      `the ${MEASURED.tractability.tractabilityJoinRate} of targets that have a record, and a ` +
      "score built from it cannot be fitted under the coverage rule this benchmark " +
      "applies to every feature. A prior-chemistry score shipped on the 22-disease " +
      "panel, where the effort features cleared the gate and beat the evidence model " +
      "refitted on the same rows with an interval excluding zero. It no longer does: " +
      "here the effort features are excluded at the gate, the runtime model contains " +
      "exactly the evidence model's features, and the measured gain is zero to four " +
      "decimal places. The score, its column and its copy were withdrawn rather than " +
      "reshipped on a lowered gate.\n" +
      "The original objection also still stands on its own terms, and is the reason " +
      "the gate was not lowered: a score led by existing compound count ranks highest " +
      "the targets you could have found without it, and ranks an under-studied target " +
      "last by construction.\n" +
      `By stratum, the gene properties behave as Task 7 would predict: on the ` +
      `${MEASURED.cancerStratification.heldOutCancers} held-out cancers they add +0.012 over ` +
      `the evidence model (95% CI +0.001 to +0.023), and on the ` +
      `${MEASURED.cancerStratification.nonCancerDiseases} held-out non-cancers they subtract ` +
      "−0.041 (95% CI −0.052 to −0.031).",
  },
  {
    id: "neglect-screen",
    title: "The neglect screen, and what it is not",
    source: VALIDATION_SOURCES.task7Json,
    body:
      "The /neglect-screen page ranks targets by the evidence model above and filters " +
      "them by how much medicinal chemistry already exists. Three things about it " +
      "belong here rather than only on that page.\n" +
      "It cannot establish that a target is unpursued. Open Targets records approved " +
      "and clinical-stage drugs, not failed, abandoned or unpublished programmes, so a " +
      "target with no recorded chemistry may be one that was tried quietly and dropped. " +
      "The page carries a per-target checklist of patent, trial-registry and literature " +
      "searches, because those are the checks that decide it and they are manual.\n" +
      "The idea is not original to TargetForge. The NIH Common Fund's Illuminating the " +
      "Druggable Genome programme and its Pharos portal already classify every human " +
      "protein by target development level — Tclin, Tchem, Tbio, Tdark — and this " +
      "repository reimplements that classification, with a TDL column and filter on the " +
      "target discovery page. \"Strong evidence, no chemistry\" is approximately Tbio. " +
      "What is added here is India disease-burden weighting and an evidence model with " +
      "measured held-out performance.\n" +
      "Its two axes disagree about scope, and the 300-disease panel sharpened the " +
      `disagreement rather than resolving it: the evidence advantage is ${MEASURED.cancerStratification.cancerDelta} ` +
      `on the ${MEASURED.cancerStratification.heldOutCancers} held-out cancers and ` +
      `${MEASURED.cancerStratification.nonCancerDelta} (95% CI ${MEASURED.cancerStratification.nonCancerCi}) ` +
      `on the ${MEASURED.cancerStratification.nonCancerDiseases} held-out non-cancers, while India's ` +
      "recorded burden is mostly not cancer: malignant neoplasms are " +
      `${MEASURED.cancerStratification.indiaCancerShareOfDalys} of total DALYs. So the screen's ` +
      "intended use — a high-burden Indian disease — falls where the ranking's advantage " +
      "over counting papers was measured and not found. The page says so inline whenever " +
      "the disease is one the committed labelling marks non-cancer.",
  },
  {
    id: "compound-triage",
    title: "Compound triage",
    source: VALIDATION_SOURCES.task2Md,
    body:
      "Property-matched decoy benchmark with Bemis–Murcko scaffold splitting, " +
      "14/15 targets passing decoy sanity checks, mean AVE bias 0.099, zero " +
      "leaked scaffolds.\n" +
      "Tanimoto to staged co-crystal ligand: ROC-AUC 0.662 (BEDROC20 0.617).\n" +
      "heuristic-v2: ROC-AUC 0.523. Rule table alone: 0.482. Random: 0.520.\n" +
      "heuristic-v2 is a drug-likeness and liability filter. It does not predict " +
      "binding or activity, and on held-out chemistry its target rules do not fire.",
  },
  {
    id: "docking",
    title: "Docking",
    source: VALIDATION_SOURCES.redock,
    body:
      "AutoDock Vina 1.2.5, receptor protonation at pH 7.4, symmetry-corrected " +
      "RMSD. Redocking: 10/11 targets under 2 Å. Drug–structure pair reliability: " +
      "15/25. Enrichment on 3 targets: ROC-AUC 0.636, 0.744, 0.800. Correlation " +
      "with measured potency: Spearman −0.291 (95% CI −0.681 to 0.478), i.e. none. " +
      "Poses are shown only for pairs that pass sanity checks. The in-browser " +
      "docking engine failed redocking on all targets tested and remains disabled.\n" +
      "Whether docking ranks compounds better than a fingerprint comparison has not " +
      "been measured. The three enrichment targets above re-fetch their own compounds " +
      "rather than using the scaffold-split benchmark, so they are not comparable with " +
      "the compound triage figures and include nothing to compare against. Until that " +
      "run exists, compounds are ranked by Tanimoto to the co-crystallised ligand, " +
      "which is the best ranker actually measured on that benchmark.",
  },
];

/* ------------------------------------------------------------------------- *
 * SITE_COPY: what this application is, in the words every surface uses.
 *
 * The title and H1 claimed "AI-Powered". Nothing in this repository is AI:
 * compound ranking is Tanimoto similarity to the co-crystallised ligand,
 * target ranking is a logistic model fitted over public evidence counts, and
 * compound triage is a hand-written rule table. The methodology page already
 * said "Neither is AI" while the title said the opposite.
 * ------------------------------------------------------------------------- */
export const SITE_COPY = {
  title: "TargetForge — Computational Drug Discovery & Target Identification",
  h1: "Computational Drug Discovery & Target Identification",
  /** One clause naming what the thing is. Used in metadata and intros. */
  descriptor: "a computational drug-discovery workbench with published validation",
  notAi:
    "Nothing here is AI. Compound ranking is Tanimoto similarity to the staged " +
    "co-crystallised ligand; target ranking is a logistic model fitted on public " +
    "evidence counts; compound triage is a hand-written rule table. Every one of " +
    "them has its held-out performance published, including where it failed.",
};

/* ------------------------------------------------------------------------- *
 * TARGET_DISCOVERY_COPY: replaces "genetically validated but underexplored
 * protein targets ... opportunities".
 *
 * Both halves of that sentence were refuted. Genetic association alone scored
 * at chance in both cohorts (MEASURED.geneticAlone), so the site must not
 * imply the evidence validated anything; and Task 8 measured zero prior
 * medicinal-chemistry effort as predicting AGAINST clinical progression, so
 * the absence of drugs is not an opportunity. The neglect screen's register
 * ("They are not opportunities") is the correct one and is reused.
 * ------------------------------------------------------------------------- */
export const TARGET_DISCOVERY_COPY = {
  lead:
    "Rank the evidence Open Targets records for a disease, and see separately how " +
    "much medicinal chemistry already exists for each target. Targets with " +
    "evidence and no drugs are not opportunities: in this benchmark that " +
    "combination predicted against a target reaching the clinic, not for it. " +
    "Nothing here establishes that a target is novel, unpursued or druggable, and " +
    "none of it replaces experimental target validation.",
  seo:
    "Rank the evidence Open Targets records for a disease and see how much " +
    "medicinal chemistry already exists for each target. Held-out performance for " +
    "every score is published, including the scores that failed.",
  /** Replaces the "Novelty score" tooltip, which described the removed formula. */
  evidenceTipTitle: "Evidence strength score",
  evidenceTipLead:
    "The hand-set weighting of the eight Open Targets biology scores. It rises " +
    "with evidence, so the best-studied targets score highest. The drug-count " +
    "penalty this score used to carry has been removed: dividing by drug count " +
    "took the whole formula below chance.",
  evidenceTipNotNovelty:
    "It is not a novelty score and not a prediction that a target will yield a " +
    "drug. Drug count is shown as its own column so you can filter on it yourself.",
  undruggedBadge: "No drug for this disease",
  undruggedPanelEyebrow: "Ranked by recorded evidence",
  undruggedGroupLabel: "Evidence recorded, no drug for this disease",
};
