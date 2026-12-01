/**
 * How the retrospective validation panel is chosen.
 *
 * This is the rule, with no file or network access, so a test can run it and
 * compare the result against the committed artifact. `scripts/select-disease-panel.mjs`
 * is the thin command-line wrapper that reads the index and writes the panel.
 *
 * The panel it replaces was 22 diseases typed into
 * `benchmark/docking/scripts/validate_novelty_retrospective.mjs`, nine of them
 * cancers. That panel was the binding constraint on every model figure here:
 * rows cluster into diseases, so the effective sample for generalisation was
 * the number of held-out disease clusters, which is why the disease-level
 * intervals came out near +/-0.03 and why no improvement smaller than that
 * could be detected at all.
 *
 * How the diseases are chosen matters more than how many there are, because a
 * hand-picked list has no answer to "why these". The rule is:
 *
 *   0. Measurement traits are excluded. The association table carries terms
 *      like "basophil count", "age at menarche" and "fat body mass" with
 *      thousands of genetic associations each, so a draw by association count
 *      picks them up readily - but the label is "did a target acquire a
 *      clinical-stage drug for this by 2026", and nothing is ever indicated
 *      for a person's age at menarche. Each of those terms returned zero
 *      acquisitions by construction rather than by measurement, and they
 *      entered training as all-negative clusters that shift the class balance
 *      the models are fitted against. Open Targets already draws the line, so
 *      the exclusion reads its therapeutic areas rather than guessing from
 *      names.
 *   1. The frame is every remaining disease in the committed index with at
 *      least MIN_TARGETS associations in Open Targets 21.04.
 *   2. The 22 published diseases are pinned, with the train/test split they
 *      were published under, so previously reported figures stay reproducible
 *      and nothing that was held out becomes trainable.
 *   3. The rest are drawn stratified by association count, and *at random
 *      within each stratum* — by a hash of the disease id under a fixed seed,
 *      so the draw is reproducible but owes nothing to what the diseases are.
 *      This is what a hand-picked panel cannot offer: the selection cannot
 *      have been steered, knowingly or not, toward diseases where a score
 *      looks good.
 *   4. Splits for the new diseases alternate along that same hash order within
 *      each stratum, which lands near 50/50 without choosing which side any
 *      particular disease falls on.
 *
 * Stratifying by size rather than sampling flat is deliberate: an unstratified
 * draw from this frame would be mostly small diseases, and taking the largest
 * instead would be a panel of umbrella terms like "neoplasm". Neither is
 * representative of what the app is used for.
 *
 * What this rule does NOT fix, and must be read alongside any result:
 *
 *   - The index covers 80 of 200 partitions, and the partitions are ordered by
 *     disease id, so the frame is the low-numbered EFO terms. Those skew toward
 *     long-established, well-studied disease concepts. A panel drawn from it is
 *     far more diverse than nine cancers out of 22, but it is not a sample of
 *     all Open Targets diseases, and it under-represents the neglected end.
 *   - Parent and child disease terms share nearly all their targets, so two
 *     such diseases are not two independent clusters. This file cannot see
 *     ontology ancestry; the grouping is computed in the snapshot build, where
 *     the 26.09 ancestors are fetched anyway.
 */
import crypto from "crypto";

/** Must match `scripts/fetch-panel-rows.mjs`, which caches the rows. */
export const MIN_TARGETS = 300;
/** Number of size strata the draw is balanced across. */
export const N_STRATA = 4;
/**
 * Fixed, and written into the artifact, so that re-running reproduces the same
 * panel and so that anyone can see the draw was not re-seeded until it gave a
 * flattering answer.
 */
export const SEED = "targetforge-panel-v2";

export const PANEL_ID = "ot_21_04_panel_v3_diseases_only";

/**
 * Open Targets therapeutic areas that are not diseases. A trait carries one of
 * these and nothing else; a disease carries at least one disease area, such as
 * `OTAR_0000006` (haematologic disease) or `MONDO_0045024` (cell
 * proliferation disorder).
 */
export const NON_DISEASE_THERAPEUTIC_AREAS = new Set([
  "EFO_0001444", // measurement
  "EFO_0000651", // phenotype
  "GO_0008150", // biological process
]);

