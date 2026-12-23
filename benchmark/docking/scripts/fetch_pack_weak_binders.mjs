#!/usr/bin/env node
/**
 * Measured weak binders for every target in the shipped reference-ligand pack,
 * so a supervised ranker can be FITTED for each of them offline.
 *
 * The hybrid ranker needs negatives as well as actives, and the only honest
 * negatives are compounds somebody measured against the target and found weak.
 * Those are needed at FIT time, not at request time, so they stay in
 * benchmark/docking/data and never ship: only the fitted weights do.
 *
 * Target ids come from the reference-pack build's own resume file, which
 * records the ChEMBL single-protein target it resolved per gene symbol.
 *
 * Usage:
 *   node benchmark/docking/scripts/fetch_pack_weak_binders.mjs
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
const REF_PACK = path.join(ROOT, "server", "data", "reference-ligands.json.gz");
const OUT = path.join(DOCKING_DIR, "data", "pack_weak_binders.json.gz");
const PROGRESS = path.join(DOCKING_DIR, "data", ".pack_weak_binders_partial.json");

const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const PCHEMBL_MAX = 5;
/** Enough negatives to fit on; the benchmark fitted on about 55. */
const MAX_PER_TARGET = 80;
const FETCH_LIMIT = 250;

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

  if (!fs.existsSync(PACK_RESUME)) {
    throw new Error(
      `missing ${path.relative(ROOT, PACK_RESUME)} — it carries the ChEMBL target id per ` +
        "gene symbol. Rerun scripts/build-reference-ligands.mjs first."
    );
  }
  const resume = JSON.parse(fs.readFileSync(PACK_RESUME, "utf8"));
  const pack = JSON.parse(zlib.gunzipSync(fs.readFileSync(REF_PACK)).toString("utf8"));

  const wanted = Object.entries(resume)
    .filter(([symbol, v]) => v && v.target_chembl_id && pack.bySymbol?.[symbol.toUpperCase()])
    .map(([symbol, v]) => ({ symbol: symbol.toUpperCase(), targetId: v.target_chembl_id }));

  process.stderr.write(`[packweak] ${wanted.length} pack targets to fetch negatives for\n`);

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
          `&standard_type__in=Ki,IC50&standard_relation==&pchembl_value__lt=${PCHEMBL_MAX}` +
          `&pchembl_value__isnull=false&limit=${FETCH_LIMIT}`
      );
      // A molecule the pack lists as potent for this target cannot be its negative.
      const activeSmiles = new Set((pack.bySymbol[symbol] || []).map((r) => r[1]));
      const activeIds = new Set((pack.bySymbol[symbol] || []).map((r) => r[0]));

      const seen = new Set();
      const rows = [];
      for (const a of j?.activities || []) {
        const id = a?.molecule_chembl_id;
        const smi = a?.canonical_smiles;
        const p = Number(a?.pchembl_value);
        if (!id || !smi || seen.has(id) || !Number.isFinite(p)) continue;
        if (activeIds.has(id) || activeSmiles.has(smi)) continue;
        seen.add(id);
        if (rows.length >= MAX_PER_TARGET) continue;
        const d = computeRdkitDescriptors(RDKit, smi);
        if (!d) continue;
        rows.push([id, d.smiles, Number(p.toFixed(2))]);
      }
      done[symbol] = { target_chembl_id: targetId, weak: rows };
      n += 1;
      if (n % 20 === 0) {
        process.stderr.write(`[packweak] ${n} fetched (latest ${symbol}: ${rows.length})\n`);
      }
    } catch (err) {
      done[symbol] = { error: String(err.message || err).slice(0, 200) };
      process.stderr.write(`[packweak] ! ${symbol}: ${String(err.message || err).slice(0, 110)}\n`);
    }
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
  }

  const pool = {};
  let total = 0;
  let usable = 0;
  for (const [symbol, v] of Object.entries(done)) {
    if (!v || !Array.isArray(v.weak) || !v.weak.length) continue;
    pool[symbol] = v.weak;
    total += v.weak.length;
    if (v.weak.length >= 20) usable += 1;
  }
  if (!Object.keys(pool).length) throw new Error("refusing to write an empty negative pool");

  fs.writeFileSync(
    OUT,
    zlib.gzipSync(
      Buffer.from(
        JSON.stringify({
          description:
            "Measured weak binders (Ki or IC50, exact relation, pChEMBL < " +
            PCHEMBL_MAX +
            ") per reference-pack target, used only to FIT the shipped ranking models. " +
            "Molecules the reference pack lists as potent for the same target are " +
            "excluded by id and by SMILES rather than assigned to a class.",
          generated_at: new Date().toISOString(),
          generator: "benchmark/docking/scripts/fetch_pack_weak_binders.mjs",
          pchembl_max: PCHEMBL_MAX,
          max_per_target: MAX_PER_TARGET,
          n_targets: Object.keys(pool).length,
          n_targets_with_20_plus: usable,
          total_weak_binders: total,
          schema: "pool[GENE] = [[molecule_chembl_id, smiles, pchembl], ...]",
          pool,
        })
      ),
      { level: 9 }
    )
  );
  process.stderr.write(
    `[packweak] wrote ${path.relative(ROOT, OUT)} — ${Object.keys(pool).length} targets, ` +
      `${total} weak binders, ${usable} with 20+\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[packweak] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
