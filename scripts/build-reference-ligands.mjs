#!/usr/bin/env node
/**
 * Build the reference-ligand pack that group fusion reads at request time.
 *
 * WHY A PACK AND NOT A LIVE LOOKUP
 *
 * Fusion needs the potent ligands already known for the staged target. Fetching
 * them from ChEMBL per request was measured at 2.8-21 s for the accession ->
 * target step alone, with a second call of similar cost behind it. Blocking
 * compound ranking on that would be a clear regression, so the lookup is done
 * here, offline, and the result is committed as data the server reads
 * instantly.
 *
 * COVERAGE IS PARTIAL ON PURPOSE
 *
 * Targets are taken from the Open Targets 21.04 tractability table already in
 * the repo, ranked by existing chemistry, so the pack covers the proteins most
 * likely to be staged. Anything outside it falls back to the single-reference
 * ranker, which is the honest outcome: a target with no measured ligands has
 * nothing for fusion to fuse. The pack records its own coverage so the
 * interface can say which case a user is in.
 *
 * Usage:
 *   node scripts/build-reference-ligands.mjs            # default target count
 *   REF_PACK_LIMIT=400 node scripts/build-reference-ligands.mjs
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
const ROOT = path.resolve(__dirname, "..");

const FEATURES = path.join(ROOT, "benchmark/docking/data/task8_target_features.json.gz");
const SOURCING_CACHE = path.join(ROOT, "benchmark/docking/data/task16_sourcing_cache.json");
const OUT = path.join(ROOT, "server/data/reference-ligands.json.gz");
const PROGRESS = path.join(ROOT, "benchmark/docking/data/.reference_ligands_partial.json");

const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const UNIPROT = "https://rest.uniprot.org/uniprotkb";

const PCHEMBL_MIN = 6;
const REFS_PER_TARGET = 40;
const TARGET_LIMIT = Number(process.env.REF_PACK_LIMIT || 300);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * curl rather than global fetch: these are hundreds of sequential HTTPS
 * requests and Node's undici crashed a comparable run with an internal
 * assertion thrown from a socket-end tick, which no try/catch here can catch.
 */
async function getJson(url, attempts = 4) {
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        ["-sS", "--max-time", "70", "-H", "Accept: application/json", "-w", "\n%{http_code}", url],
        { maxBuffer: 64 * 1024 * 1024, timeout: 90000 }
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

/** Accession -> ChEMBL target ids already fetched by the Task 16 sourcing run. */
function seedFromSourcingCache() {
  const seed = new Map();
  if (!fs.existsSync(SOURCING_CACHE)) return seed;
  try {
    const c = JSON.parse(fs.readFileSync(SOURCING_CACHE, "utf8"));
    for (const [url, body] of Object.entries(c)) {
      const m = url.match(/target_components__accession=([A-Z0-9]+)/i);
      if (!m || !body || !body.targets) continue;
      const single = body.targets.find(
        (t) => t.target_type === "SINGLE PROTEIN" && t.organism === "Homo sapiens"
      );
      if (single) seed.set(m[1].toUpperCase(), single.target_chembl_id);
    }
  } catch {
    /* a corrupt cache is not worth failing over; it is only a shortcut */
  }
  return seed;
}

function candidates() {
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(FEATURES)));
  const out = [];
  for (const f of Object.values(d.features)) {
    const t = f.tractability || {};
    if (f.bioType !== "protein_coding" || !f.symbol) continue;
    if (t.sm_clinical_precedence !== 1) continue;
    out.push({ symbol: f.symbol, hq: t.sm_high_quality_compounds || 0 });
  }
  out.sort((a, b) => b.hq - a.hq || a.symbol.localeCompare(b.symbol));
  const tractKey = (d.feature_vintage || {})["tractability.*"];
  const release = (tractKey && d.vintage?.[tractKey]?.release) || null;
  return { release, list: out.slice(0, TARGET_LIMIT) };
}

