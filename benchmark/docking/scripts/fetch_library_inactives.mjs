#!/usr/bin/env node
/**
 * Clinical-library compounds MEASURED AND FOUND INACTIVE against each screened
 * target.
 *
 * WHY THE EARLIER ATTEMPT FAILED, AND WHAT CHANGED
 *
 * Task 19's negatives were "every library compound with no recorded potent
 * activity", which silently includes compounds nobody ever tested. The obvious
 * fix - negatives restricted to measured weak binders - collapsed: the weak
 * binder pool gave a mean of 3.6 library compounds per target, several targets
 * having none.
 *
 * That pool was thin because of how it was queried, not because the data is
 * absent. Every weak-binder fetch in this repository required
 * pchembl_value__isnull=false, and a pChEMBL value only exists for a measurement
 * with a definite numeric result. The inactives are recorded differently:
 *
 *   activity_comment = "Not Active"      a qualitative inactive call
 *   standard_relation = ">"              e.g. IC50 > 10 uM, tested and not
 *                                        active at the concentration used
 *
 * Both were being filtered out. Querying them instead turns 3.6 library
 * compounds per target into hundreds: 254 for EGFR, 1,017 for DRD2, 27 for CA2
 * on a first probe.
 *
 * WHAT THIS MAKES POSSIBLE
 *
 * A negative set of compounds that were put in front of the target and did not
 * bind. That is a materially harder test than "no record exists", and the scores
 * should be expected to FALL.
 *
 * Usage:
 *   node benchmark/docking/scripts/fetch_library_inactives.mjs
 */

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");
const ROOT = path.resolve(__dirname, "../../..");

const LIBRARY = path.join(ROOT, "server", "data", "clinicalLibrary.json");
const PACK_RESUME = path.join(DOCKING_DIR, "data", ".reference_ligands_partial.json");
const TASK19 = path.join(DOCKING_DIR, "results", "task19_clinical_library_screen.json");
const ACTIVES = path.join(DOCKING_DIR, "data", "library_actives_complete.json.gz");
const OUT = path.join(DOCKING_DIR, "data", "library_inactives_measured.json.gz");
const PROGRESS = path.join(DOCKING_DIR, "data", ".library_inactives_partial.json");

const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data/activity.json";
const PAGE = 1000;
const MAX_PAGES = 25;

/**
 * A ">" relation only means inactive if the bound is high enough to matter.
 * 10 uM is the usual cut for "not active at the concentration tested"; below it
 * a ">" can still describe a moderately active compound.
 */
const MIN_INACTIVE_NM = 10000;

