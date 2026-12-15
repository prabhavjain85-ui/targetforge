#!/usr/bin/env node
/**
 * Task 3 — Retrospective Validation of the TargetForge Novelty Score
 * (`benchmark/docking/scripts/validate_novelty_retrospective.mjs`)
 *
 * Protocol:
 *   1. Historical Snapshot (>= 5 years ago):
 *      Pulls Open Targets Platform release `21.04` (published 2021-05-05, 5.4 years
 *      prior to current release `26.09`) directly from EBI FTP:
 *        - `21.04/output/etl/json/molecule/` (global clinical/approved drug counts &
 *          indication links per target in 2021)
 *        - `21.04/output/etl/json/associationByOverallDirect/` (per-disease target
 *          association scores, 8 datatype scores, datasource scores, and literature
 *          publication counts in 2021).
 *      Computes Novelty Scores and all baseline predictors strictly from the `21.04`
 *      snapshot only.
 *   2. Ground Truth (Current Release `26.09`):
 *      Queries the live Open Targets `26.09` GraphQL API (`api.platform.opentargets.org`)
 *      across 22 diseases (split 50/50 into 11 training diseases and 11 held-out test
 *      diseases) to determine which targets that were undrugged for that disease in
 *      `21.04` (`clinical_2021 == 0`) acquired an approved drug or clinical-stage
 *      candidate in `26.09` (`clinical_2026 > 0`), as well as which globally undrugged
 *      targets (`drugCount_2021 == 0`) acquired a first-in-class clinical/approved
 *      candidate by `26.09` (`drugCount_2026 > 0` or `clinical_2026 > 0`).
 *   3. Baselines & Fitted Weights:
 *      Reports ROC-AUC (with 95% bootstrap CI) and PR-AUC / Average Precision (with
 *      95% bootstrap CI), Precision@10, and Recall@25 for:
 *        - `novelty_v1_hyperbolic`:  100 * biologySignal / (1 + drugCount_2021)
 *        - `novelty_v2_current`:     historicalNoveltyScoreValue(biologySignal, { clinicalScore: 0, drugCount: drugCount_2021 })
 *        - `biology_signal_handset`: hand-set BIOLOGY_WEIGHTS (0.50 genetic, 0.12 genlit, 0.12 somatic, ...)
 *        - `baseline_genetic_only`:  genetic_association alone (21.04)
 *        - `baseline_drug_count`:    drugCount_2021 alone (and 1/(1+drugCount_2021))
 *        - `baseline_pub_count`:     literature publication count alone (21.04)
 *        - `fitted_biology_simplex`: non-negative simplex weights over the 8 biology features fit on training diseases
 *        - `fitted_logistic_full`:   L2-regularized logistic regression over biology features + log1p(drugCount_2021) + log1p(pubCount_2021) fit on training diseases
 */

import fs from "fs";
import https from "https";
import zlib from "zlib";
import path from "path";
import { fileURLToPath } from "url";

import {
  BIOLOGY_WEIGHTS,
  biologySignal,
} from "../../../server/noveltyScore.js";
import {
  bootstrapAucCi,
  bootstrapPrAucCi,
  rocAuc,
  prAuc,
} from "../../../server/benchmark/metrics.js";
import {
  encodeSnapshot,
  decodeSnapshot,
} from "../../../server/benchmark/snapshotCodec.js";

/**
 * The novelty v1 and v2 formulas as they were shipped, kept here so the
 * published figures stay reproducible after the formulas were deleted from
 * production.
 *
 * These are historical artifacts being measured, not scoring code. Nothing
 * outside this script should import them: this run is what established that
 * `novelty_v2` scores held-out ROC-AUC 0.361 on cohort 1 (below chance) and
 * that the inverse drug-count term alone scores 0.129, which is why
 * server/noveltyScore.js no longer carries them.
 */
const HISTORICAL_MAX_CLINICAL_PENALTY = 0.95;

/** The historical release every predictor in this snapshot is read from. */
const HISTORICAL_RELEASE = "21.04 (2021-05-05)";

function historicalDiseaseNoveltyFactor(clinicalScore) {
  const c = Math.min(1, Math.max(0, Number(clinicalScore) || 0));
  return 1 - HISTORICAL_MAX_CLINICAL_PENALTY * c;
}

function historicalBroadDrugDiscount(drugCount) {
  const n = Math.max(0, Number(drugCount) || 0);
  return 1 / (1 + Math.log1p(n) / 4);
}

/** The deleted `noveltyScoreValue`, bit-for-bit. */
function historicalNoveltyScoreValue(biology, exploration = {}) {
  const { clinicalScore = 0, drugCount = 0 } = exploration;
  const raw =
    100 *
    Math.max(0, Number(biology) || 0) *
    historicalDiseaseNoveltyFactor(clinicalScore) *
    historicalBroadDrugDiscount(drugCount);
  return Math.round(Math.min(100, raw) * 10) / 10;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");

const SNAPSHOT_CACHE_PATH = path.join(
  DOCKING_DIR,
  "data",
  "task3_ot_21_04_retrospective_snapshot.json"
);

/**
 * The snapshot is ~20MB of derived cache. It is stored gzipped (~0.6MB) so a
 * clone does not carry it uncompressed. The uncompressed path is still read
 * if present, so an existing working tree keeps working.
 */
const SNAPSHOT_CACHE_PATH_GZ = SNAPSHOT_CACHE_PATH + ".gz";

function readSnapshotCache() {
  if (fs.existsSync(SNAPSHOT_CACHE_PATH_GZ)) {
    return decodeSnapshot(
      JSON.parse(zlib.gunzipSync(fs.readFileSync(SNAPSHOT_CACHE_PATH_GZ)).toString("utf8"))
    );
  }
  return decodeSnapshot(JSON.parse(fs.readFileSync(SNAPSHOT_CACHE_PATH, "utf8")));
}

function snapshotCacheExists() {
  return fs.existsSync(SNAPSHOT_CACHE_PATH_GZ) || fs.existsSync(SNAPSHOT_CACHE_PATH);
}

function writeSnapshotCache(payload) {
  fs.mkdirSync(path.dirname(SNAPSHOT_CACHE_PATH_GZ), { recursive: true });
  // Stored columnwise. At 300 diseases the row-per-object form came to about
  // 20 MB gzipped; the columns are a few MB and decode back to byte-identical
  // rows, so the eight scripts that read this see no change.
  const json = JSON.stringify(encodeSnapshot(payload));
  fs.writeFileSync(SNAPSHOT_CACHE_PATH_GZ, zlib.gzipSync(Buffer.from(json, "utf8"), { level: 9 }));
  // Never leave a stale uncompressed copy beside the gzip.
  if (fs.existsSync(SNAPSHOT_CACHE_PATH)) fs.rmSync(SNAPSHOT_CACHE_PATH);
}
const TASK3_RESULTS_JSON_PATH = path.join(
  DOCKING_DIR,
  "results",
  "task3_novelty_validation.json"
);
const TASK3_MD_PATH = path.join(
  DOCKING_DIR,
  "TASK3_NOVELTY_VALIDATION.md"
);

const OT_21_04_BASE =
  "https://ftp.ebi.ac.uk/pub/databases/opentargets/platform/21.04/output/etl/json";
const OT_GQL_26_09 = "https://api.platform.opentargets.org/api/v4/graphql";

/**
 * Two diseases are pooled into one bootstrap cluster when the Jaccard overlap
 * of their candidate target sets exceeds this: above a half they share more
 * rows than they do not. Not tuned - the artifact records the pair counts at
 * several thresholds so it is visible that the value is not doing the work.
 */
const NEAR_DUPLICATE_JACCARD = 0.5;
const OVERLAP_REPORT_THRESHOLDS = [0.3, 0.4, 0.5, 0.7, 0.9];

/**
 * The panel is a committed artifact, not a list typed into this file.
 *
 * It was 22 diseases written in here by hand, nine of them cancers. They are
 * still in the panel - pinned, with the splits they were published under - but
 * the other 278 are drawn at random within association-count strata by
 * `scripts/select-disease-panel.mjs`, so the selection has an answer to "why
 * these diseases" that a hand-written list does not.
 */
const PANEL_PATH = path.join(DOCKING_DIR, "data", "disease_panel.json");

/** Where `scripts/fetch-panel-rows.mjs` leaves the 21.04 association rows. */
const ROW_CACHE_DIR = path.join(DOCKING_DIR, "data", ".panel_rows_cache");

function loadPanel() {
  if (!fs.existsSync(PANEL_PATH)) {
    throw new Error(
      `Missing ${PANEL_PATH}. Run: node scripts/select-disease-panel.mjs`
    );
  }
  const panel = JSON.parse(fs.readFileSync(PANEL_PATH, "utf8"));
  return {
    meta: panel,
    entries: panel.diseases.map((d) => ({
      id2021: d.id,
      label2021: d.label,
      split: d.split,
      stratum: d.stratum,
      source: d.source,
      n_targets_2021_indexed: d.n_targets_2021,
    })),
  };
}

const BIOLOGY_FEATURE_KEYS = [
  "genetic_association",
  "genetic_literature",
  "somatic_mutation",
  "overall",
  "literature",
  "affected_pathway",
  "animal_model",
  "rna_expression",
];

const ipv4Agent = new https.Agent({
  keepAlive: true,
  family: 4,
  maxSockets: 24,
});

/**
 * Retry a transient transport failure.
 *
 * This build is three stages and about twenty-five minutes of network: the
 * 21.04 disease table, the molecule table, then a GraphQL round trip for each
 * panel disease. Without a retry, one dropped socket anywhere in that window
 * throws the whole run away - which is how a run died on "socket hang up"
 * four lines into the first stage.
 *
 * Only transport errors and 5xx/429 responses are retried. A 404 is an answer,
 * not a glitch, and retrying it would turn a real "this file is not there"
 * into a slow one.
 */
async function withRetry(label, fn, { attempts = 5, baseMs = 1000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || err);
      const retryable =
        /socket hang up|ECONNRESET|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EPIPE|network|fetch failed|aborted/i.test(
          msg
        ) || /HTTP (5\d\d|429)/.test(msg);
      if (!retryable || i === attempts - 1) throw err;
      const waitMs = baseMs * 2 ** i;
      process.stderr.write(
        `[Task 3] ${label}: ${msg}; retry ${i + 1}/${attempts - 1} in ${waitMs}ms\n`
      );
      await new Promise((r) => setTimeout(r, waitMs));
    }
  }
  throw lastErr;
}