async function main() {
  const { release, list } = candidates();
  const seed = seedFromSourcingCache();
  process.stderr.write(
    `[refpack] ${list.length} targets to resolve; ${seed.size} ChEMBL ids already known\n`
  );

  let done = {};
  if (fs.existsSync(PROGRESS)) {
    try {
      done = JSON.parse(fs.readFileSync(PROGRESS, "utf8"));
    } catch {
      done = {};
    }
  }

  let resolved = 0;
  for (const c of list) {
    if (done[c.symbol]) continue;
    try {
      const u = await getJson(
        `${UNIPROT}/search?query=gene_exact:${encodeURIComponent(c.symbol)}` +
          `+AND+organism_id:9606+AND+reviewed:true&fields=accession&format=json&size=1`
      );
      const acc = u?.results?.[0]?.primaryAccession;
      if (!acc) {
        done[c.symbol] = { skipped: "no reviewed human UniProt entry" };
        continue;
      }

      let targetId = seed.get(acc.toUpperCase()) || null;
      if (!targetId) {
        const tj = await getJson(
          `${CHEMBL}/target.json?target_components__accession=${encodeURIComponent(acc)}&limit=20`
        );
        const single = (tj?.targets || []).find(
          (t) => t.target_type === "SINGLE PROTEIN" && t.organism === "Homo sapiens"
        );
        targetId = single?.target_chembl_id || null;
      }
      if (!targetId) {
        done[c.symbol] = { accession: acc, skipped: "no ChEMBL single-protein target" };
        continue;
      }

      const aj = await getJson(
        `${CHEMBL}/activity.json?target_chembl_id=${encodeURIComponent(targetId)}` +
          `&standard_type__in=Ki,IC50&standard_relation==&pchembl_value__gte=${PCHEMBL_MIN}` +
          `&pchembl_value__isnull=false&limit=240`
      );
      const seen = new Set();
      const rows = [];
      for (const a of aj?.activities || []) {
        const id = a?.molecule_chembl_id;
        const smiles = a?.canonical_smiles;
        const p = Number(a?.pchembl_value);
        if (!id || !smiles || seen.has(id) || !Number.isFinite(p)) continue;
        seen.add(id);
        rows.push([id, smiles, Number(p.toFixed(2))]);
      }
      rows.sort((a, b) => b[2] - a[2]);

      done[c.symbol] = {
        accession: acc,
        target_chembl_id: targetId,
        refs: rows.slice(0, REFS_PER_TARGET),
      };
      resolved += 1;
      if (resolved % 10 === 0) {
        process.stderr.write(
          `[refpack] ${resolved} resolved (latest ${c.symbol}: ${rows.length} ligands)\n`
        );
      }
    } catch (err) {
      done[c.symbol] = { error: String(err.message || err).slice(0, 200) };
      process.stderr.write(`[refpack] ! ${c.symbol}: ${String(err.message || err).slice(0, 120)}\n`);
    }
    fs.writeFileSync(PROGRESS, JSON.stringify(done));
  }

  const bySymbol = {};
  const byAccession = {};
  let withRefs = 0;
  let totalRefs = 0;
  for (const [symbol, v] of Object.entries(done)) {
    if (!v || !v.refs || !v.refs.length) continue;
    bySymbol[symbol.toUpperCase()] = v.refs;
    if (v.accession) byAccession[v.accession.toUpperCase()] = symbol.toUpperCase();
    withRefs += 1;
    totalRefs += v.refs.length;
  }

  if (!withRefs) {
    throw new Error(
      "refusing to write an empty reference pack: every target failed to resolve"
    );
  }

  const pack = {
    description:
      "Potent ligands (pChEMBL >= " +
      PCHEMBL_MIN +
      ", Ki or IC50, exact relation) per target, most potent first, for group " +
      "fusion in server/structuralSimilarity.js. Built offline because the " +
      "ChEMBL lookups behind it were measured at several seconds each and must " +
      "not sit in a ranking request. Targets come from the Open Targets " +
      (release || "21.04") +
      " tractability table, ranked by existing chemistry; anything absent falls " +
      "back to the single-reference ranker.",
    generated_at: new Date().toISOString(),
    generator: "scripts/build-reference-ligands.mjs",
    pchembl_min: PCHEMBL_MIN,
    refs_per_target: REFS_PER_TARGET,
    targets_attempted: Object.keys(done).length,
    targets_with_ligands: withRefs,
    total_ligands: totalRefs,
    schema: "bySymbol[GENE] = [[molecule_chembl_id, smiles, pchembl], ...]",
    byAccession,
    bySymbol,
  };

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, zlib.gzipSync(Buffer.from(JSON.stringify(pack)), { level: 9 }));
  process.stderr.write(
    `[refpack] wrote ${path.relative(ROOT, OUT)} — ${withRefs} targets, ${totalRefs} ligands, ` +
      `${(fs.statSync(OUT).size / 1024).toFixed(0)} KB gzipped\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[refpack] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
