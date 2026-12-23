#!/usr/bin/env node
/**
 * Extended potent actives for every reference-pack target that also has
 * measured weak binders, so the clinical-library screen can cover the whole
 * batch instead of 16 targets.
 *
 * WHY
 *
 * Task 19 identifies a library compound as a positive when ChEMBL records it as
 * potent against the target. The shipped reference pack caps at the 40 most
 * potent ligands, which is the right size for fusion references and far too
 * small for finding library hits: CA12 turns up 7 library positives against
 * that pack and 14 against the 160-deep pool the benchmark panel used. Only 20
 * of 207 eligible targets clear five positives on the pack alone.
 *
 * This fetches up to 160 per target, matching the depth of the pool behind the
 * benchmark panel, for the targets that already have negatives on file.
 *
 * It is evaluation data: it stays in benchmark/docking/data and is never served.
 *
 * Usage:
 *   node benchmark/docking/scripts/fetch_pack_actives_extended.mjs
 */

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { computeRdkitDescriptors } from "./evaluate_rankers.mjs";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");
const ROOT = path.resolve(__dirname, "../../..");

const PACK_RESUME = path.join(DOCKING_DIR, "data", ".reference_ligands_partial.json");
const WEAK = path.join(DOCKING_DIR, "data", "pack_weak_binders.json.gz");
const OUT = path.join(DOCKING_DIR, "data", "pack_actives_extended.json.gz");
const PROGRESS = path.join(DOCKING_DIR, "data", ".pack_actives_partial.json");

const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const PCHEMBL_MIN = 6;
/** Matches the depth of the pool behind the Task 2 / Task 16 panels. */
const MAX_PER_TARGET = 160;
const FETCH_LIMIT = 400;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, attempts = 4) {
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        ["-sS", "--max-time", "90", "-H", "Accept: application/json", "-w", "\n%{http_code}", url],
        { maxBuffer: 128 * 1024 * 1024, timeout: 110000 }
      );
      const cut = stdout.lastIndexOf("\n");
      const status = Number(stdout.slice(cut + 1).trim());
      if (status === 404) return null;
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status}`);
      }
      return JSON.parse(stdout.slice(0, cut));
    } catch (err) {
      lastErr = err;
      if (i < attempts - 1) await sleep(1200 * (i + 1));
    }
  }
  throw new Error(`${url} :: ${lastErr ? lastErr.message : "unknown"}`);
}

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load.");
  for (const [label, p] of [["pack resume file", PACK_RESUME], ["weak binders", WEAK]]) {
    if (!fs.existsSync(p)) {
      throw new Error(`missing ${label} at ${path.relative(ROOT, p)}`);
    }
  }

  const resume = JSON.parse(fs.readFileSync(PACK_RESUME, "utf8"));
  const weak = JSON.parse(zlib.gunzipSync(fs.readFileSync(WEAK)).toString("utf8")).pool || {};

  // Only targets that already have negatives are worth fetching actives for:
  // without both classes they cannot be screened either way.
  const wanted = Object.entries(resume)
    .filter(([symbol, v]) => v && v.target_chembl_id && (weak[symbol.toUpperCase()] || []).length)
    .map(([symbol, v]) => ({ symbol: symbol.toUpperCase(), targetId: v.target_chembl_id }));

  process.stderr.write(`[actives] ${wanted.length} targets with negatives already on file\n`);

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
      const j = await getJson(
        `${CHEMBL}/activity.json?target_chembl_id=${encodeURIComponent(targetId)}` +
          `&standard_type__in=Ki,IC50&standard_relation==&pchembl_value__gte=${PCHEMBL_MIN}` +
          `&pchembl_value__isnull=false&limit=${FETCH_LIMIT}`
      );
      // A molecule recorded as a weak binder for this target cannot also be its
      // active; those are excluded rather than assigned to a class.
      const weakIds = new Set((weak[symbol] || []).map((r) => String(r[0]).toUpperCase()));

      const seen = new Set();
      const rows = [];
      for (const a of j?.activities || []) {
        const id = a?.molecule_chembl_id;
        const smi = a?.canonical_smiles;
        const p = Number(a?.pchembl_value);
        if (!id || !smi || seen.has(id) || !Number.isFinite(p)) continue;
        if (weakIds.has(String(id).toUpperCase())) continue;
        seen.add(id);
        if (rows.length >= MAX_PER_TARGET) continue;
        const d = computeRdkitDescriptors(RDKit, smi);
        if (!d) continue;
        rows.push([id, d.smiles, Number(p.toFixed(2))]);
      }
      done[symbol] = {
        target_chembl_id: targetId,
        total_available: j?.page_meta?.total_count ?? null,
        actives: rows,
      };
      n += 1;
      if (n % 20 === 0) {
        process.stderr.write(`[actives] ${n} fetched (latest ${symbol}: ${rows.length})\n`);
      }
    } catch (err) {
      done[symbol] = { error: String(err.message || err).slice(0, 200) };
      process.stderr.write(`[actives] ! ${symbol}: ${String(err.message || err).slice(0, 110)}\n`);
    }
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
  }

  const pool = {};
  let total = 0;
  for (const [symbol, v] of Object.entries(done)) {
    if (!v || !Array.isArray(v.actives) || !v.actives.length) continue;
    pool[symbol] = v.actives;
    total += v.actives.length;
  }
  if (!Object.keys(pool).length) throw new Error("refusing to write an empty actives pool");

  fs.writeFileSync(
    OUT,
    zlib.gzipSync(
      Buffer.from(
        JSON.stringify({
          description:
            "Potent ligands (Ki or IC50, exact relation, pChEMBL >= " +
            PCHEMBL_MIN +
            ") per reference-pack target, up to " +
            MAX_PER_TARGET +
            ", for identifying clinical-library positives and for refitting models with " +
            "library compounds held out. Molecules recorded as weak binders for the same " +
            "target are excluded. Evaluation data: never served.",
          generated_at: new Date().toISOString(),
          generator: "benchmark/docking/scripts/fetch_pack_actives_extended.mjs",
          pchembl_min: PCHEMBL_MIN,
          max_per_target: MAX_PER_TARGET,
          n_targets: Object.keys(pool).length,
          total_actives: total,
          schema: "pool[GENE] = [[molecule_chembl_id, smiles, pchembl], ...]",
          pool,
        })
      ),
      { level: 9 }
    )
  );
  process.stderr.write(
    `[actives] wrote ${path.relative(ROOT, OUT)} — ${Object.keys(pool).length} targets, ` +
      `${total} actives\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[actives] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