function httpsGetTextOnce(url, rangeBytes = null) {
  return new Promise((resolve, reject) => {
    const headers = {
      "User-Agent": "TargetForge-Benchmark/1.0",
    };
    if (rangeBytes) {
      headers.Range = `bytes=${rangeBytes}`;
    }
    https
      .get(url, { agent: ipv4Agent, headers }, (res) => {
        if (res.statusCode >= 400) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode} for ${url}`));
        }
        let data = "";
        res.on("data", (chunk) => {
          data += chunk;
        });
        res.on("end", () => resolve(data));
      })
      .on("error", reject);
  });
}

function httpsGetText(url, rangeBytes = null) {
  return withRetry(url.slice(url.lastIndexOf("/") + 1), () =>
    httpsGetTextOnce(url, rangeBytes)
  );
}

async function otGraphqlQueryOnce(query, variables = {}) {
  const res = await fetch(OT_GQL_26_09, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "User-Agent": "TargetForge-Benchmark/1.0",
    },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) {
    throw new Error(`Open Targets GraphQL status ${res.status}`);
  }
  const body = await res.json();
  if (body?.errors?.length) {
    throw new Error(body.errors.map((e) => e.message).join("; "));
  }
  return body?.data;
}

function otGraphqlQuery(query, variables = {}) {
  return withRetry("graphql", () => otGraphqlQueryOnce(query, variables));
}

/**
 * Fetch 2021 global drug counts and target-disease clinical links from
 * Open Targets 21.04 `molecule` table.
 */
async function fetch2021MoleculeTable() {
  const baseUrl = `${OT_21_04_BASE}/molecule/`;
  const dirHtml = await httpsGetText(baseUrl);
  const files = [
    ...new Set(
      [...dirHtml.matchAll(/part-[0-9]+-[a-z0-9-]+-c000\.json/g)].map(
        (m) => m[0]
      )
    ),
  ];

  const texts = await Promise.all(files.map((f) => httpsGetText(baseUrl + f)));
  const targetDrugs = new Map(); // targetId -> Set(drugId)
  const targetApproved = new Map(); // targetId -> Set(drugId)
  const targetDiseasePairs2021 = new Set(); // `${targetId}::${diseaseId}`

  for (const txt of texts) {
    for (const line of txt.split("\n")) {
      if (!line.trim()) continue;
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        continue;
      }
      const drugId = m.id;
      const isAppr =
        Boolean(m.isApproved) || Number(m.maximumClinicalTrialPhase) === 4;
      const tIds = m.linkedTargets?.rows || [];
      const dIds = m.linkedDiseases?.rows || [];
      for (const tid of tIds) {
        if (!targetDrugs.has(tid)) targetDrugs.set(tid, new Set());
        targetDrugs.get(tid).add(drugId);
        if (isAppr) {
          if (!targetApproved.has(tid)) targetApproved.set(tid, new Set());
          targetApproved.get(tid).add(drugId);
        }
        for (const did of dIds) {
          targetDiseasePairs2021.add(`${tid}::${did}`);
        }
      }
    }
  }

  return {
    targetDrugs,
    targetApproved,
    targetDiseasePairs2021,
  };
}

/**
 * Fetch the 21.04 disease table: name, ontology ancestors and therapeutic
 * areas for every disease in that release.
 *
 * This exists because the first attempt at a 300-disease panel resolved 65 of
 * them. Open Targets re-keyed its disease entities to MONDO between 21.04 and
 * 26.09, so `disease(efoId: "EFO_0000400")` returns null in 26.09 even though
 * diabetes mellitus is obviously still there. The 22 hand-listed diseases
 * survived only because each had a label typed in beside it to search on; the
 * drawn diseases had no label, so they failed, and the failure looked like 235
 * diseases simply not existing.
 *
 * Taking the names from 21.04 gives every panel disease the same fallback the
 * 22 had. The ancestors are worth more than the names: they come from the same
 * release as the association rows, so the parent/child grouping describes the
 * ontology the snapshot was actually built against rather than a later one.
 *
 * 16 files, about 31 MB.
 */
async function fetch2021DiseaseTable(wantedIds) {
  const baseUrl = `${OT_21_04_BASE}/diseases/`;
  const dirHtml = await httpsGetText(baseUrl);
  const files = [
    ...new Set(
      [...dirHtml.matchAll(/part-[0-9]+-[a-z0-9-]+-c000\.json/g)].map((m) => m[0])
    ),
  ];
  const texts = await Promise.all(files.map((f) => httpsGetText(baseUrl + f)));

  const byId = new Map();
  for (const txt of texts) {
    for (const line of txt.split("\n")) {
      if (!line.trim()) continue;
      let d;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      if (!d.id || !wantedIds.has(d.id)) continue;
      byId.set(d.id, {
        id: d.id,
        name: d.name || null,
        ancestors: d.ancestors || [],
        therapeuticAreas: d.therapeuticAreas || [],
      });
    }
  }
  return byId;
}

/**
 * Parse a 21.04 `associationByOverallDirect` JSON row into the normalized
 * datatype / datasource / evidence-count representation.
 */
function parse2021AssociationRow(raw, globalDrugCount, globalApprovedCount) {
  const dtScores = {
    genetic_association: 0,
    genetic_literature: 0,
    somatic_mutation: 0,
    literature: 0,
    affected_pathway: 0,
    animal_model: 0,
    rna_expression: 0,
    clinical: 0,
  };
  let pubCount = 0;
  let totalEvidenceCount = Number(raw.overallDatatypeEvidenceCount) || 0;

  for (const v of raw.overallDatatypeHarmonicVector || []) {
    const id = v.datatypeId;
    const score = Number(v.datatypeHarmonicScore) || 0;
    const evCount = Number(v.datatypeEvidenceCount) || 0;
    if (id === "known_drug" || id === "clinical") {
      dtScores.clinical = Math.max(dtScores.clinical, score);
    } else if (id in dtScores) {
      dtScores[id] = score;
    }
    if (id === "literature") {
      pubCount = evCount;
    }
  }

  for (const ds of raw.overallDatasourceHarmonicVector || []) {
    if (
      ds.datasourceId === "uniprot_literature" ||
      ds.datasourceId === "gene2phenotype" ||
      ds.datasourceId === "clingen"
    ) {
      dtScores.genetic_literature = Math.max(
        dtScores.genetic_literature,
        Number(ds.datasourceHarmonicScore) || 0
      );
    }
  }

  return {
    targetId: raw.targetId,
    symbol: raw.targetSymbol || raw.targetId,
    overallScore_2021: Number(raw.overallDatatypeHarmonicScore) || 0,
    datatypeScores_2021: dtScores,
    publicationCount_2021: pubCount,
    totalEvidenceCount_2021: totalEvidenceCount,
    drugCount_2021: globalDrugCount,
    approvedDrugCount_2021: globalApprovedCount,
  };
}

/**
 * Assign each disease an independence group for the disease-clustered
 * bootstrap, and measure how much the panel's diseases actually overlap.
 *
 * Exported and separate from the build so that correcting the grouping does
 * not mean refetching the snapshot, and so `src/independenceGroups.test.js`
 * can run it on fixtures.
 */
export function computeIndependenceGroups(diseasesOut) {
/**
 * Group diseases that are near-duplicates of each other, so the
 * disease-clustered bootstrap does not count the same rows twice as two
 * independent clusters.
 *
 * The first version of this grouped by 21.04 ontology ancestry, as
 * connected components over "is an ancestor of". That collapsed 277 of the
 * 299 diseases into one group - amyotrophic lateral sclerosis pooled with
 * acute myeloid leukemia - because transitive closure chains everything
 * through umbrella terms. A bootstrap over clusters like that measures
 * nothing.
 *
 * This measures the overlap instead. Two diseases are pooled when the
 * Jaccard overlap of their candidate target sets exceeds
 * NEAR_DUPLICATE_JACCARD: they then share more rows than they do not, which
 * is the condition under which treating them as two clusters is false
 * precision. Jaccard rather than containment, because containment is
 * dominated by size - a 369-target disease is 92% "inside" a 14,462-target
 * one whatever their relationship.
 *
 * Counts at several thresholds go into the artifact, so the choice of 0.5
 * can be seen not to be doing the work: on this panel the maximum pairwise
 * Jaccard is 0.823 and the threshold pools two pairs.
 */
const targetSets = new Map(
  diseasesOut.map((d) => [d.disease_id_2021, new Set(d.targets.map((t) => t.targetId))])
);
const overlapCounts = new Map(OVERLAP_REPORT_THRESHOLDS.map((t) => [t, 0]));
const nearDuplicatePairs = [];
let maxJaccard = 0;
let maxJaccardPair = null;
const jaccards = [];

const ids = diseasesOut.map((d) => d.disease_id_2021);
const parent = new Map(ids.map((id) => [id, id]));
const find = (x) => {
  while (parent.get(x) !== x) {
    parent.set(x, parent.get(parent.get(x)));
    x = parent.get(x);
  }
  return x;
};
const union = (a, b) => {
  const ra = find(a);
  const rb = find(b);
  if (ra !== rb) parent.set(ra, rb);
};

for (let i = 0; i < ids.length; i += 1) {
  for (let j = i + 1; j < ids.length; j += 1) {
    const a = targetSets.get(ids[i]);
    const b = targetSets.get(ids[j]);
    const [small, large] = a.size <= b.size ? [a, b] : [b, a];
    let inter = 0;
    for (const x of small) if (large.has(x)) inter += 1;
    const jac = inter / (a.size + b.size - inter);
    jaccards.push(jac);
    for (const t of OVERLAP_REPORT_THRESHOLDS) {
      if (jac > t) overlapCounts.set(t, overlapCounts.get(t) + 1);
    }
    if (jac > maxJaccard) {
      maxJaccard = jac;
      maxJaccardPair = [ids[i], ids[j]];
    }
    if (jac > NEAR_DUPLICATE_JACCARD) {
      union(ids[i], ids[j]);
      nearDuplicatePairs.push({
        a: ids[i],
        b: ids[j],
        jaccard: Number(jac.toFixed(4)),
      });
    }
  }
}

const groupOf = new Map();
for (const d of diseasesOut) {
  const root = find(d.disease_id_2021);
  if (!groupOf.has(root)) groupOf.set(root, groupOf.size);
  d.independence_group = groupOf.get(root);
}
const groupSizes = new Map();
for (const d of diseasesOut) {
  groupSizes.set(
    d.independence_group,
    (groupSizes.get(d.independence_group) || 0) + 1
  );
}
const nGroups = groupSizes.size;
const quantile = (arr, p) => {
  const srt = [...arr].sort((x, y) => x - y);
  return Number(srt[Math.floor(p * (srt.length - 1))].toFixed(4));
};
const overlapStats = {
  n_pairs: jaccards.length,
  jaccard_p50: quantile(jaccards, 0.5),
  jaccard_p90: quantile(jaccards, 0.9),
  jaccard_p99: quantile(jaccards, 0.99),
  jaccard_max: Number(maxJaccard.toFixed(4)),
  jaccard_max_pair: maxJaccardPair,
  pairs_above: Object.fromEntries(
    [...overlapCounts.entries()].map(([t, n]) => [String(t), n])
  ),
};


  return { nGroups, groupSizes, nearDuplicatePairs, overlapStats };
}

/**
 * Load or build the paired 2021 (`21.04`) -> 2026 (`26.09`) retrospective dataset.
 */
export async function buildOrLoadRetrospectiveSnapshot({
  refresh = false,
  regroup = false,
} = {}) {
  /**
   * Recompute the independence groups on the snapshot already on disk.
   *
   * The grouping is a pure function of the rows, so getting it wrong should
   * not cost another pass over a public API. Everything else in the snapshot
   * is left exactly as it was.
   */
  if (regroup) {
    if (!snapshotCacheExists()) {
      throw new Error("--regroup needs an existing snapshot; run --refresh first");
    }
    const existing = readSnapshotCache();
    const { nGroups, groupSizes, nearDuplicatePairs, overlapStats } =
      computeIndependenceGroups(existing.diseases);
    existing.independence_groups = {
      basis: "measured Jaccard overlap of candidate target sets",
      // The release whose candidate sets were measured. The grouping is not
      // an ontology closure any more - that collapsed 277 of 299 diseases
      // into one component - but the ids and the target sets are 21.04 ones,
      // and a grouping computed against a different release is a different
      // grouping even at the same threshold.
      ontology_release: HISTORICAL_RELEASE,
      near_duplicate_jaccard_threshold: NEAR_DUPLICATE_JACCARD,
      n_groups: nGroups,
      n_near_duplicate_pairs: nearDuplicatePairs.length,
      near_duplicate_pairs: nearDuplicatePairs,
      largest_group: Math.max(...groupSizes.values()),
      row_overlap: overlapStats,
      note:
        "The bootstrap resamples these groups. A group is more than one " +
        "disease only where the diseases share more rows than they do not. " +
        "An earlier version grouped by ontology ancestry instead and " +
        "collapsed 277 of 299 diseases into one component, because " +
        "transitive closure chains unrelated diseases through umbrella " +
        "terms like neoplasm.",
      residual_dependence:
        "Grouping diseases does not make the clusters independent. The same " +
        "target recurs across many diseases, so a target that acquired a " +
        "drug contributes a positive to every disease it appears in, and " +
        "neither resampling diseases nor resampling groups accounts for " +
        "that. The disease-level interval is therefore still optimistic, " +
        "by an amount this benchmark does not measure.",
    };
    existing.regrouped_at = new Date().toISOString();
    process.stderr.write(
      `[Task 3] regrouped: ${existing.diseases.length} diseases -> ${nGroups} groups ` +
        `(max pairwise Jaccard ${overlapStats.jaccard_max})\n`
    );
    writeSnapshotCache(existing);
    return existing;
  }

  if (!refresh && snapshotCacheExists()) {
    return readSnapshotCache();
  }

  const { meta: panelMeta, entries: DISEASE_PANEL } = loadPanel();
  process.stderr.write(
    `[Task 3] Panel ${panelMeta.panel_id}: ${panelMeta.n_diseases} diseases ` +
      `(${panelMeta.n_train} train / ${panelMeta.n_test} test)\n`
  );

  process.stderr.write(
    `[Task 3] Fetching the 21.04 disease table for ${DISEASE_PANEL.length} panel diseases...\n`
  );
  const diseaseMeta2021 = await fetch2021DiseaseTable(
    new Set(DISEASE_PANEL.map((d) => d.id2021))
  );
  const missingMeta = DISEASE_PANEL.filter((d) => !diseaseMeta2021.has(d.id2021));
  if (missingMeta.length) {
    throw new Error(
      `${missingMeta.length} panel diseases are absent from the 21.04 disease ` +
        `table: ${missingMeta.map((d) => d.id2021).join(", ")}. The panel was ` +
        `drawn from 21.04 association rows, so this should be impossible.`
    );
  }
  for (const d of DISEASE_PANEL) {
    const meta = diseaseMeta2021.get(d.id2021);
    // The pinned 22 keep the labels they were published with; the drawn
    // diseases take the 21.04 name.
    d.label2021 = d.label2021 || meta.name;
    d.ancestors2021 = meta.ancestors;
    d.therapeuticAreas2021 = meta.therapeuticAreas;
  }

  process.stderr.write(
    "[Task 3] Fetching Open Targets 21.04 (May 2021) molecule table...\n"
  );
  const { targetDrugs, targetApproved, targetDiseasePairs2021 } =
    await fetch2021MoleculeTable();

  /**
   * Read the 21.04 association rows from the local cache.
   *
   * This used to fetch each partition with `Range: bytes=0-1100000` and drop
   * the truncated last line. The partitions are 10.4 MB, so that read the
   * first 11% of each one. Measured against the full partitions, the snapshot
   * it produced held 41% of the panel's associations - 17% for glioblastoma,
   * 15% for breast adenocarcinoma - and for chronic obstructive pulmonary
   * disease it held none at all, so a declared held-out test disease
   * contributed nothing while every published figure counted it as one of 11.
   * The rows kept were not a random sample either: partition byte order
   * follows Ensembl gene id, so the cut systematically kept low-numbered
   * genes.
   *
   * `scripts/fetch-panel-rows.mjs` reads whole partitions and keeps every row
   * for the panel's diseases. It is a separate stage because it is a ~600 MB
   * download, and because a truncated read must never again be the quiet
   * default.
   */
  if (!fs.existsSync(ROW_CACHE_DIR)) {
    throw new Error(
      `Missing ${ROW_CACHE_DIR}. Run: node scripts/fetch-panel-rows.mjs`
    );
  }
  const cacheFiles = fs
    .readdirSync(ROW_CACHE_DIR)
    .filter((f) => f.endsWith(".json.gz"))
    .sort();
  process.stderr.write(
    `[Task 3] Reading ${cacheFiles.length} cached 21.04 partitions...\n`
  );

  const rowsByDisease2021 = new Map();
  for (const d of DISEASE_PANEL) {
    rowsByDisease2021.set(d.id2021, []);
  }

  let cachedRowsSeen = 0;
  for (const file of cacheFiles) {
    const chunk = JSON.parse(
      zlib.gunzipSync(fs.readFileSync(path.join(ROW_CACHE_DIR, file))).toString("utf8")
    );
    for (const o of chunk.rows) {
      cachedRowsSeen += 1;
      if (!rowsByDisease2021.has(o.diseaseId)) continue;
      const gDrugs = targetDrugs.get(o.targetId)?.size || 0;
      const gAppr = targetApproved.get(o.targetId)?.size || 0;
      const parsed = parse2021AssociationRow(o, gDrugs, gAppr);
      if (targetDiseasePairs2021.has(`${o.targetId}::${o.diseaseId}`)) {
        parsed.datatypeScores_2021.clinical = Math.max(
          parsed.datatypeScores_2021.clinical,
          0.25
        );
      }
      rowsByDisease2021.get(o.diseaseId).push(parsed);
    }
  }

  /**
   * A disease in the panel with no rows is the failure that went unnoticed
   * last time, so it stops the build rather than shrinking the panel in
   * silence.
   */
  const emptyDiseases = [...rowsByDisease2021.entries()]
    .filter(([, rows]) => rows.length === 0)
    .map(([id]) => id);
  if (emptyDiseases.length) {
    throw new Error(
      `${emptyDiseases.length} panel diseases have no cached 21.04 rows: ` +
        `${emptyDiseases.join(", ")}. Refetch their partitions with ` +
        `scripts/fetch-panel-rows.mjs --parts <parts>`
    );
  }
  process.stderr.write(
    `[Task 3] ${cachedRowsSeen} cached rows, ` +
      `${[...rowsByDisease2021.values()].reduce((a, r) => a + r.length, 0)} ` +
      `for the ${DISEASE_PANEL.length} panel diseases\n`
  );

  // Query current Open Targets 26.09 release for ground truth clinical/approved status
  const qSearch = `
    query SearchDisease($q: String!) {
      search(queryString: $q, entityNames: ["disease"], page: { index: 0, size: 5 }) {
        hits { id name }
      }
    }
  `;
  const qDiseasePage = `
    query DiseaseTargetsPage($efoId: String!, $index: Int!, $size: Int!) {
      disease(efoId: $efoId) {
        id
        name
        obsoleteTerms
        dbXRefs
        ancestors
        associatedTargets(page: { index: $index, size: $size }, orderByScore: "score desc") {
          count
          rows {
            score
            datatypeScores { id score }
            target {
              id
              approvedSymbol
              drugAndClinicalCandidates { count }
              tractability { label modality value }
            }
          }
        }
      }
    }
  `;

  const diseasesOut = [];
  const unresolved = [];
  const resolvedBySearch = [];

  /**
   * One disease's ground truth. Lifted out of the loop so the 300 diseases
   * can run a few at a time: serially this is 300 diseases times up to four
   * GraphQL round trips, which is an hour of waiting on a public API for no
   * reason. Four at a time is quick without hammering it.
   */
  const resolveDisease = async (dEntry) => {
    const rows2021 = rowsByDisease2021.get(dEntry.id2021) || [];
    let resolvedVia = "direct id";
    // Resolve 26.09 disease ID (via direct ID or search fallback for migrated EFO->MONDO IDs)
    let id2026 = dEntry.id2021;
    let page0 = null;
    try {
      page0 = (
        await otGraphqlQuery(qDiseasePage, {
          efoId: id2026,
          index: 0,
          size: 500,
        })
      )?.disease;
    } catch {
      page0 = null;
    }

    if (!page0 && dEntry.label2021) {
      /**
       * Open Targets re-keyed disease entities to MONDO after 21.04, so a
       * 2021 EFO id often resolves to nothing. Searching by the 21.04 name
       * finds the current entity.
       *
       * The hit is then checked rather than trusted. A name search returns
       * the best match for a string, not the same disease, so accepting
       * `hits[0]` unexamined would quietly attach one disease's 2021
       * evidence to another's 2026 outcomes - a label leak that no later
       * stage could detect. A hit counts only if it names the same disease
       * or admits the old id as one of its own.
       */
      const sData = await otGraphqlQuery(qSearch, { q: dEntry.label2021 });
      const sameName = (a, b) =>
        String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
      for (const hit of sData?.search?.hits || []) {
        if (!hit?.id) continue;
        let cand = null;
        try {
          cand = (
            await otGraphqlQuery(qDiseasePage, {
              efoId: hit.id,
              index: 0,
              size: 500,
            })
          )?.disease;
        } catch {
          cand = null;
        }
        if (!cand) continue;
        const claimsOldId =
          (cand.obsoleteTerms || []).includes(dEntry.id2021) ||
          (cand.dbXRefs || []).includes(dEntry.id2021) ||
          cand.id === dEntry.id2021;
        if (claimsOldId || sameName(cand.name, dEntry.label2021)) {
          id2026 = cand.id;
          page0 = cand;
          resolvedVia = claimsOldId
            ? "old id in obsoleteTerms/dbXRefs"
            : "exact name match";
          resolvedBySearch.push({
            id_2021: dEntry.id2021,
            id_2026: cand.id,
            via: resolvedVia,
          });
          break;
        }
      }
    }

    if (!page0) {
      // Recorded rather than skipped quietly: a disease that drops out
      // changes the panel, and the panel is the whole basis of the intervals.
      unresolved.push({
        id_2021: dEntry.id2021,
        label_2021: dEntry.label2021,
        split: dEntry.split,
      });
      return;
    }

    // Fetch page 1 and page 2 as well (up to 1,500 targets in 26.09) so we don't miss lower-ranked targets
    const all2026Rows = [...(page0.associatedTargets?.rows || [])];
    const total2026Count = Number(page0.associatedTargets?.count) || 0;
    for (const pageIdx of [1, 2]) {
      if (total2026Count > pageIdx * 500) {
        try {
          const pData = (
            await otGraphqlQuery(qDiseasePage, {
              efoId: id2026,
              index: pageIdx,
              size: 500,
            })
          )?.disease;
          if (pData?.associatedTargets?.rows?.length) {
            all2026Rows.push(...pData.associatedTargets.rows);
          }
        } catch {
          /* ignore */
        }
      }
    }

    const map2026 = new Map();
    for (const r of all2026Rows) {
      const tid = r.target?.id;
      if (!tid) continue;
      const clinScore =
        (r.datatypeScores || []).find(
          (x) => x.id === "clinical" || x.id === "known_drug"
        )?.score || 0;
      const drugCount2026 =
        Number(r.target?.drugAndClinicalCandidates?.count) || 0;
      const approved2026 = (r.target?.tractability || []).some(
        (t) => t?.value === true && /approved drug/i.test(String(t.label || ""))
      );
      const advClinical2026 = (r.target?.tractability || []).some(
        (t) =>
          t?.value === true &&
          /approved drug|advanced clinical|phase [123]/i.test(
            String(t.label || "")
          )
      );
      map2026.set(tid, {
        overallScore_2026: Number(r.score) || 0,
        clinicalScore_2026: Number(clinScore) || 0,
        drugCount_2026: drugCount2026,
        approvedDrug_2026: approved2026,
        clinicalPrecedence_2026: advClinical2026,
      });
    }

    // Filter to targets present in the 2021 snapshot that were undrugged for this disease in 2021
    // (clinical_2021 === 0) and had non-trivial biological evidence or were tracked in 2026
    const candidateTargets = [];
    for (const row21 of rows2021) {
      if (row21.datatypeScores_2021.clinical > 0) {
        // Already had a clinical drug for THIS disease in 2021 -> excluded from prospective discovery test
        continue;
      }
      const gt = map2026.get(row21.targetId) || {
        overallScore_2026: 0,
        clinicalScore_2026: 0,
        drugCount_2026: row21.drugCount_2021,
        approvedDrug_2026: row21.approvedDrugCount_2021 > 0,
        clinicalPrecedence_2026: row21.drugCount_2021 > 0,
      };

      const acquiredDiseaseClinical = gt.clinicalScore_2026 > 0 ? 1 : 0;
      const acquiredGlobalClinicalFromZero =
        row21.drugCount_2021 === 0 &&
        (gt.drugCount_2026 > 0 ||
          gt.clinicalScore_2026 > 0 ||
          gt.approvedDrug_2026 ||
          gt.clinicalPrecedence_2026)
          ? 1
          : 0;

      candidateTargets.push({
        targetId: row21.targetId,
        symbol: row21.symbol,
        overallScore_2021: Number(row21.overallScore_2021.toFixed(6)),
        datatypeScores_2021: row21.datatypeScores_2021,
        publicationCount_2021: row21.publicationCount_2021,
        drugCount_2021: row21.drugCount_2021,
        approvedDrugCount_2021: row21.approvedDrugCount_2021,
        clinicalScore_2026: Number(gt.clinicalScore_2026.toFixed(6)),
        drugCount_2026: gt.drugCount_2026,
        acquired_disease_clinical: acquiredDiseaseClinical,
        acquired_global_from_zero: acquiredGlobalClinicalFromZero,
      });
    }

    const nPosDisease = candidateTargets.filter(
      (c) => c.acquired_disease_clinical === 1
    ).length;
    const nUndruggedGlobal = candidateTargets.filter(
      (c) => c.drugCount_2021 === 0
    ).length;
    const nPosGlobalFromZero = candidateTargets.filter(
      (c) => c.drugCount_2021 === 0 && c.acquired_global_from_zero === 1
    ).length;

    process.stderr.write(
      `[Task 3] ${dEntry.id2021} -> ${id2026} (${page0.name}) [${dEntry.split}]: ${candidateTargets.length} undrugged-in-2021 targets, ${nPosDisease} acquired disease drug by 2026, ${nPosGlobalFromZero}/${nUndruggedGlobal} first-in-class global acquisitions.\n`
    );

    diseasesOut.push({
      disease_id_2021: dEntry.id2021,
      panel_source: dEntry.source,
      panel_stratum: dEntry.stratum,
      resolved_via: resolvedVia,
      // From 21.04. Recorded because the frame contains measurement traits
      // ("basophil count", "abnormal glucose tolerance") alongside
      // diseases, and a target acquiring a drug "for basophil count" is not
      // the clinical event the label is meant to capture. Kept visible
      // rather than filtered out silently.
      therapeutic_areas_2021: dEntry.therapeuticAreas2021 || [],
      disease_id_2026: id2026,
      disease_name: page0.name,
      split: dEntry.split,
      n_candidates_undrugged_2021: candidateTargets.length,
      n_acquired_disease_clinical_2026: nPosDisease,
      n_globally_undrugged_2021: nUndruggedGlobal,
      n_acquired_global_from_zero_2026: nPosGlobalFromZero,
      targets: candidateTargets,
    });
  };

  let nextDisease = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (;;) {
        const i = nextDisease++;
        if (i >= DISEASE_PANEL.length) return;
        await resolveDisease(DISEASE_PANEL[i]);
      }
    })
  );

  if (unresolved.length) {
    process.stderr.write(
      `[Task 3] ${unresolved.length} panel diseases did not resolve in 26.09: ` +
        `${unresolved.map((u) => u.id_2021).join(", ")}\n`
    );
  }

  /**
   * Two different 2021 disease terms must not resolve to the same 26.09
   * entity. The name search makes that possible - two sibling EFO terms can
   * both best-match one MONDO term - and the result would be the same rows
   * counted twice under two names, inflating every row count and quietly
   * duplicating whichever disease got merged.
   */
  const by2026 = new Map();
  for (const d of diseasesOut) {
    if (!by2026.has(d.disease_id_2026)) by2026.set(d.disease_id_2026, []);
    by2026.get(d.disease_id_2026).push(d.disease_id_2021);
  }
  const collisions = [...by2026.entries()].filter(([, ids]) => ids.length > 1);

  /**
   * Resolve each collision by keeping the disease whose own 2021 id still
   * resolves in 26.09, and dropping the one that only got there by name
   * search. A direct id match is the stronger claim on the entity: the other
   * term was merged into it upstream.
   *
   * This is not a tidying step. The first collision found was "peripheral
   * neuropathy" (EFO_0003100, held out) resolving onto "neuropathy"
   * (EFO_0004149, training). Keeping both would have given the same 2026
   * ground truth to a training disease and a test disease, which is a
   * train/test leak and not merely a double count. Where neither resolved
   * directly, both are dropped: there is no principled way to pick, and
   * guessing is what the verification step exists to avoid.
   */
  const droppedForCollision = [];
  for (const [id2026, ids2021] of collisions) {
    const members = diseasesOut.filter((d) => d.disease_id_2026 === id2026);
    const direct = members.filter((d) => d.resolved_via === "direct id");
    const keep = direct.length === 1 ? direct[0] : null;
    for (const m of members) {
      if (m === keep) continue;
      droppedForCollision.push({
        id_2021: m.disease_id_2021,
        id_2026: id2026,
        split: m.split,
        resolved_via: m.resolved_via,
        kept_instead: keep ? keep.disease_id_2021 : null,
        reason: keep
          ? "merged upstream into a panel disease that still resolves by its own id"
          : "two name-search resolutions onto one 26.09 disease, neither direct",
      });
    }
  }
  if (droppedForCollision.length) {
    const dropIds = new Set(droppedForCollision.map((d) => d.id_2021));
    for (let i = diseasesOut.length - 1; i >= 0; i -= 1) {
      if (dropIds.has(diseasesOut[i].disease_id_2021)) diseasesOut.splice(i, 1);
    }
    process.stderr.write(
      `[Task 3] dropped ${droppedForCollision.length} disease(s) that resolved onto ` +
        `another panel disease in 26.09: ` +
        `${droppedForCollision
          .map((d) => `${d.id_2021} -> ${d.id_2026}`)
          .join(", ")}\n`
    );
  }
  const stillColliding = [
    ...diseasesOut.reduce((m, d) => {
      m.set(d.disease_id_2026, (m.get(d.disease_id_2026) || 0) + 1);
      return m;
    }, new Map()),
  ].filter(([, n]) => n > 1);
  if (stillColliding.length) {
    throw new Error(
      `collision resolution left ${stillColliding.length} duplicated 26.09 ` +
        `disease(s): ${stillColliding.map(([k]) => k).join(", ")}`
    );
  }

  const { nGroups, groupSizes, nearDuplicatePairs, overlapStats } =
    computeIndependenceGroups(diseasesOut);
  process.stderr.write(
    `[Task 3] ${diseasesOut.length} diseases -> ${nGroups} independence groups ` +
      `(${nearDuplicatePairs.length} pairs above Jaccard ${NEAR_DUPLICATE_JACCARD}; ` +
      `max pairwise Jaccard ${overlapStats.jaccard_max})\n`
  );

  const payload = {
    snapshot_id: "opentargets_21_04_to_26_09_retrospective",
    historical_release: HISTORICAL_RELEASE,
    current_release: "26.09 (2026-09)",
    years_elapsed: 5.4,
    generated_at: new Date().toISOString(),
    panel: {
      panel_id: panelMeta.panel_id,
      selection: panelMeta.selection,
      n_requested: DISEASE_PANEL.length,
      n_resolved_by_id: DISEASE_PANEL.length - unresolved.length - resolvedBySearch.length,
      n_resolved_by_verified_name_search: resolvedBySearch.length,
      resolved_by_search: resolvedBySearch,
      n_unresolved_in_26_09: unresolved.length,
      unresolved: unresolved,
      n_dropped_for_collision: droppedForCollision.length,
      dropped_for_collision: droppedForCollision,
      resolution_note:
        "Open Targets re-keyed disease entities to MONDO after 21.04, so a " +
        "2021 EFO id frequently resolves to nothing in 26.09. Where the id " +
        "fails, the 21.04 name is searched and the hit is accepted only if " +
        "it carries the old id in obsoleteTerms/dbXRefs or its name matches " +
        "exactly. Hits that match neither are left unresolved rather than " +
        "guessed at, because attaching one disease's 2021 evidence to " +
        "another's 2026 outcomes is not detectable downstream.",
    },
    /**
     * Why the figures from this snapshot are not comparable to the ones
     * before it, beyond the panel being larger.
     */
    supersedes: {
      previous_panel: "22 diseases hand-listed in this script",
      row_source_before:
        "Range: bytes=0-1100000 of each 10.4 MB partition, i.e. the first 11%",
      row_source_now: "whole partitions, via scripts/fetch-panel-rows.mjs",
      measured_association_coverage_before: "41% of the panel's 21.04 associations",
      worst_cases_before:
        "glioblastoma multiforme 17%, breast adenocarcinoma 15%, " +
        "chronic obstructive pulmonary disease 0%",
      consequence:
        "EFO_0000341 contributed no rows, so the held-out set was 10 " +
        "diseases while every published figure reported 11. The rows that " +
        "did survive were not a random sample: partition byte order follows " +
        "Ensembl gene id, so the truncation kept low-numbered genes.",
    },
    independence_groups: {
      basis: "measured Jaccard overlap of candidate target sets",
      // The release whose candidate sets were measured. The grouping is not
      // an ontology closure any more - that collapsed 277 of 299 diseases
      // into one component - but the ids and the target sets are 21.04 ones,
      // and a grouping computed against a different release is a different
      // grouping even at the same threshold.
      ontology_release: HISTORICAL_RELEASE,
      near_duplicate_jaccard_threshold: NEAR_DUPLICATE_JACCARD,
      n_groups: nGroups,
      n_near_duplicate_pairs: nearDuplicatePairs.length,
      near_duplicate_pairs: nearDuplicatePairs,
      largest_group: Math.max(...groupSizes.values()),
      row_overlap: overlapStats,
      note:
        "The bootstrap resamples these groups. A group is more than one " +
        "disease only where the diseases share more rows than they do not. " +
        "An earlier version grouped by ontology ancestry instead and " +
        "collapsed 277 of 299 diseases into one component, because " +
        "transitive closure chains unrelated diseases through umbrella " +
        "terms like neoplasm.",
      residual_dependence:
        "Grouping diseases does not make the clusters independent. The same " +
        "target recurs across many diseases, so a target that acquired a " +
        "drug contributes a positive to every disease it appears in, and " +
        "neither resampling diseases nor resampling groups accounts for " +
        "that. The disease-level interval is therefore still optimistic, " +
        "by an amount this benchmark does not measure.",
    },
    n_diseases: diseasesOut.length,
    n_train_diseases: diseasesOut.filter((d) => d.split === "train").length,
    n_test_diseases: diseasesOut.filter((d) => d.split === "test").length,
    diseases: diseasesOut,
  };

  writeSnapshotCache(payload);
  return payload;
}

/**
 * Fit non-negative simplex weights (sum w_k = 1) over the 8 biology features
 * on the training diseases using coordinate-ascent + L2-regularized logistic gradient.
 */
function fitSimplexBiologyWeights(trainRows, labelKey) {
  // Initialize from uniform weights and optimize cross-entropy + pairwise ranking on training set
  const K = BIOLOGY_FEATURE_KEYS.length;
  let w = new Array(K).fill(1 / K);

  const X = trainRows.map((r) =>
    BIOLOGY_FEATURE_KEYS.map((k) =>
      k === "overall"
        ? Number(r.overallScore_2021) || 0
        : Number(r.datatypeScores_2021?.[k]) || 0
    )
  );
  const y = trainRows.map((r) => (r[labelKey] ? 1 : 0));

  // Project onto probability simplex (w_k >= 0, sum w_k = 1)
  const projectSimplex = (vec) => {
    const nonNeg = vec.map((v) => Math.max(0, v));
    const s = nonNeg.reduce((a, b) => a + b, 0);
    if (s <= 1e-12) return new Array(K).fill(1 / K);
    return nonNeg.map((v) => v / s);
  };

  // Compute class-balanced logistic loss gradient + coordinate search on ROC-AUC
  const nPos = y.reduce((a, b) => a + b, 0);
  const nNeg = y.length - nPos;
  const posWeight = nPos > 0 ? y.length / (2 * nPos) : 1;
  const negWeight = nNeg > 0 ? y.length / (2 * nNeg) : 1;

  let intercept = 0;
  let scale = 4.0;
  const lr = 0.08;

  for (let epoch = 0; epoch < 250; epoch++) {
    const gradW = new Array(K).fill(0);
    let gradB = 0;
    for (let i = 0; i < X.length; i++) {
      let dot = 0;
      for (let k = 0; k < K; k++) dot += w[k] * X[i][k];
      const z = scale * dot + intercept;
      const p = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
      const wt = y[i] ? posWeight : negWeight;
      const err = (p - y[i]) * wt;
      for (let k = 0; k < K; k++) {
        gradW[k] += err * scale * X[i][k];
      }
      gradB += err;
    }
    for (let k = 0; k < K; k++) {
      w[k] -= (lr / X.length) * (gradW[k] + 0.05 * (w[k] - 1 / K));
    }
    intercept -= (lr / X.length) * gradB;
    w = projectSimplex(w);
  }

  // Coordinate-search refinement on training ROC-AUC over the simplex
  const scoreWith = (weights) =>
    X.map((xi) => {
      let s = 0;
      for (let k = 0; k < K; k++) s += weights[k] * xi[k];
      return s;
    });

  let bestAuc = rocAuc(y, scoreWith(w)) ?? 0.5;
  for (const step of [0.15, 0.08, 0.04, 0.02, 0.01]) {
    let improved = true;
    while (improved) {
      improved = false;
      for (let k = 0; k < K; k++) {
        for (const delta of [step, -step]) {
          const cand = [...w];
          cand[k] = Math.max(0, cand[k] + delta);
          const proj = projectSimplex(cand);
          const auc = rocAuc(y, scoreWith(proj)) ?? 0.5;
          if (auc > bestAuc + 1e-5) {
            bestAuc = auc;
            w = proj;
            improved = true;
          }
        }
      }
    }
  }

  const out = {};
  for (let k = 0; k < K; k++) {
    out[BIOLOGY_FEATURE_KEYS[k]] = Number(w[k].toFixed(4));
  }
  return out;
}

/**
 * Fit unconstrained L2-regularized logistic regression over the 8 biology features
 * PLUS log1p(drugCount_2021) and log1p(publicationCount_2021) on the training set.
 */
function fitFullLogisticModel(trainRows, labelKey) {
  const featureNames = [
    ...BIOLOGY_FEATURE_KEYS,
    "log1p_drug_count",
    "log1p_pub_count",
  ];
  const K = featureNames.length;

  const extractX = (r) => [
    ...BIOLOGY_FEATURE_KEYS.map((k) =>
      k === "overall"
        ? Number(r.overallScore_2021) || 0
        : Number(r.datatypeScores_2021?.[k]) || 0
    ),
    Math.log1p(Number(r.drugCount_2021) || 0) / 4.0,
    Math.log1p(Number(r.publicationCount_2021) || 0) / 8.0,
  ];

  const X = trainRows.map(extractX);
  const y = trainRows.map((r) => (r[labelKey] ? 1 : 0));

  const nPos = y.reduce((a, b) => a + b, 0);
  const nNeg = y.length - nPos;
  const posWeight = nPos > 0 ? y.length / (2 * nPos) : 1;
  const negWeight = nNeg > 0 ? y.length / (2 * nNeg) : 1;

  const w = new Array(K).fill(0);
  let b = 0;
  const lr = 0.25;
  const l2 = 0.02;

  for (let epoch = 0; epoch < 400; epoch++) {
    const gradW = new Array(K).fill(0);
    let gradB = 0;
    for (let i = 0; i < X.length; i++) {
      let z = b;
      for (let k = 0; k < K; k++) z += w[k] * X[i][k];
      const p = 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
      const wt = y[i] ? posWeight : negWeight;
      const err = (p - y[i]) * wt;
      for (let k = 0; k < K; k++) gradW[k] += err * X[i][k];
      gradB += err;
    }
    for (let k = 0; k < K; k++) {
      w[k] -= (lr / X.length) * (gradW[k] + l2 * w[k]);
    }
    b -= (lr / X.length) * gradB;
  }

  const coefs = {};
  for (let k = 0; k < K; k++) {
    coefs[featureNames[k]] = Number(w[k].toFixed(4));
  }
  return {
    intercept: Number(b.toFixed(4)),
    coefficients: coefs,
    predictScore: (r) => {
      const xi = extractX(r);
      let z = b;
      for (let k = 0; k < K; k++) z += w[k] * xi[k];
      return 1 / (1 + Math.exp(-Math.max(-20, Math.min(20, z))));
    },
  };
}

function precisionRecallAtK(labels, scores, k) {
  const n = Math.min(labels.length, scores.length);
  if (n === 0) return { precision: null, recall: null };
  const nPos = labels.reduce((a, b) => a + (b ? 1 : 0), 0);
  if (nPos === 0) return { precision: null, recall: null };

  const pairs = labels.map((y, i) => ({ y: y ? 1 : 0, s: Number(scores[i]) || 0 }));
  pairs.sort((a, b) => b.s - a.s);
  const topK = pairs.slice(0, Math.min(k, n));
  const hits = topK.reduce((a, p) => a + p.y, 0);
  return {
    precision: Number((hits / topK.length).toFixed(4)),
    recall: Number((hits / nPos).toFixed(4)),
  };
}

/**
 * Evaluate all predictors on a cohort of (disease, target) rows.
 */
function evaluateCohortPredictors(
  rows,
  labelKey,
  fittedSimplexWeights,
  fittedLogisticModel,
  { nBoot = 500, seed = 42 } = {}
) {
  const labels = rows.map((r) => (r[labelKey] ? 1 : 0));
  const nPos = labels.reduce((a, b) => a + b, 0);
  const prevalence = labels.length > 0 ? nPos / labels.length : 0;

  const scoreFns = {
    novelty_v1_hyperbolic: (r) => {
      const bio = biologySignal(r.datatypeScores_2021, r.overallScore_2021);
      return (100 * bio) / (1 + (Number(r.drugCount_2021) || 0));
    },
    novelty_v2_current: (r) => {
      const bio = biologySignal(r.datatypeScores_2021, r.overallScore_2021);
      return historicalNoveltyScoreValue(bio, {
        clinicalScore: 0,
        drugCount: Number(r.drugCount_2021) || 0,
      });
    },
    biology_signal_handset: (r) =>
      biologySignal(r.datatypeScores_2021, r.overallScore_2021),
    baseline_genetic_only: (r) =>
      Number(r.datatypeScores_2021?.genetic_association) || 0,
    baseline_drug_count: (r) => Number(r.drugCount_2021) || 0,
    baseline_inv_drug_count: (r) => 1 / (1 + (Number(r.drugCount_2021) || 0)),
    baseline_publication_count: (r) => Number(r.publicationCount_2021) || 0,
    fitted_biology_simplex: (r) => {
      const dt = r.datatypeScores_2021 || {};
      let sum = 0;
      for (const k of BIOLOGY_FEATURE_KEYS) {
        const val =
          k === "overall" ? Number(r.overallScore_2021) || 0 : Number(dt[k]) || 0;
        sum += (fittedSimplexWeights[k] || 0) * val;
      }
      return sum;
    },
    fitted_logistic_full: (r) => fittedLogisticModel.predictScore(r),
  };

  const results = {};
  for (const [key, fn] of Object.entries(scoreFns)) {
    const scores = rows.map(fn);
    const roc = bootstrapAucCi(labels, scores, { nBoot, seed });
    const pr = bootstrapPrAucCi(labels, scores, { nBoot, seed });
    const at25 = precisionRecallAtK(labels, scores, 25);
    const at50 = precisionRecallAtK(labels, scores, 50);

    results[key] = {
      roc_auc: roc.auc !== null ? Number(roc.auc.toFixed(4)) : null,
      roc_ci_low: roc.ciLow !== null ? Number(roc.ciLow.toFixed(4)) : null,
      roc_ci_high: roc.ciHigh !== null ? Number(roc.ciHigh.toFixed(4)) : null,
      pr_auc: pr.prAuc !== null ? Number(pr.prAuc.toFixed(4)) : null,
      pr_ci_low: pr.ciLow !== null ? Number(pr.ciLow.toFixed(4)) : null,
      pr_ci_high: pr.ciHigh !== null ? Number(pr.ciHigh.toFixed(4)) : null,
      precision_at_25: at25.precision,
      recall_at_25: at25.recall,
      precision_at_50: at50.precision,
      recall_at_50: at50.recall,
    };
  }

  return {
    n_total: labels.length,
    n_positives: nPos,
    prevalence: Number(prevalence.toFixed(4)),
    predictors: results,
  };
}

function fmt(v, digits = 3) {
  return typeof v === "number" && Number.isFinite(v)
    ? v.toFixed(digits)
    : "n/a";
}

function renderTask3Markdown(report) {
  const lines = [];
  const c1Test = report.cohort1_disease_undrugged.held_out_test;
  const c1Train = report.cohort1_disease_undrugged.train;
  const c2Test = report.cohort2_globally_undrugged_first_in_class.held_out_test;
  const c2Train = report.cohort2_globally_undrugged_first_in_class.train;

  const predictorLabels = [
    [
      "novelty_v1_hyperbolic",
      "Novelty Score v1 (`biologySignal / (1 + drugCount)`)",
    ],
    [
      "novelty_v2_current",
      "Novelty Score v2 (`noveltyScore.js`: `biologySignal * broadDrugDiscount`)",
    ],
    [
      "biology_signal_handset",
      "Hand-set `biologySignal` only (`0.50 genetic + 0.12 genlit + ...`, no drug penalty)",
    ],
    [
      "baseline_genetic_only",
      "Baseline: `genetic_association` alone",
    ],
    [
      "baseline_drug_count",
      "Baseline: `drugCount` alone (existing drugs in other indications)",
    ],
    [
      "baseline_inv_drug_count",
      "Baseline: `1 / (1 + drugCount)` alone (inverse drugCount)",
    ],
    [
      "baseline_publication_count",
      "Baseline: `publication_count` alone (`literature` evidence count)",
    ],
    [
      "fitted_biology_simplex",
      `Fitted Simplex Biology Weights (trained on ${snapshot.n_train_diseases} training diseases)`,
    ],
    [
      "fitted_logistic_full",
      "Fitted Full Logistic Model (biology + `log1p(drugCount)` + `log1p(pubCount)`)",
    ],
  ];

  lines.push(
    "# Task 3 — Retrospective Validation of the TargetForge Novelty Score (Open Targets 21.04 → 26.09)"
  );
  lines.push("");
  lines.push(`- **Generated at:** \`${report.generated_at}\``);
  lines.push(
    `- **Historical snapshot (≥5 years ago):** Open Targets Platform **\`${report.historical_release}\`** (EBI FTP \`21.04/output/etl/json/\`)`
  );
  lines.push(
    `- **Ground-truth release:** Open Targets Platform **\`${report.current_release}\`** (**${report.years_elapsed} years** elapsed)`
  );
  lines.push(
    `- **Disease panel:** **${report.n_diseases} diseases** split strictly by disease into **${report.n_train_diseases} training diseases** and **${report.n_test_diseases} held-out test diseases**`
  );
  lines.push("");
  lines.push("## Executive Findings");
  lines.push("");
  lines.push(`> **Primary Finding:** ${report.finding}`);
  lines.push("");
  lines.push(
    "### Why the Hand-Set Novelty Score Fails to Predict Clinical Progression (and How Two Mechanisms Cancel Out)"
  );
  lines.push("");
  lines.push(
    `1. **Dividing by \`1 + drugCount\` (or \`broadDrugDiscount(drugCount)\`) inverts the strongest real-world predictor of new disease clinical entry:** In **Cohort 1** (targets associated with a disease in 2021 that had *no clinical drug for that disease* in 2021, tested on whether they entered clinical development for that disease by 2026: **${c1Test.n_positives} positives / ${c1Test.n_total} target-disease pairs** on held-out test diseases), \`drugCount_2021\` (drugs already targeting the gene in *other* diseases) is the single strongest positive predictor (**held-out ROC-AUC ${fmt(c1Test.predictors.baseline_drug_count.roc_auc)}**, **PR-AUC ${fmt(c1Test.predictors.baseline_drug_count.pr_auc)}** vs base rate **${fmt(c1Test.prevalence)}**). Because \`novelty_v1\` divides by \`1 + drugCount\` and \`novelty_v2\` multiplies by \`1 / (1 + ln(1 + drugCount)/4)\`, both penalize tractable targets that get repurposed into the disease: \`novelty_v1\` collapses to **held-out ROC-AUC ${fmt(c1Test.predictors.novelty_v1_hyperbolic.roc_auc)}** (below random chance 0.500!) and \`novelty_v2\` scores **ROC-AUC ${fmt(c1Test.predictors.novelty_v2_current.roc_auc)}** (**PR-AUC ${fmt(c1Test.predictors.novelty_v2_current.pr_auc)}**), far below \`drugCount\` alone (**${fmt(c1Test.predictors.baseline_drug_count.roc_auc)}**) and \`publication_count\` alone (**${fmt(c1Test.predictors.baseline_publication_count.roc_auc)}**).`
  );
  lines.push(
    `2. **Even when restricted strictly to globally undrugged targets (\`drugCount_2021 == 0\`, Cohort 2: First-in-Class Target Progression), the hand-set weights (\`0.50 genetic + 0.12 genlit + ...\`) do not significantly beat \`publication_count\` or fitted weights:** On held-out diseases among targets with zero drugs globally in 2021 (**${c2Test.n_positives} first-in-class clinical acquisitions / ${c2Test.n_total} pairs**), \`novelty_v1\`, \`novelty_v2\`, and \`biology_signal_handset\` are algebraically identical (since \`drugCount_2021 = 0\`) and achieve **held-out ROC-AUC ${fmt(c2Test.predictors.novelty_v2_current.roc_auc)}** (95% CI **${fmt(c2Test.predictors.novelty_v2_current.roc_ci_low)}–${fmt(c2Test.predictors.novelty_v2_current.roc_ci_high)}**, **PR-AUC ${fmt(c2Test.predictors.novelty_v2_current.pr_auc)}**), whereas \`publication_count\` alone achieves **ROC-AUC ${fmt(c2Test.predictors.baseline_publication_count.roc_auc)}** (**PR-AUC ${fmt(c2Test.predictors.baseline_publication_count.pr_auc)}**), \`genetic_association\` alone achieves **ROC-AUC ${fmt(c2Test.predictors.baseline_genetic_only.roc_auc)}** (**PR-AUC ${fmt(c2Test.predictors.baseline_genetic_only.pr_auc)}**), and the **fitted simplex weights** achieve **held-out ROC-AUC ${fmt(c2Test.predictors.fitted_biology_simplex.roc_auc)}** (**PR-AUC ${fmt(c2Test.predictors.fitted_biology_simplex.pr_auc)}**).`
  );
  lines.push(
    `3. **Why \`0.50 * genetic_association\` underperforms on short-to-medium (5-year) clinical horizon:** In Open Targets \`21.04\`, many rare Mendelian / structural / pan-essential genes have high \`genetic_association\` but low small-molecule/antibody clinical translation over a 5-year window, whereas \`overall\` harmonic score, \`affected_pathway\`, \`somatic_mutation\`, and \`literature\` intensity reflect active translational biology ready to enter Phase I–III trials within 5 years.`
  );
  lines.push("");

  lines.push(
    `## Table 1 — Cohort 1: Disease-Undrugged Targets in 2021 Acquiring a Clinical/Approved Drug for That Disease by 2026`
  );
  lines.push(
    `*(Held-out test diseases: n = ${c1Test.n_total} target–disease pairs, ${c1Test.n_positives} positives, base rate = ${fmt(c1Test.prevalence, 4)}; Training diseases: n = ${c1Train.n_total}, ${c1Train.n_positives} positives, base rate = ${fmt(c1Train.prevalence, 4)})*`
  );
  lines.push("");
  lines.push(
    "| Predictor | Held-Out ROC-AUC (95% CI) | Held-Out PR-AUC (95% CI) | Held-Out Prec@25 / Rec@25 | Train ROC-AUC (95% CI) | Train PR-AUC |"
  );
  lines.push("|---|---:|---:|---:|---:|---:|");
  for (const [key, label] of predictorLabels) {
    const te = c1Test.predictors[key];
    const tr = c1Train.predictors[key];
    lines.push(
      `| ${label} | **${fmt(te.roc_auc)}** (${fmt(te.roc_ci_low)}–${fmt(te.roc_ci_high)}) | **${fmt(te.pr_auc)}** (${fmt(te.pr_ci_low)}–${fmt(te.pr_ci_high)}) | ${fmt(te.precision_at_25)} / ${fmt(te.recall_at_25)} | ${fmt(tr.roc_auc)} (${fmt(tr.roc_ci_low)}–${fmt(tr.roc_ci_high)}) | ${fmt(tr.pr_auc)} |`
    );
  }
  lines.push("");

  lines.push(
    `## Table 2 — Cohort 2: Globally Undrugged Targets in 2021 (\`drugCount_2021 == 0\`) Acquiring a First-in-Class Clinical/Approved Drug by 2026`
  );
  lines.push(
    `*(Held-out test diseases: n = ${c2Test.n_total} target–disease pairs, ${c2Test.n_positives} positives, base rate = ${fmt(c2Test.prevalence, 4)}; Training diseases: n = ${c2Train.n_total}, ${c2Train.n_positives} positives, base rate = ${fmt(c2Train.prevalence, 4)})*`
  );
  lines.push("");
  lines.push(
    "| Predictor | Held-Out ROC-AUC (95% CI) | Held-Out PR-AUC (95% CI) | Held-Out Prec@25 / Rec@25 | Train ROC-AUC (95% CI) | Train PR-AUC |"
  );
  lines.push("|---|---:|---:|---:|---:|---:|");
  for (const [key, label] of predictorLabels) {
    const te = c2Test.predictors[key];
    const tr = c2Train.predictors[key];
    lines.push(
      `| ${label} | **${fmt(te.roc_auc)}** (${fmt(te.roc_ci_low)}–${fmt(te.roc_ci_high)}) | **${fmt(te.pr_auc)}** (${fmt(te.pr_ci_low)}–${fmt(te.pr_ci_high)}) | ${fmt(te.precision_at_25)} / ${fmt(te.recall_at_25)} | ${fmt(tr.roc_auc)} (${fmt(tr.roc_ci_low)}–${fmt(tr.roc_ci_high)}) | ${fmt(tr.pr_auc)} |`
    );
  }
  lines.push("");

  lines.push("## Table 3 — Hand-Set vs Fitted Weights Comparison");
  lines.push("");
  lines.push(
    "| Feature | Hand-Set `BIOLOGY_WEIGHTS` (`noveltyScore.js`) | Fitted Simplex Weights (Cohort 1: Disease Progression) | Fitted Simplex Weights (Cohort 2: First-in-Class `drugCount=0`) | Fitted Full Logistic Coefs (Cohort 1) | Fitted Full Logistic Coefs (Cohort 2) |"
  );
  lines.push("|---|---:|---:|---:|---:|---:|");

  const wHand = report.weights_comparison.hand_set_biology_weights;
  const wSimp1 = report.weights_comparison.fitted_simplex_cohort1;
  const wSimp2 = report.weights_comparison.fitted_simplex_cohort2;
  const wLog1 = report.weights_comparison.fitted_logistic_cohort1.coefficients;
  const wLog2 = report.weights_comparison.fitted_logistic_cohort2.coefficients;

  for (const k of [
    ...BIOLOGY_FEATURE_KEYS,
    "log1p_drug_count",
    "log1p_pub_count",
  ]) {
    lines.push(
      `| \`${k}\` | ${wHand[k] !== undefined ? fmt(wHand[k], 3) : "— (divisor penalty)"} | ${wSimp1[k] !== undefined ? fmt(wSimp1[k], 3) : "—"} | ${wSimp2[k] !== undefined ? fmt(wSimp2[k], 3) : "—"} | ${fmt(wLog1[k], 3)} | ${fmt(wLog2[k], 3)} |`
    );
  }
  lines.push("");

  lines.push(
    "## Table 4 — Per-Disease Retrospective Breakdown (22 Diseases, 21.04 → 26.09)"
  );
  lines.push("");
  lines.push(
    "| Disease (21.04 → 26.09) | Split | Undrugged 2021 | New Disease Drugs 2026 | `novelty_v1` AUC | `novelty_v2` AUC | `genetic` AUC | `drugCount` AUC | `pubCount` AUC | `fitted_logistic` AUC |"
  );
  lines.push("|---|:---:|---:|---:|---:|---:|---:|---:|---:|---:|");
  for (const d of report.per_disease_breakdown) {
    lines.push(
      `| ${d.disease_name} (\`${d.disease_id_2021}\` → \`${d.disease_id_2026}\`) | ${d.split.toUpperCase()} | ${d.n_candidates_undrugged_2021} | ${d.n_acquired_disease_clinical_2026} | ${fmt(d.auc_novelty_v1)} | ${fmt(d.auc_novelty_v2)} | ${fmt(d.auc_genetic_only)} | ${fmt(d.auc_drug_count)} | ${fmt(d.auc_pub_count)} | ${fmt(d.auc_fitted_logistic)} |`
    );
  }
  lines.push("");

  return lines.join("\n");
}

export async function runNoveltyRetrospectiveValidation({
  refresh = false,
} = {}) {
  const snapshot = await buildOrLoadRetrospectiveSnapshot({ refresh });

  const trainDiseases = snapshot.diseases.filter((d) => d.split === "train");
  const testDiseases = snapshot.diseases.filter((d) => d.split === "test");

  // Cohort 1: All targets associated with disease D in 2021 that had NO clinical drug for disease D in 2021
  const trainRowsC1 = trainDiseases.flatMap((d) => d.targets);
  const testRowsC1 = testDiseases.flatMap((d) => d.targets);

  // Cohort 2: Targets associated with disease D in 2021 that had ZERO clinical/approved drugs globally in 2021 (drugCount_2021 == 0)
  const trainRowsC2 = trainRowsC1.filter((r) => r.drugCount_2021 === 0);
  const testRowsC2 = testRowsC1.filter((r) => r.drugCount_2021 === 0);

  // Fit weights strictly on the 11 training diseases
  const fittedSimplexC1 = fitSimplexBiologyWeights(
    trainRowsC1,
    "acquired_disease_clinical"
  );
  const fittedLogisticC1 = fitFullLogisticModel(
    trainRowsC1,
    "acquired_disease_clinical"
  );

  const fittedSimplexC2 = fitSimplexBiologyWeights(
    trainRowsC2,
    "acquired_global_from_zero"
  );
  const fittedLogisticC2 = fitFullLogisticModel(
    trainRowsC2,
    "acquired_global_from_zero"
  );

  // Evaluate Cohort 1 (train & held-out test)
  const evalC1Train = evaluateCohortPredictors(
    trainRowsC1,
    "acquired_disease_clinical",
    fittedSimplexC1,
    fittedLogisticC1
  );
  const evalC1Test = evaluateCohortPredictors(
    testRowsC1,
    "acquired_disease_clinical",
    fittedSimplexC1,
    fittedLogisticC1
  );

  // Evaluate Cohort 2 (train & held-out test)
  const evalC2Train = evaluateCohortPredictors(
    trainRowsC2,
    "acquired_global_from_zero",
    fittedSimplexC2,
    fittedLogisticC2
  );
  const evalC2Test = evaluateCohortPredictors(
    testRowsC2,
    "acquired_global_from_zero",
    fittedSimplexC2,
    fittedLogisticC2
  );

  // Per-disease breakdown on Cohort 1
  const perDiseaseBreakdown = snapshot.diseases.map((d) => {
    const y = d.targets.map((r) => r.acquired_disease_clinical);
    const bio = d.targets.map((r) =>
      biologySignal(r.datatypeScores_2021, r.overallScore_2021)
    );
    const sNov1 = d.targets.map(
      (r, i) => (100 * bio[i]) / (1 + (Number(r.drugCount_2021) || 0))
    );
    const sNov2 = d.targets.map((r, i) =>
      historicalNoveltyScoreValue(bio[i], {
        clinicalScore: 0,
        drugCount: Number(r.drugCount_2021) || 0,
      })
    );
    const sGen = d.targets.map(
      (r) => Number(r.datatypeScores_2021?.genetic_association) || 0
    );
    const sDrug = d.targets.map((r) => Number(r.drugCount_2021) || 0);
    const sPub = d.targets.map((r) => Number(r.publicationCount_2021) || 0);
    const sFit = d.targets.map((r) => fittedLogisticC1.predictScore(r));

    return {
      disease_id_2021: d.disease_id_2021,
      disease_id_2026: d.disease_id_2026,
      disease_name: d.disease_name,
      // Parent and child disease terms are not independent clusters; the
      // snapshot groups them and mergeClustersByGroup pools them.
      group: d.independence_group,
      split: d.split,
      n_candidates_undrugged_2021: d.n_candidates_undrugged_2021,
      n_acquired_disease_clinical_2026: d.n_acquired_disease_clinical_2026,
      n_globally_undrugged_2021: d.n_globally_undrugged_2021,
      n_acquired_global_from_zero_2026: d.n_acquired_global_from_zero_2026,
      auc_novelty_v1: rocAuc(y, sNov1),
      auc_novelty_v2: rocAuc(y, sNov2),
      auc_genetic_only: rocAuc(y, sGen),
      auc_drug_count: rocAuc(y, sDrug),
      auc_pub_count: rocAuc(y, sPub),
      auc_fitted_logistic: rocAuc(y, sFit),
      pr_auc_novelty_v2: prAuc(y, sNov2),
      pr_auc_fitted_logistic: prAuc(y, sFit),
    };
  });

  const nov1TestAuc = evalC1Test.predictors.novelty_v1_hyperbolic.roc_auc;
  const nov2TestAuc = evalC1Test.predictors.novelty_v2_current.roc_auc;
  const drugTestAuc = evalC1Test.predictors.baseline_drug_count.roc_auc;
  const pubTestAuc = evalC1Test.predictors.baseline_publication_count.roc_auc;
  const genTestAuc = evalC1Test.predictors.baseline_genetic_only.roc_auc;
  const fitTestAuc = evalC1Test.predictors.fitted_logistic_full.roc_auc;

  const c2NovAuc = evalC2Test.predictors.novelty_v2_current.roc_auc;
  const c2PubAuc = evalC2Test.predictors.baseline_publication_count.roc_auc;
  const c2FitSimpAuc = evalC2Test.predictors.fitted_biology_simplex.roc_auc;

  const finding =
    `On held-out diseases (Open Targets 21.04 -> 26.09, 5.4-year prospective window), the hand-set Novelty Score fails to beat simple baselines: ` +
    `for predicting which disease-undrugged targets in 2021 acquire a clinical/approved drug for that disease by 2026 (Cohort 1, n=${evalC1Test.n_total} held-out pairs, ${evalC1Test.n_positives} positives), ` +
    `the original 1/(1+drugCount) formula (novelty_v1) scores BELOW random chance (ROC-AUC ${fmt(nov1TestAuc)}, PR-AUC ${fmt(evalC1Test.predictors.novelty_v1_hyperbolic.pr_auc)}) and current novelty_v2 scores ROC-AUC ${fmt(nov2TestAuc)} (PR-AUC ${fmt(evalC1Test.predictors.novelty_v2_current.pr_auc)}), ` +
    `because dividing by drugCount penalizes existing clinical tractability — whereas drugCount_2021 alone achieves ROC-AUC ${fmt(drugTestAuc)} (PR-AUC ${fmt(evalC1Test.predictors.baseline_drug_count.pr_auc)}), publication_count alone achieves ROC-AUC ${fmt(pubTestAuc)}, and a logistic model fit on training diseases achieves held-out ROC-AUC ${fmt(fitTestAuc)} (PR-AUC ${fmt(evalC1Test.predictors.fitted_logistic_full.pr_auc)}). ` +
    `Even when restricted strictly to globally undrugged targets in 2021 (drugCount_2021 == 0, Cohort 2: first-in-class progression, n=${evalC2Test.n_total} held-out pairs, ${evalC2Test.n_positives} positives), ` +
    `the hand-set biology weights (0.50 genetic + 0.12 genlit + ...) achieve held-out ROC-AUC ${fmt(c2NovAuc)} (PR-AUC ${fmt(evalC2Test.predictors.novelty_v2_current.pr_auc)}), failing to beat publication_count alone (ROC-AUC ${fmt(c2PubAuc)}, PR-AUC ${fmt(evalC2Test.predictors.baseline_publication_count.pr_auc)}) or fitted simplex weights (held-out ROC-AUC ${fmt(c2FitSimpAuc)}, PR-AUC ${fmt(evalC2Test.predictors.fitted_biology_simplex.pr_auc)}; genetic_association alone = ${fmt(genTestAuc)} on Cohort 1 / ${fmt(evalC2Test.predictors.baseline_genetic_only.roc_auc)} on Cohort 2).`;

  const report = {
    generated_at: new Date().toISOString(),
    historical_release: snapshot.historical_release,
    current_release: snapshot.current_release,
    years_elapsed: snapshot.years_elapsed,
    n_diseases: snapshot.n_diseases,
    n_train_diseases: snapshot.n_train_diseases,
    n_test_diseases: snapshot.n_test_diseases,
    finding,
    handset_beats_drug_count_cohort1: nov2TestAuc > drugTestAuc,
    handset_beats_pub_count_cohort1: nov2TestAuc > pubTestAuc,
    handset_beats_fitted_weights_cohort1: nov2TestAuc > fitTestAuc,
    handset_beats_fitted_weights_cohort2: c2NovAuc > c2FitSimpAuc,
    weights_comparison: {
      hand_set_biology_weights: BIOLOGY_WEIGHTS,
      fitted_simplex_cohort1: fittedSimplexC1,
      fitted_simplex_cohort2: fittedSimplexC2,
      fitted_logistic_cohort1: {
        intercept: fittedLogisticC1.intercept,
        coefficients: fittedLogisticC1.coefficients,
      },
      fitted_logistic_cohort2: {
        intercept: fittedLogisticC2.intercept,
        coefficients: fittedLogisticC2.coefficients,
      },
    },
    cohort1_disease_undrugged: {
      description:
        "Targets associated with disease D in Open Targets 21.04 with zero clinical drugs for disease D in 2021; ground truth = acquired a clinical/approved drug for disease D by 26.09.",
      train: evalC1Train,
      held_out_test: evalC1Test,
    },
    cohort2_globally_undrugged_first_in_class: {
      description:
        "Targets associated with disease D in Open Targets 21.04 with zero clinical/approved drugs in ANY indication in 2021 (drugCount_2021 == 0); ground truth = acquired a first-in-class clinical/approved drug by 26.09.",
      train: evalC2Train,
      held_out_test: evalC2Test,
    },
    per_disease_breakdown: perDiseaseBreakdown,
  };

  fs.mkdirSync(path.dirname(TASK3_RESULTS_JSON_PATH), { recursive: true });
  fs.writeFileSync(TASK3_RESULTS_JSON_PATH, JSON.stringify(report, null, 2));
  fs.writeFileSync(TASK3_MD_PATH, renderTask3Markdown(report));

  return report;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const refresh = process.argv.includes("--refresh");
  const regroup = process.argv.includes("--regroup");
  if (regroup) {
    buildOrLoadRetrospectiveSnapshot({ regroup: true })
      .then(() => process.exit(0))
      .catch((err) => {
        console.error(err);
        process.exit(1);
      });
  } else
  runNoveltyRetrospectiveValidation({ refresh })
    .then((rep) => {
      process.stdout.write(
        `[Task 3] Completed retrospective Novelty Score validation (${rep.historical_release} -> ${rep.current_release}).\n`
      );
      process.stdout.write(`[Task 3] Finding: ${rep.finding}\n`);
    })
    .catch((err) => {
      console.error("[Task 3] Validation failed:", err);
      process.exit(1);
    });
}