/**
 * True when a term is a measurement trait rather than a disease.
 *
 * The test is that *every* therapeutic area is a non-disease one. Excluding on
 * "any" would drop real diseases that happen to also sit under a phenotype
 * area, which is the more damaging mistake: a trait left in adds an
 * all-negative cluster, while a disease wrongly dropped removes a real one and
 * nothing records that it is gone.
 *
 * A term with no therapeutic area at all is also excluded. Those are orphaned
 * or obsolete entries, and the panel has no way to say what a drug "for" one
 * would mean.
 */
export function isMeasurementTrait(meta) {
  const areas = meta?.therapeuticAreas || [];
  if (areas.length === 0) return true;
  return areas.every((a) => NON_DISEASE_THERAPEUTIC_AREAS.has(a));
}

/**
 * The published 22, with the split each was published under. Pinned so that no
 * disease that was held out can become a training disease: figures have
 * already been reported on these test diseases, and moving one across would
 * make every past comparison invalid without saying so.
 */
export const PUBLISHED_PANEL = [
  { id: "EFO_0000199", label: "oral squamous cell carcinoma", split: "train" },
  { id: "EFO_0000222", label: "acute myeloid leukemia", split: "test" },
  { id: "EFO_0000231", label: "adenoid cystic carcinoma", split: "train" },
  { id: "EFO_0000253", label: "amyotrophic lateral sclerosis", split: "test" },
  { id: "EFO_0000272", label: "astrocytoma", split: "train" },
  { id: "EFO_0000294", label: "bladder tumor", split: "test" },
  { id: "EFO_0000304", label: "breast adenocarcinoma", split: "train" },
  { id: "EFO_0000308", label: "bronchoalveolar adenocarcinoma", split: "test" },
  { id: "EFO_0000309", label: "Burkitts lymphoma", split: "train" },
  { id: "EFO_0000313", label: "carcinoma", split: "test" },
  { id: "EFO_0000318", label: "cardiomyopathy", split: "train" },
  { id: "EFO_0000341", label: "chronic obstructive pulmonary disease", split: "test" },
  { id: "EFO_0000373", label: "congestive heart failure", split: "train" },
  { id: "EFO_0000389", label: "cutaneous melanoma", split: "test" },
  { id: "EFO_0000401", label: "diabetic nephropathy", split: "train" },
  { id: "EFO_0000519", label: "glioblastoma multiforme", split: "test" },
  { id: "EFO_0000545", label: "infertility", split: "train" },
  { id: "EFO_0000588", label: "mesothelioma", split: "test" },
  { id: "EFO_0000640", label: "papillary renal cell carcinoma", split: "train" },
  { id: "EFO_0000702", label: "small cell lung carcinoma", split: "test" },
  { id: "EFO_0000764", label: "HIV infection", split: "train" },
  { id: "EFO_0001378", label: "multiple myeloma", split: "test" },
];

/** Deterministic [0,1) draw for a disease id under the fixed seed. */
export function hashUnit(id, seed = SEED) {
  const h = crypto.createHash("sha256").update(`${seed}:${id}`).digest();
  // Top 52 bits, so the value is exactly representable as a double.
  return Number(h.readBigUInt64BE(0) >> 12n) / 2 ** 52;
}