/** The two ways ChEMBL records an inactive measurement. */
const QUERIES = [
  { id: "activity_comment_not_active", qs: "activity_comment__iexact=Not%20Active" },
  {
    id: "relation_greater_than_10uM",
    qs: `standard_relation=%3E&standard_value__gte=${MIN_INACTIVE_NM}`,
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempts = 4) {
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        ["-sS", "--max-time", "120", "-H", "Accept: application/json", "-w", "\n%{http_code}", url],
        { maxBuffer: 256 * 1024 * 1024, timeout: 140000 }
      );
      const cut = stdout.lastIndexOf("\n");
      const status = Number(stdout.slice(cut + 1).trim());
      if (status === 404 || status === 204) return null;
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status}`);
      }
      const body = stdout.slice(0, cut).trim();
      if (!body) throw new Error(`HTTP ${status} with an empty body`);
      return JSON.parse(body);
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await sleep(1500 * (i + 1));
    }
  }
  throw new Error(lastErr ? lastErr.message : "unknown");
}

async function main() {
  const libRaw = JSON.parse(fs.readFileSync(LIBRARY, "utf8"));
  const library = Array.isArray(libRaw)
    ? libRaw
    : Object.values(libRaw).find((v) => Array.isArray(v));
  const libIds = new Set(
    library.map((r) => String(r.chemblId || r.id || "").toUpperCase()).filter(Boolean)
  );

  const resume = JSON.parse(fs.readFileSync(PACK_RESUME, "utf8"));
  const byGene = new Map(
    Object.entries(resume)
      .filter(([, v]) => v && v.target_chembl_id)
      .map(([g, v]) => [g.toUpperCase(), v.target_chembl_id])
  );
  const task19 = JSON.parse(fs.readFileSync(TASK19, "utf8"));
  const activePool = fs.existsSync(ACTIVES)
    ? JSON.parse(zlib.gunzipSync(fs.readFileSync(ACTIVES)).toString("utf8")).pool || {}
    : {};

  const wanted = task19.per_target
    .map((t) => ({ symbol: t.gene_symbol, targetId: byGene.get(t.gene_symbol) }))
    .filter((t) => t.targetId);
  process.stderr.write(`[inactives] ${wanted.length} targets, library ${libIds.size} ids\n`);

  let done = {};
  if (fs.existsSync(PROGRESS)) {
    try {
      done = JSON.parse(fs.readFileSync(PROGRESS, "utf8"));
    } catch {
      done = {};
    }
  }

  for (const { symbol, targetId } of wanted) {
    if (done[symbol]) continue;
    try {
      const hits = new Set();
      const bySource = {};
      for (const q of QUERIES) {
        const before = hits.size;
        for (let page = 0; page < MAX_PAGES; page += 1) {
          const j = await getJson(
            `${CHEMBL}?target_chembl_id=${encodeURIComponent(targetId)}&${q.qs}` +
              `&only=molecule_chembl_id&limit=${PAGE}&offset=${page * PAGE}`
          );
          const rows = j?.activities || [];
          for (const a of rows) {
            const id = String(a?.molecule_chembl_id || "").toUpperCase();
            if (id && libIds.has(id)) hits.add(id);
          }
          if (rows.length < PAGE) break;
          await sleep(120);
        }
        bySource[q.id] = hits.size - before;
      }

      // A compound recorded BOTH potent and inactive against the same target is a
      // measurement disagreement, not a negative. Excluded rather than assigned.
      const actives = new Set((activePool[symbol] || []).map((x) => String(x).toUpperCase()));
      const contradictory = [...hits].filter((id) => actives.has(id));
      for (const id of contradictory) hits.delete(id);

      done[symbol] = {
        target_chembl_id: targetId,
        by_source: bySource,
        excluded_as_also_potent: contradictory.length,
        library_inactives: [...hits],
      };
      process.stderr.write(
        `[inactives] ${symbol.padEnd(10)} ${String(hits.size).padStart(5)} measured inactive ` +
          `(${contradictory.length} dropped as also potent)\n`
      );
    } catch (err) {
      done[symbol] = { error: String(err.message || err).slice(0, 200) };
      process.stderr.write(`[inactives] ! ${symbol}: ${String(err.message || err).slice(0, 110)}\n`);
    }
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
  }

  const pool = {};
  let total = 0;
  let contradictions = 0;
  for (const [symbol, v] of Object.entries(done)) {
    if (!v || !Array.isArray(v.library_inactives)) continue;
    pool[symbol] = v.library_inactives;
    total += v.library_inactives.length;
    contradictions += v.excluded_as_also_potent || 0;
  }
  if (!Object.keys(pool).length) throw new Error("refusing to write an empty pool");

  fs.writeFileSync(
    OUT,
    zlib.gzipSync(
      Buffer.from(
        JSON.stringify({
          description:
            "Clinical-library compounds ChEMBL records as MEASURED INACTIVE against each " +
            'screened target: activity_comment "Not Active", or a ">" relation at or above ' +
            MIN_INACTIVE_NM +
            " nM. These are compounds put in front of the target that did not bind, as " +
            'distinct from compounds with no record, which earlier runs treated as negatives.',
          generated_at: new Date().toISOString(),
          generator: "benchmark/docking/scripts/fetch_library_inactives.mjs",
          min_inactive_nm: MIN_INACTIVE_NM,
          queries: QUERIES.map((q) => q.id),
          n_targets: Object.keys(pool).length,
          total_library_inactives: total,
          excluded_as_also_potent: contradictions,
          caveat:
            "An inactive call is assay-specific. A compound inactive in one assay may bind " +
            "under other conditions, and a qualitative 'Not Active' carries no threshold. " +
            "This is a far harder negative set than 'no record exists', not a perfect one.",
          pool,
        })
      ),
      { level: 9 }
    )
  );
  process.stderr.write(
    `[inactives] wrote ${path.relative(ROOT, OUT)} — ${Object.keys(pool).length} targets, ` +
      `${total} measured inactives, ${contradictions} contradictions dropped\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[inactives] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
