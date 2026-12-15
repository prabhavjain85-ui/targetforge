/**
 * Cache the Open Targets 21.04 association rows needed to build a disease
 * panel of any size, so that choosing the panel costs nothing.
 *
 * Why this is a separate stage. Each `associationByOverallDirect` partition is
 * 10.4 MB and this host pulls them at tens of KB/s, so a partition takes
 * minutes. The partitions are keyed by disease id, so a panel of 300 diseases
 * drawn from across the index touches nearly every partition anyway: there is
 * no version of "download only what the panel needs" that is meaningfully
 * cheaper than downloading the lot. Doing it once and keeping the rows means a
 * later change to the selection rule is a second of local work rather than
 * another multi-hour download — which matters, because the selection rule is
 * exactly the thing most likely to need revising.
 *
 * What is kept: every row for every disease the committed index records with
 * at least MIN_TARGETS associations, plus every disease of the previously
 * published panel, so its figures stay reproducible even for diseases below
 * the threshold.
 *
 * The cache is one gzipped file per partition under a gitignored directory.
 * Per-partition files mean an interrupted run resumes at partition
 * granularity and a corrupt file costs one partition, not the run.
 *
 * Usage:
 *   node scripts/fetch-panel-rows.mjs                  # all indexed partitions
 *   node scripts/fetch-panel-rows.mjs --parts 00010,00066
 *   node scripts/fetch-panel-rows.mjs --concurrency 8
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCKING_DIR = path.resolve(__dirname, "..", "benchmark", "docking");
const INDEX = path.join(DOCKING_DIR, "data", "ot_21_04_disease_index.json.gz");
const CACHE_DIR = path.join(DOCKING_DIR, "data", ".panel_rows_cache");

const BASE =
  "https://ftp.ebi.ac.uk/pub/databases/opentargets/platform/21.04/output/etl/json/associationByOverallDirect";

/**
 * The floor on associations per disease. A disease contributes one cluster to
 * the disease-level bootstrap, and a cluster of a few dozen rows carries
 * almost no information about ranking while still counting as a cluster, which
 * would widen every interval for nothing. 300 is where the index's own
 * distribution turns over: the median disease has 211 associations, so this
 * keeps a little under half of them.
 */
const MIN_TARGETS = 300;

const flag = (name, dflt = null) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? dflt : process.argv[i + 1];
};
const CONCURRENCY = Number(flag("--concurrency", "8"));

/** The 22 diseases of the published panel, kept whatever their size. */
const PUBLISHED_PANEL_IDS = [
  "EFO_0000199", "EFO_0000222", "EFO_0000231", "EFO_0000253", "EFO_0000272",
  "EFO_0000294", "EFO_0000304", "EFO_0000308", "EFO_0000309", "EFO_0000313",
  "EFO_0000318", "EFO_0000341", "EFO_0000373", "EFO_0000389", "EFO_0000401",
  "EFO_0000519", "EFO_0000545", "EFO_0000588", "EFO_0000640", "EFO_0000702",
  "EFO_0000764", "EFO_0001378",
];

function readIndex() {
  const raw = zlib.gunzipSync(fs.readFileSync(INDEX)).toString("utf8");
  return JSON.parse(raw);
}

async function listPartitions() {
  const res = await fetch(`${BASE}/`);
  if (!res.ok) throw new Error(`partition listing failed: ${res.status}`);
  const html = await res.text();
  return [
    ...new Set(
      [...html.matchAll(/part-\d{5}-[a-z0-9-]+-c000\.json/g)].map((m) => m[0])
    ),
  ].sort();
}

async function fetchPartition(name, keepIds) {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const text = await res.text();
  const kept = [];
  let seen = 0;
  const diseasesSeen = new Set();
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    let row;
    try {
      row = JSON.parse(t);
    } catch {
      continue;
    }
    if (!row.diseaseId) continue;
    seen += 1;
    diseasesSeen.add(row.diseaseId);
    if (keepIds.has(row.diseaseId)) kept.push(row);
  }
  return { kept, seen, nDiseases: diseasesSeen.size, bytes: text.length };
}

async function main() {
  const index = readIndex();
  const keepIds = new Set(PUBLISHED_PANEL_IDS);
  for (const d of index.diseases) {
    if (d.n_targets >= MIN_TARGETS) keepIds.add(d.diseaseId);
  }
  console.log(
    `keeping rows for ${keepIds.size} diseases ` +
      `(>=${MIN_TARGETS} associations, plus the published 22)`
  );

  const all = await listPartitions();
  const wanted = flag("--parts");
  // The index covered partitions 00000-00079 and two of those failed, so the
  // default is that same range: the diseases to select from are the ones the
  // index knows about. Partitions beyond it hold diseases this panel cannot
  // consider, which is a stated limit of the panel, not something to paper
  // over by fetching a different set than was indexed.
  const indexedRange = all.filter((n) => Number(n.slice(5, 10)) < 80);
  const parts = wanted
    ? all.filter((n) => wanted.split(",").includes(n.slice(5, 10)))
    : indexedRange;

  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const todo = parts.filter(
    (n) => !fs.existsSync(path.join(CACHE_DIR, `${n.slice(5, 10)}.json.gz`))
  );
  console.log(
    `${parts.length} partitions in scope, ` +
      `${parts.length - todo.length} already cached, ${todo.length} to fetch`
  );
  if (!todo.length) return;

  let next = 0;
  let done = 0;
  let bytes = 0;
  const started = Date.now();

  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= todo.length) return;
      const name = todo[i];
      const part = name.slice(5, 10);
      try {
        const r = await fetchPartition(name, keepIds);
        fs.writeFileSync(
          path.join(CACHE_DIR, `${part}.json.gz`),
          zlib.gzipSync(
            Buffer.from(
              JSON.stringify({
                part,
                partition_file: name,
                fetched_at: new Date().toISOString(),
                n_rows_in_partition: r.seen,
                n_diseases_in_partition: r.nDiseases,
                n_rows_kept: r.kept.length,
                rows: r.kept,
              })
            ),
            { level: 9 }
          )
        );
        bytes += r.bytes;
      } catch (err) {
        // A failed partition leaves no cache file, so a rerun retries it.
        // Silently losing one is how the index came to claim 80 partitions
        // when it had 78, so this counts them out loud at the end.
        console.warn(`  ! ${part}: ${err.message}`);
      }
      done += 1;
      const mins = (Date.now() - started) / 60000;
      console.log(
        `  ${done}/${todo.length} partitions, ` +
          `${(bytes / 1048576).toFixed(0)} MB read, ` +
          `${(bytes / 1024 / (mins * 60)).toFixed(0)} KB/s, ` +
          `~${done > 0 ? (((todo.length - done) * mins) / done).toFixed(0) : "?"} min left`
      );
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, todo.length) }, worker)
  );

  const cached = fs.readdirSync(CACHE_DIR).filter((f) => f.endsWith(".json.gz"));
  const missing = parts
    .map((n) => n.slice(5, 10))
    .filter((p) => !cached.includes(`${p}.json.gz`));
  console.log(`\n${cached.length} partitions cached in ${CACHE_DIR}`);
  if (missing.length) {
    console.log(`MISSING ${missing.length}: ${missing.join(",")}`);
    console.log(`rerun with --parts ${missing.join(",")}`);
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