export function selectPanel(index, targetSize, diseaseMeta) {
  if (!diseaseMeta || !diseaseMeta.terms) {
    throw new Error(
      "selectPanel needs the 21.04 disease metadata to tell diseases from " +
        "measurement traits. Run: node scripts/build-disease-meta.mjs"
    );
  }
  const metaById = new Map(diseaseMeta.terms.map((t) => [t.id, t]));
  const pinnedIds = new Set(PUBLISHED_PANEL.map((d) => d.id));
  const byId = new Map(index.diseases.map((d) => [d.diseaseId, d]));

  // A pinned disease that turned out to be a trait would be a contradiction
  // worth stopping for, not something to resolve silently in either direction.
  const pinnedTraits = PUBLISHED_PANEL.filter((d) =>
    isMeasurementTrait(metaById.get(d.id))
  ).map((d) => d.id);
  if (pinnedTraits.length) {
    throw new Error(
      `published panel diseases classified as measurement traits: ${pinnedTraits.join(", ")}`
    );
  }

  const traitsInFrame = index.diseases.filter(
    (d) =>
      d.n_targets >= MIN_TARGETS &&
      !pinnedIds.has(d.diseaseId) &&
      isMeasurementTrait(metaById.get(d.diseaseId))
  );

  const candidates = index.diseases
    .filter(
      (d) =>
        d.n_targets >= MIN_TARGETS &&
        !pinnedIds.has(d.diseaseId) &&
        !isMeasurementTrait(metaById.get(d.diseaseId))
    )
    .sort((a, b) =>
      a.n_targets === b.n_targets
        ? a.diseaseId.localeCompare(b.diseaseId)
        : a.n_targets - b.n_targets
    );

  // Equal-count strata over the candidate pool's own size distribution.
  const strata = Array.from({ length: N_STRATA }, () => []);
  candidates.forEach((d, i) => {
    const s = Math.min(
      N_STRATA - 1,
      Math.floor((i * N_STRATA) / candidates.length)
    );
    strata[s].push(d);
  });

  // Within each stratum, order by the fixed hash: this is the random draw.
  for (const s of strata) {
    s.sort((a, b) => hashUnit(a.diseaseId) - hashUnit(b.diseaseId));
  }

  const nNew = Math.max(0, targetSize - PUBLISHED_PANEL.length);
  const perStratum = Math.floor(nNew / N_STRATA);
  const drawn = [];
  strata.forEach((s, si) => {
    // Any remainder goes to the lowest strata first, which are the most
    // numerous, rather than to whichever stratum happens to be last.
    const take = perStratum + (si < nNew % N_STRATA ? 1 : 0);
    s.slice(0, take).forEach((d, i) => {
      drawn.push({
        id: d.diseaseId,
        label: metaById.get(d.diseaseId)?.name || null,
        therapeutic_areas_2021: metaById.get(d.diseaseId)?.therapeuticAreas || [],
        n_targets_2021: d.n_targets,
        part: d.parts[0],
        stratum: si,
        // Alternating along the hash order: a near-even split that still does
        // not choose which side any particular disease lands on.
        split: i % 2 === 0 ? "train" : "test",
        source: "stratified_hash_draw",
      });
    });
  });

  const pinned = PUBLISHED_PANEL.map((d) => {
    const idx = byId.get(d.id);
    return {
      id: d.id,
      label: d.label,
      n_targets_2021: idx ? idx.n_targets : null,
      part: idx ? idx.parts[0] : null,
      stratum: null,
      split: d.split,
      source: "published_panel_pinned",
      in_index: Boolean(idx),
    };
  });

  const diseases = [...pinned, ...drawn];
  return {
    panel_id: PANEL_ID,
    index_generated_at: index.generated_at,
    index_partitions_indexed: index.n_partitions_indexed,
    index_partitions_total: index.n_partitions_total,
    selection: {
      seed: SEED,
      min_targets_2021: MIN_TARGETS,
      n_strata: N_STRATA,
      target_size: targetSize,
      rule:
        "The 22 published diseases are pinned with their published splits. " +
        "The remainder are drawn at random within association-count strata, " +
        "by sha256 hash of the disease id under the quoted seed, and split " +
        "by alternating along that hash order.",
      frame_limit:
        "The index covers 80 partitions of 200, ordered by disease id, so " +
        "the frame is the low-numbered EFO terms and skews toward " +
        "long-established disease concepts. This panel is not a sample of " +
        "all Open Targets diseases, and it under-represents the neglected end.",
      overlap_limit:
        "Parent and child disease terms share nearly all their targets and " +
        "so are not independent clusters. The grouping is computed in the " +
        "snapshot build, from 21.04 ontology ancestry.",
      trait_exclusion:
        "Measurement traits are excluded: a term whose only therapeutic " +
        "areas are measurement, phenotype or biological process, or which " +
        "has none. The retrospective label is whether a target acquired a " +
        "clinical-stage drug for the term by 2026, which is not a question " +
        "that can be asked of a term like age at menarche, and such terms " +
        "returned zero acquisitions by construction.",
      non_disease_therapeutic_areas: [...NON_DISEASE_THERAPEUTIC_AREAS],
    },
    n_traits_excluded_from_frame: traitsInFrame.length,
    traits_excluded_from_frame: traitsInFrame.map((d) => ({
      id: d.diseaseId,
      name: metaById.get(d.diseaseId)?.name || null,
      n_targets_2021: d.n_targets,
      therapeutic_areas_2021: metaById.get(d.diseaseId)?.therapeuticAreas || [],
    })),
    n_candidates_in_frame: candidates.length + PUBLISHED_PANEL.length,
    n_diseases: diseases.length,
    n_train: diseases.filter((d) => d.split === "train").length,
    n_test: diseases.filter((d) => d.split === "test").length,
    diseases,
  };
}
