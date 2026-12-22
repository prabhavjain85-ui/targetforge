#!/usr/bin/env node
/**
 * Fetch MEASURED weak binders (pChEMBL < 5) for every target in the expanded
 * manifest, so Task 18 can run on 60 targets instead of Task 1's 15.
 *
 * WHY
 *
 * Task 18 is the only panel without either artefact - no analogue leakage from a
 * random split, no learnable decoy construction - and on its 7 usable targets
 * the supervised advantage vanished, with a model fitted on a FOREIGN target
 * scoring 0.5832 against 0.5799 for one trained on the target itself. Seven
 * targets is too few to do more than flag that, and the limit was simply which
 * targets Task 1 had fetched. This removes that limit.
 *
 * WHAT COUNTS AS A WEAK BINDER
 *
 * A Ki or IC50 measured at an exact relation with pChEMBL < 5, against the same
 * ChEMBL target as the actives. These are compounds someone tested and found
 * weak - not property-matched decoys drawn from an unrelated library.
 *
 * A molecule measured BOTH potent and weak against the same target is excluded
 * rather than assigned. That happens with assay disagreement or different
 * conditions, and a compound sitting in both classes would be a label error
 * whichever side it landed on.
 *
 * Usage:
 *   node benchmark/docking/scripts/fetch_weak_binders.mjs
 */

import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { computeRdkitDescriptors } from "./evaluate_rankers.mjs";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");

const MANIFEST = path.join(DOCKING_DIR, "manifests", "enrichment_expanded_targets.json");
const ACTIVES_POOL = path.join(DOCKING_DIR, "data", "chembl_15_targets_actives_pool.json");
const OUT = path.join(DOCKING_DIR, "data", "chembl_60_targets_weak_binder_pool.json");
const PROGRESS = path.join(DOCKING_DIR, "data", ".weak_binders_partial.json");

const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const PCHEMBL_MAX = 5;
/** Matches the actives pool's cap, so neither class is structurally favoured. */
const MAX_PER_TARGET = 160;
/** Over-fetch: measurements repeat per molecule, and duplicates are collapsed. */
const FETCH_LIMIT = 400;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** curl, not global fetch: long sequential HTTPS runs crashed undici earlier. */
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

  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const activesPool = fs.existsSync(ACTIVES_POOL)
    ? JSON.parse(fs.readFileSync(ACTIVES_POOL, "utf8"))
    : {};

  let done = {};
  if (fs.existsSync(PROGRESS)) {
    try {
      done = JSON.parse(fs.readFileSync(PROGRESS, "utf8"));
    } catch {
      done = {};
    }
  }

  for (const t of manifest.targets) {
    if (done[t.target_id]) continue;
    if (!t.chembl_target_id) {
      done[t.target_id] = { skipped: "no ChEMBL target id" };
      continue;
    }
    try {
      const j = await getJson(
        `${CHEMBL}/activity.json?target_chembl_id=${encodeURIComponent(t.chembl_target_id)}` +
          `&standard_type__in=Ki,IC50&standard_relation==&pchembl_value__lt=${PCHEMBL_MAX}` +
          `&pchembl_value__isnull=false&limit=${FETCH_LIMIT}`
      );

      // A molecule the actives pool already lists as potent against this target
      // cannot also serve as its negative.
      const activeIds = new Set(
        (activesPool[t.target_id] || []).map((c) => c.molecule_chembl_id).filter(Boolean)
      );

      const seen = new Set();
      const rows = [];
      for (const a of j?.activities || []) {
        const id = a?.molecule_chembl_id;
        const smiles = a?.canonical_smiles;
        const p = Number(a?.pchembl_value);
        if (!id || !smiles || seen.has(id) || !Number.isFinite(p)) continue;
        if (activeIds.has(id)) continue;
        seen.add(id);
        if (rows.length >= MAX_PER_TARGET) continue;
        const d = computeRdkitDescriptors(RDKit, smiles);
        if (!d) continue;
        rows.push({
          molecule_chembl_id: id,
          smiles: d.smiles,
          pchembl: Number(p.toFixed(2)),
          is_active: false,
          mw: d.mw,
          logP: d.logP,
          hbd: d.hbd,
          hba: d.hba,
          tpsa: d.tpsa,
          rotatable: d.rotatable,
          formalCharge: d.formalCharge,
        });
      }

      done[t.target_id] = {
        chembl_target_id: t.chembl_target_id,
        total_available: j?.page_meta?.total_count ?? null,
        excluded_as_also_potent: [...seen].filter((id) => activeIds.has(id)).length,
        weak_binders: rows,
      };
      process.stderr.write(
        `[weak] ${t.target_id.padEnd(12)} ${String(rows.length).padStart(3)} weak binders ` +
          `(of ${j?.page_meta?.total_count ?? "?"} measured)\n`
      );
    } catch (err) {
      done[t.target_id] = { error: String(err.message || err).slice(0, 200) };
      process.stderr.write(`[weak] ! ${t.target_id}: ${String(err.message || err).slice(0, 120)}\n`);
    }
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
  }

  const pool = {};
  let withEnough = 0;
  let total = 0;
  for (const [id, v] of Object.entries(done)) {
    if (!v || !Array.isArray(v.weak_binders) || !v.weak_binders.length) continue;
    pool[id] = v.weak_binders;
    total += v.weak_binders.length;
    if (v.weak_binders.length >= 60) withEnough += 1;
  }
  if (!Object.keys(pool).length) {
    throw new Error("refusing to write an empty weak-binder pool");
  }

  fs.writeFileSync(
    OUT,
    `${JSON.stringify(
      {
        description:
          "Measured weak binders (Ki or IC50, exact relation, pChEMBL < " +
          PCHEMBL_MAX +
          ") per target, for the scaffold-split weak-binder benchmark. Molecules the " +
          "actives pool lists as potent against the same target are excluded rather " +
          "than assigned to a class.",
        generated_at: new Date().toISOString(),
        generator: "benchmark/docking/scripts/fetch_weak_binders.mjs",
        pchembl_max: PCHEMBL_MAX,
        max_per_target: MAX_PER_TARGET,
        n_targets: Object.keys(pool).length,
        n_targets_with_60_plus: withEnough,
        total_weak_binders: total,
        pool,
      },
      null,
      2
    )}\n`
  );
  process.stderr.write(
    `[weak] wrote ${path.relative(process.cwd(), OUT)} — ${Object.keys(pool).length} targets, ` +
      `${total} weak binders, ${withEnough} with 60+\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[weak] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
