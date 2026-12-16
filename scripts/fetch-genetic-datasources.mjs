#!/usr/bin/env node
/**
 * Fetch per-datasource genetic evidence for the panel diseases (Task 14).
 *
 * `associationByDatasourceDirect` is 200 partitions of about 4.6 MB, roughly
 * 930 MB in all. Only the panel's 300 diseases and the ten genetic datasources
 * named in TASK14_PRESPEC.md are wanted, which is a small fraction of that, so
 * each partition is filtered as it arrives and the raw bytes are discarded.
 * The derived asset is committed; nothing 930 MB goes near the repository.
 *
 * Resumable, and it counts failures out loud rather than carrying on with a
 * short file - the same discipline as scripts/fetch-panel-rows.mjs, which was
 * written after an index silently claimed 80 partitions when it had 78.
 *
 * Usage: node scripts/fetch-genetic-datasources.mjs
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import https from "https";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const BASE =
  "https://ftp.ebi.ac.uk/pub/databases/opentargets/platform/21.04/output/etl/json/associationByDatasourceDirect";
const PANEL = path.join(repoRoot, "benchmark/docking/data/disease_panel.json");
const OUT = path.join(repoRoot, "benchmark/docking/data/ot_21_04_genetic_datasources.json.gz");
const PROGRESS = path.join(repoRoot, "benchmark/docking/data/.genetic_ds_partial.json");

/** From TASK14_PRESPEC.md. Not extended after seeing results. */
const GENETIC_DATASOURCES = new Set([
  "ot_genetics_portal",
  "eva",
  "eva_somatic",
  "gene_burden",
  "genomics_england",
  "gene2phenotype",
  "clingen",
  "orphanet",
  "uniprot_literature",
  "uniprot_variants",
]);

const N_PARTITIONS = 200;
const SUFFIX = "-1ce978b1-227e-4639-ae0d-b319cfc1af93-c000.json";
const partName = (i) => `part-${String(i).padStart(5, "0")}${SUFFIX}`;

function get(url, attempt = 1) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { timeout: 180000 }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        reject(new Error(`HTTP ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve(Buffer.concat(chunks)));
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
  }).catch(async (err) => {
    // Retry transient failures. A build died on `socket hang up` four lines in
    // once and discarded 25 minutes of work.
    // "aborted", and an empty message, are what a dropped connection to the
    // EBI FTP actually reports. Nine partitions failed on exactly those in the
    // first run, because neither was in this pattern.
    const msg = String(err.message || "").trim();
    const transient =
      msg === "" ||
      /timeout|aborted|socket hang up|ECONNRESET|EAI_AGAIN|ETIMEDOUT|HTTP (5\d\d|429)/i.test(msg);
    if (!transient || attempt >= 5) throw err;
    await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
    return get(url, attempt + 1);
  });
}

async function main() {
  const panel = JSON.parse(fs.readFileSync(PANEL, "utf8"));
  const wanted = new Set(
    // disease_panel.json spells the id as uid=197609(Prabhav) gid=197121 groups=197121; the snapshot spells it
    // disease_id_2021. Both accepted so this does not break on either.
    (panel.diseases || panel).map((d) =>
      typeof d === "string" ? d : d.id || d.disease_id_2021 || d.disease_id
    )
  );
  wanted.delete(undefined);
  if (wanted.size === 0) throw new Error("no panel disease ids read");
  process.stderr.write(`[genetic-ds] ${wanted.size} panel diseases, 10 genetic datasources\n`);

  /** diseaseId -> targetId -> datasourceId -> [harmonicScore, evidenceCount] */
  const kept = fs.existsSync(PROGRESS)
    ? JSON.parse(fs.readFileSync(PROGRESS, "utf8"))
    : { rows: {}, done: [], seenDatasources: {} };
  const done = new Set(kept.done);

  let failures = 0;
  for (let i = 0; i < N_PARTITIONS; i += 1) {
    if (done.has(i)) continue;
    let buf;
    try {
      buf = await get(`${BASE}/${partName(i)}`);
    } catch (err) {
      failures += 1;
      process.stderr.write(`[genetic-ds] partition ${i} FAILED: ${err.message}\n`);
      continue;
    }
    let keptHere = 0;
    for (const line of buf.toString("utf8").split("\n")) {
      if (!line) continue;
      let r;
      try {
        r = JSON.parse(line);
      } catch {
        continue;
      }
      kept.seenDatasources[r.datasourceId] = (kept.seenDatasources[r.datasourceId] || 0) + 1;
      if (!wanted.has(r.diseaseId)) continue;
      if (!GENETIC_DATASOURCES.has(r.datasourceId)) continue;
      const byDisease = (kept.rows[r.diseaseId] ||= {});
      const byTarget = (byDisease[r.targetId] ||= {});
      byTarget[r.datasourceId] = [
        Number(r.datasourceHarmonicScore) || 0,
        Number(r.datasourceEvidenceCount) || 0,
      ];
      keptHere += 1;
    }
    done.add(i);
    kept.done = [...done];
    // Always persisted. Flushing only when a partition kept rows meant a
    // completed-but-empty one was re-fetched on resume: the first run finished
    // 191 partitions and recorded 173.
    fs.writeFileSync(PROGRESS, JSON.stringify(kept));
    if (i % 20 === 0 || keptHere > 0) {
      process.stderr.write(
        `[genetic-ds] partition ${i}: kept ${keptHere} rows (${done.size}/${N_PARTITIONS} done)\n`
      );
    }
  }

  if (failures > 0) {
    throw new Error(
      `${failures} partitions failed. Re-run to resume; do not build the asset from a short fetch - ` +
        "silently losing one is how the disease index came to claim 80 partitions when it had 78."
    );
  }

  const nDiseases = Object.keys(kept.rows).length;
  let nPairs = 0;
  for (const d of Object.values(kept.rows)) nPairs += Object.keys(d).length;

  const asset = {
    schemaVersion: 1,
    id: "ot-21-04-genetic-datasources",
    description:
      "Per-datasource genetic evidence from Open Targets 21.04 associationByDatasourceDirect, " +
      "restricted to the Task 14 panel diseases and the ten genetic datasources named in " +
      "TASK14_PRESPEC.md. Values are [datasourceHarmonicScore, datasourceEvidenceCount].",
    provenance: {
      source: `${BASE}/`,
      release: "21.04 (2021-05-05)",
      partitions: N_PARTITIONS,
      generator: "scripts/fetch-genetic-datasources.mjs",
      generatedAt: new Date().toISOString(),
      prespec: "benchmark/docking/TASK14_PRESPEC.md",
    },
    datasources: [...GENETIC_DATASOURCES],
    /** Every datasource seen in the release, so an absent one is visible. */
    datasourcesSeenInRelease: Object.fromEntries(
      Object.entries(kept.seenDatasources).sort((a, b) => b[1] - a[1])
    ),
    counts: { n_diseases: nDiseases, n_disease_target_pairs: nPairs },
    rows: kept.rows,
  };

  fs.writeFileSync(OUT, zlib.gzipSync(Buffer.from(JSON.stringify(asset), "utf8"), { level: 9 }));
  process.stderr.write(
    `[genetic-ds] wrote ${path.relative(repoRoot, OUT)} — ${nDiseases} diseases, ${nPairs} pairs, ` +
      `${(fs.statSync(OUT).size / 1e6).toFixed(1)} MB\n`
  );
  for (const ds of GENETIC_DATASOURCES) {
    if (!kept.seenDatasources[ds]) {
      process.stderr.write(`[genetic-ds] NOTE: "${ds}" is absent from the 21.04 release\n`);
    }
  }
}

main();
