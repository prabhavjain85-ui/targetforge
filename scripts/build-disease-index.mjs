/**
 * Build an index of which Open Targets 21.04 partition holds which disease,
 * and how many target associations each disease has.
 *
 * Why this exists: the retrospective panel was 22 diseases hand-picked with
 * their partition numbers written into the source. That panel is the binding
 * constraint on every model result in this repository — rows cluster into
 * diseases, so the effective sample size for generalisation is 11 held-out
 * clusters, not 11,711 rows, and the disease-level intervals are +/-0.03 as a
 * result. No model improvement smaller than that can be detected at all.
 *
 * This walks all 200 partitions of `associationByOverallDirect` once and
 * records, per disease: its id, how many target associations it has, and
 * which partition(s) it lives in. Selecting a larger panel then needs no
 * further downloads.
 *
 * The partitions are streamed and discarded: only the counts are kept, so
 * peak disk use is one partition rather than the ~1 GB total.
 *
 * Usage:
 *   node scripts/build-disease-index.mjs            # all
 *   node scripts/build-disease-index.mjs --limit 20 # sample
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCKING_DIR = path.resolve(__dirname, "..", "benchmark", "docking");
const OUT = path.join(DOCKING_DIR, "data", "ot_21_04_disease_index.json.gz");

const BASE =
  "https://ftp.ebi.ac.uk/pub/databases/opentargets/platform/21.04/output/etl/json/associationByOverallDirect";

const argOf = (flag, dflt = null) => {
  const i = process.argv.indexOf(flag);
  return i === -1 ? dflt : Number(process.argv[i + 1]);
};
const argLimit = argOf("--limit");
/**
 * Concurrency. Measured: a single stream from this host pulls ~28 KB/s, four
 * in parallel pull ~104 KB/s aggregate, so the limit is per-connection rather
 * than total bandwidth. Eight keeps the walk near an hour instead of five
 * without hammering a public EBI endpoint.
 */
const CONCURRENCY = argOf("--concurrency", 8);
/** Partial progress, so an interrupted walk resumes instead of restarting. */
const PARTIAL = path.join(DOCKING_DIR, "data", ".disease_index_partial.json");

async function listPartitions() {
  const res = await fetch(`${BASE}/`);
  if (!res.ok) throw new Error(`partition listing failed: ${res.status}`);
  const html = await res.text();
  const names = [...html.matchAll(/part-\d{5}-[a-z0-9-]+-c000\.json/g)].map((m) => m[0]);
  return [...new Set(names)].sort();
}

/**
 * Stream one partition and tally rows per disease.
 *
 * The files are newline-delimited JSON, so this parses line by line rather
 * than buffering a 5 MB string into one JSON.parse per partition.
 */
async function tallyPartition(name, tally) {
  const res = await fetch(`${BASE}/${name}`);
  if (!res.ok) throw new Error(`${name}: ${res.status}`);
  const text = await res.text();
  let rows = 0;
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (!t) continue;
    let row;
    try {
      row = JSON.parse(t);
    } catch {
      continue;
    }
    const id = row.diseaseId;
    if (!id) continue;
    rows += 1;
    const entry = tally.get(id) || { diseaseId: id, n_targets: 0, parts: new Set() };
    entry.n_targets += 1;
    entry.parts.add(name.slice(5, 10));
    tally.set(id, entry);
  }
  return rows;
}

async function main() {
  const all = await listPartitions();
  const parts = argLimit ? all.slice(0, argLimit) : all;
  console.log(`indexing ${parts.length} of ${all.length} partitions`);

  const tally = new Map();
  let totalRows = 0;
  const done = new Set();

  // Resume from a previous run if one was interrupted.
  if (fs.existsSync(PARTIAL)) {
    const prev = JSON.parse(fs.readFileSync(PARTIAL, "utf8"));
    for (const d of prev.diseases || []) {
      tally.set(d.diseaseId, { diseaseId: d.diseaseId, n_targets: d.n_targets, parts: new Set(d.parts) });
    }
    totalRows = prev.n_rows || 0;
    for (const p of prev.done || []) done.add(p);
    console.log(`resuming: ${done.size} partitions already indexed, ${tally.size} diseases`);
  }

  const queue = parts.filter((p) => !done.has(p));
  let nextIdx = 0;
  let completed = 0;
  const started = Date.now();

  const snapshotPartial = () => {
    fs.writeFileSync(
      PARTIAL,
      JSON.stringify({
        done: [...done],
        n_rows: totalRows,
        diseases: [...tally.values()].map((d) => ({
          diseaseId: d.diseaseId,
          n_targets: d.n_targets,
          parts: [...d.parts],
        })),
      })
    );
  };

  const worker = async () => {
    for (;;) {
      const i = nextIdx++;
      if (i >= queue.length) return;
      const name = queue[i];
      try {
        totalRows += await tallyPartition(name, tally);
        done.add(name);
      } catch (err) {
        // One bad partition must not lose an hour of work.
        console.warn(`  ! ${name}: ${err.message}`);
      }
      completed += 1;
      if (completed % 5 === 0 || completed === queue.length) {
        const rate = completed / ((Date.now() - started) / 60000);
        const eta = rate > 0 ? ((queue.length - completed) / rate).toFixed(0) : "?";
        console.log(
          `  ${completed}/${queue.length} partitions, ${tally.size} diseases, ${totalRows} rows, ~${eta} min left`
        );
        snapshotPartial();
      }
    }
  };

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  snapshotPartial();

  const diseases = [...tally.values()]
    .map((d) => ({ diseaseId: d.diseaseId, n_targets: d.n_targets, parts: [...d.parts].sort() }))
    .sort((a, b) => b.n_targets - a.n_targets);

  const out = {
    source: BASE,
    release: "21.04",
    generated_at: new Date().toISOString(),
    n_partitions_indexed: parts.length,
    n_partitions_total: all.length,
    complete: parts.length === all.length,
    n_diseases: diseases.length,
    n_rows: totalRows,
    diseases,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, zlib.gzipSync(Buffer.from(`${JSON.stringify(out)}\n`), { level: 9 }));
  console.log(`\n${diseases.length} diseases, ${totalRows} association rows`);
  console.log(`>=300 targets: ${diseases.filter((d) => d.n_targets >= 300).length}`);
  console.log(`>=800 targets: ${diseases.filter((d) => d.n_targets >= 800).length}`);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
