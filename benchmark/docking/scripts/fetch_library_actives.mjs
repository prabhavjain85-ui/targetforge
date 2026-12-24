#!/usr/bin/env node
/**
 * Every clinical-library compound that ChEMBL records as potent against each
 * screened target.
 *
 * WHY THIS EXISTS
 *
 * Task 19 defined positives from the extended actives pool, which caps at the
 * 160 most potent ligands per target. Every one of its 56 targets is capped:
 * the median target has 2,628 recorded actives and the worst has 22,422. So
 * roughly 2,400 compounds per target that ChEMBL records as active were sitting
 * in Task 19's NEGATIVE set, which is not a rounding error.
 *
 * This fetches the complete active set per target - molecule ids only, which is
 * 40 bytes a record - and keeps the intersection with the clinical library. The
 * intersection is small; the point is that it is complete.
 *
 * WHAT THIS DOES AND DOES NOT FIX
 *
 * It removes KNOWN actives from the negative set. It does not turn the negatives
 * into measured inactives: a library compound with no ChEMBL record against a
 * target may simply never have been tested. Restricting negatives to compounds
 * measured and found weak was tried and is not viable here - the clinical
 * library contains a mean of 3.6 such compounds per target, several targets have
 * none, and a per-target AUC over 8 positives and 3 negatives would be noise.
 * That limit is reported rather than worked around.
 *
 * Usage:
 *   node benchmark/docking/scripts/fetch_library_actives.mjs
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
const OUT = path.join(DOCKING_DIR, "data", "library_actives_complete.json.gz");
const PROGRESS = path.join(DOCKING_DIR, "data", ".library_actives_partial.json");

const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data/activity.json";
const PCHEMBL_MIN = 6;
const PAGE = 1000;
/** A target with more actives than this is fetched to this depth and flagged. */
const MAX_PAGES = 40;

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
  process.stderr.write(`[libactives] library: ${libIds.size} ChEMBL ids\n`);

  const resume = JSON.parse(fs.readFileSync(PACK_RESUME, "utf8"));
  const byGene = new Map(
    Object.entries(resume)
      .filter(([, v]) => v && v.target_chembl_id)
      .map(([g, v]) => [g.toUpperCase(), v.target_chembl_id])
  );
  const task19 = JSON.parse(fs.readFileSync(TASK19, "utf8"));
  const wanted = task19.per_target
    .map((t) => ({ symbol: t.gene_symbol, targetId: byGene.get(t.gene_symbol) }))
    .filter((t) => t.targetId);
  process.stderr.write(`[libactives] ${wanted.length} screened targets to complete\n`);

  let done = {};
  if (fs.existsSync(PROGRESS)) {
    try {
      done = JSON.parse(fs.readFileSync(PROGRESS, "utf8"));
    } catch {
      done = {};
    }
  }

  let n = 0;
  for (const { symbol, targetId } of wanted) {
    if (done[symbol]) continue;
    try {
      const hits = new Set();
      let total = null;
      let truncated = false;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const j = await getJson(
          `${CHEMBL}?target_chembl_id=${encodeURIComponent(targetId)}` +
            `&pchembl_value__gte=${PCHEMBL_MIN}&pchembl_value__isnull=false` +
            `&only=molecule_chembl_id&limit=${PAGE}&offset=${page * PAGE}`
        );
        const rows = j?.activities || [];
        if (total === null) total = j?.page_meta?.total_count ?? null;
        for (const a of rows) {
          const id = String(a?.molecule_chembl_id || "").toUpperCase();
          if (id && libIds.has(id)) hits.add(id);
        }
        if (rows.length < PAGE) break;
        if (page === MAX_PAGES - 1) truncated = true;
        await sleep(120);
      }
      done[symbol] = {
        target_chembl_id: targetId,
        total_activities: total,
        truncated_at_pages: truncated ? MAX_PAGES : null,
        library_actives: [...hits],
      };
      n += 1;
      process.stderr.write(
        `[libactives] ${symbol.padEnd(10)} ${String(hits.size).padStart(4)} library actives ` +
          `(of ${total ?? "?"} activity records)${truncated ? " TRUNCATED" : ""}\n`
      );
    } catch (err) {
      done[symbol] = { error: String(err.message || err).slice(0, 200) };
      process.stderr.write(`[libactives] ! ${symbol}: ${String(err.message || err).slice(0, 110)}\n`);
    }
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
  }

  const pool = {};
  let total = 0;
  let truncatedTargets = 0;
  for (const [symbol, v] of Object.entries(done)) {
    if (!v || !Array.isArray(v.library_actives)) continue;
    pool[symbol] = v.library_actives;
    total += v.library_actives.length;
    if (v.truncated_at_pages) truncatedTargets += 1;
  }
  if (!Object.keys(pool).length) throw new Error("refusing to write an empty pool");

  fs.writeFileSync(
    OUT,
    zlib.gzipSync(
      Buffer.from(
        JSON.stringify({
          description:
            "Every clinical-library compound ChEMBL records at pChEMBL >= " +
            PCHEMBL_MIN +
            " against each screened target, from a complete paginated scan rather than " +
            "the 160-deep extended pool. Used to stop Task 19 counting known actives as " +
            "negatives.",
          generated_at: new Date().toISOString(),
          generator: "benchmark/docking/scripts/fetch_library_actives.mjs",
          pchembl_min: PCHEMBL_MIN,
          max_pages_per_target: MAX_PAGES,
          n_targets: Object.keys(pool).length,
          n_targets_truncated: truncatedTargets,
          total_library_actives: total,
          caveat:
            "Removes KNOWN actives from the negative set. Does not make the negatives " +
            "measured inactives: a library compound with no record against a target may " +
            "never have been tested.",
          pool,
        })
      ),
      { level: 9 }
    )
  );
  process.stderr.write(
    `[libactives] wrote ${path.relative(ROOT, OUT)} — ${Object.keys(pool).length} targets, ` +
      `${total} library actives, ${truncatedTargets} truncated\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[libactives] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
