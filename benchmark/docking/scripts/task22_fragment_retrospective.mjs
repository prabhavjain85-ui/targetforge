#!/usr/bin/env node
/**
 * Task 22 - the fragment validation this repository did not have.
 *
 * THE GAP
 *
 * The 2021-2026 retrospective validates TARGET ranking. The compound-ranking
 * figures were measured on drug-sized molecules. When the fragments library
 * shipped, nothing in this repository had measured whether the pipeline
 * surfaces useful fragments, and the library's own interface copy says so. This
 * closes that gap or shows it cannot be closed with the data available.
 *
 * THE DESIGN - a retrospective, not a benchmark
 *
 * A fragment that was crystallised with a target AFTER the cutoff is a fragment
 * somebody found worth pursuing, and the pipeline could not have known about it.
 * So: for each panel target, find library fragments observed bound to it in PDB
 * entries released on or after 2021-01-01, rank the whole library, and ask
 * where those fragments land.
 *
 * Positives are held out by date, not by a split of our choosing. The staged
 * structures are all pre-2021 by construction (Task 16 enforced it), so a
 * target's own co-crystal reference ligand can never be one of its positives.
 *
 * TWO NEGATIVE SETS, BECAUSE ONE OF THEM IS CONFOUNDED
 *
 * Positives are all tier A - PDB components - because that is what a PDB
 * observation can produce. Ranking them against the whole library therefore
 * rewards any signal that merely separates tier A chemistry from tier B, which
 * would look like fragment recovery and would not be. The tier-A-only negative
 * set removes that confound, and both are reported.
 *
 * WHAT A POSITIVE IS NOT
 *
 * Observed bound is not "progressed to a lead". This measures whether the
 * pipeline ranks fragments that someone later crystallised above fragments it
 * has no evidence for. It does not measure whether those fragments became
 * anything.
 */

import fs from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";

import { getRDKit } from "../../../server/rdkitLoader.js";
import { evaluateRankerMetrics } from "../../../server/benchmark/metrics.js";
import {
  BINARY_FINGERPRINTS,
  binaryFingerprint,
  tanimotoBinary,
} from "../../../server/benchmark/compoundFingerprints.js";
import { scoreOne } from "../../../server/scoreCandidates.js";
import { scorePerHeavyAtom } from "../../../server/fragmentCriteria.js";
import { referenceSetFor } from "../../../server/knownActives.js";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");
const ROOT = path.resolve(__dirname, "../../..");

const LIBRARY = path.join(ROOT, "server", "data", "fragmentLibrary.json");
const MANIFEST = path.join(DOCKING_DIR, "manifests", "enrichment_expanded_targets.json");
const AUDIT = path.join(DOCKING_DIR, "results", "task16_panel_expansion_audit.json");
const CACHE = path.join(DOCKING_DIR, "data", "task22_pdb_cache.json");
const OUT_JSON = path.join(DOCKING_DIR, "results", "task22_fragment_retrospective.json");
const OUT_MD = path.join(DOCKING_DIR, "TASK22_FRAGMENT_RETROSPECTIVE.md");

/** Matches the retrospective cutoff used throughout this repository. */
const CUTOFF = "2021-01-01";
const MIN_POSITIVES = 3;
const N_BOOT = 20000;
const SEED = 42;
const FP = { ...BINARY_FINGERPRINTS.morgan_r2_2048, key: "morgan_r2_2048" };

const RCSB_SEARCH = "https://search.rcsb.org/rcsbsearch/v2/query";
const RCSB_GRAPHQL = "https://data.rcsb.org/graphql";
const UNIPROT = "https://rest.uniprot.org/uniprotkb";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const median = (xs) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};
function sd(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((p, c) => p + (c - m) ** 2, 0) / (xs.length - 1));
}
function mulberry32(a) {
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function pairedCi(diffs, seed = SEED) {
  const rnd = mulberry32(seed);
  const means = [];
  for (let b = 0; b < N_BOOT; b += 1) {
    let s = 0;
    for (let i = 0; i < diffs.length; i += 1) s += diffs[Math.floor(rnd() * diffs.length)];
    means.push(s / diffs.length);
  }
  means.sort((a, b) => a - b);
  const B = means.length;
  const nLe = means.filter((m) => m <= 0).length;
  const nGe = means.filter((m) => m >= 0).length;
  return {
    delta: Number(mean(diffs).toFixed(4)),
    ci_low: Number(means[Math.floor(0.025 * B)].toFixed(4)),
    ci_high: Number(means[Math.floor(0.975 * B)].toFixed(4)),
    p_value: Number(
      Math.min(1, 2 * Math.min((1 + nLe) / (1 + B), (1 + nGe) / (1 + B))).toFixed(5)
    ),
    n_improved: diffs.filter((d) => d > 0).length,
    n_worsened: diffs.filter((d) => d < 0).length,
  };
}

let cache = {};
if (fs.existsSync(CACHE)) {
  try {
    cache = JSON.parse(fs.readFileSync(CACHE, "utf8"));
  } catch {
    cache = {};
  }
}
let cacheDirty = false;
const flush = () => {
  if (cacheDirty) {
    fs.writeFileSync(CACHE, JSON.stringify(cache));
    cacheDirty = false;
  }
};

async function curlJson(args, input) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    let file = null;
    try {
      const full = [...args];
      if (input !== undefined) {
        file = path.join(
          ROOT,
          "benchmark",
          "docking",
          "data",
          `.t22-${process.pid}-${Date.now()}.json`
        );
        fs.writeFileSync(file, JSON.stringify(input));
        full.push("--data-binary", `@${file}`);
      }
      const { stdout } = await execFileAsync("curl", [...full, "-w", "\n%{http_code}"], {
        maxBuffer: 256 * 1024 * 1024,
        timeout: 140000,
      });
      const cut = stdout.lastIndexOf("\n");
      const status = Number(stdout.slice(cut + 1).trim());
      if (status === 404) return null;
      // RCSB answers a search with no results using 204 No Content. Treating that
      // as a success with an empty body made JSON.parse throw, and seven targets
      // with no post-cutoff structures were reported as failed lookups rather than
      // as what they are: targets with nothing to find.
      if (status === 204) return null;
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status}`);
      }
      const body = stdout.slice(0, cut).trim();
      // A 200 with no body happens intermittently on large batches. Treat it as
      // transient and retry instead of letting JSON.parse report it as a failure.
      if (!body) throw new Error(`HTTP ${status} with an empty body`);
      return JSON.parse(body);
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(1500 * (attempt + 1));
    } finally {
      if (file) {
        try {
          fs.unlinkSync(file);
        } catch {
          /* best effort */
        }
      }
    }
  }
  return null;
}

const postJson = (url, body) =>
  curlJson(
    ["-sS", "--max-time", "120", "-X", "POST", url, "-H", "Content-Type: application/json"],
    body
  );
const getJson = (url) => curlJson(["-sS", "--max-time", "120", "-H", "Accept: application/json", url]);

async function accessionFor(symbol, fromAudit) {
  if (fromAudit) return fromAudit;
  const key = `acc:${symbol}`;
  if (key in cache) return cache[key];
  const j = await getJson(
    `${UNIPROT}/search?query=gene_exact:${encodeURIComponent(symbol)}` +
      `+AND+organism_id:9606+AND+reviewed:true&fields=accession&format=json&size=1`
  );
  const acc = j?.results?.[0]?.primaryAccession || null;
  cache[key] = acc;
  cacheDirty = true;
  return acc;
}

/** Fragment component ids observed with this accession on or after the cutoff. */
async function postCutoffComponents(accession) {
  const key = `comp:${accession}:${CUTOFF}`;
  if (key in cache) return cache[key];

  const ids = [];
  let start = 0;
  for (;;) {
    const sr = await postJson(RCSB_SEARCH, {
      query: {
        type: "group",
        logical_operator: "and",
        nodes: [
          {
            type: "terminal",
            service: "text",
            parameters: {
              attribute:
                "rcsb_polymer_entity_container_identifiers.reference_sequence_identifiers.database_accession",
              operator: "exact_match",
              value: accession,
            },
          },
          {
            type: "terminal",
            service: "text",
            parameters: {
              attribute: "rcsb_accession_info.initial_release_date",
              operator: "greater_or_equal",
              value: CUTOFF,
            },
          },
        ],
      },
      return_type: "entry",
      request_options: {
        paginate: { start, rows: 200 },
        results_content_type: ["experimental"],
      },
    });
    if (!sr) break; // 204: this target has no post-cutoff structures
    const got = (sr?.result_set || []).map((r) => r.identifier);
    ids.push(...got);
    if (!got.length || ids.length >= (sr?.total_count ?? 0)) break;
    start += 200;
    await sleep(150);
  }

  const comps = new Map();
  for (let i = 0; i < ids.length; i += 40) {
    const slice = ids.slice(i, i + 40);
    const gq = `{ entries(entry_ids: ${JSON.stringify(slice)}) {
      rcsb_id
      rcsb_accession_info { initial_release_date }
      nonpolymer_entities { pdbx_entity_nonpoly { comp_id } }
    } }`;
    const gr = await postJson(RCSB_GRAPHQL, { query: gq });
    for (const e of gr?.data?.entries || []) {
      const released = e.rcsb_accession_info?.initial_release_date || null;
      for (const ne of e.nonpolymer_entities || []) {
        const c = ne.pdbx_entity_nonpoly?.comp_id;
        if (c && !comps.has(c)) comps.set(c, { entry: e.rcsb_id, released });
      }
    }
    await sleep(120);
  }

  const value = { n_entries: ids.length, components: Object.fromEntries(comps) };
  cache[key] = value;
  cacheDirty = true;
  return value;
}

function heuristicScore(row, protein) {
  try {
    return (
      scoreOne(
        {
          cid: row.cid,
          name: row.name,
          smiles: row.smiles,
          molecularWeight: row.mw,
          xlogp: row.xlogp,
          hbd: row.hbd,
          hba: row.hba,
          tpsa: row.tpsa,
          rotatableBonds: row.rot,
        },
        protein
      ).score ?? 0
    );
  } catch {
    return 0;
  }
}

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load.");

  const lib = JSON.parse(fs.readFileSync(LIBRARY, "utf8"));
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
  const audit = fs.existsSync(AUDIT) ? JSON.parse(fs.readFileSync(AUDIT, "utf8")) : null;
  const auditAcc = new Map(
    (audit?.candidates || [])
      .filter((c) => c.outcome === "accepted" && c.accession)
      .map((c) => [String(c.gene_symbol).toUpperCase(), c.accession])
  );

  const rows = lib.compounds;
  process.stderr.write(`[task22] library: ${rows.length} fragments\n`);
  const fps = rows.map((r) => binaryFingerprint(RDKit, r.smiles, FP));
  const byCid = new Map(rows.map((r, i) => [String(r.cid).toUpperCase(), i]));
  const isTierA = rows.map((r) => r.tier === "A");

  const perTarget = [];
  const skipped = {};

  for (const t of manifest.targets) {
    const symbol = String(t.gene_symbol || "").toUpperCase();
    let accession = null;
    try {
      accession = await accessionFor(symbol, auditAcc.get(symbol));
    } catch (err) {
      skipped[symbol] = `accession lookup failed: ${String(err.message).slice(0, 80)}`;
      continue;
    }
    if (!accession) {
      skipped[symbol] = "no reviewed human UniProt accession (viral or non-human target)";
      continue;
    }

    let found;
    try {
      found = await postCutoffComponents(accession);
    } catch (err) {
      skipped[symbol] = `PDB lookup failed: ${String(err.message).slice(0, 80)}`;
      flush();
      continue;
    }
    flush();

    const positiveIdx = [];
    const evidence = [];
    for (const [comp, info] of Object.entries(found.components)) {
      const i = byCid.get(String(comp).toUpperCase());
      if (i === undefined) continue;
      positiveIdx.push(i);
      evidence.push({ comp_id: comp, entry: info.entry, released: info.released });
    }
    if (positiveIdx.length < MIN_POSITIVES) {
      skipped[symbol] =
        `${positiveIdx.length} library fragments observed post-${CUTOFF} ` +
        `across ${found.n_entries} entries, need ${MIN_POSITIVES}`;
      continue;
    }

    const positives = new Set(positiveIdx);

    // References: the staged co-crystal ligand plus pack actives. Positives are
    // excluded by fingerprint identity so a fragment cannot be found by matching
    // itself; the staged structures are pre-cutoff so the co-crystal cannot be
    // a positive anyway.
    const refSet = referenceSetFor({ queryName: symbol, uniprotId: accession });
    const cocrystal = t.reference_smiles
      ? binaryFingerprint(RDKit, t.reference_smiles, FP)
      : null;
    const refFps = [
      cocrystal,
      ...refSet.references.map((r) => binaryFingerprint(RDKit, r.smiles, FP)),
    ].filter(Boolean);
    if (!refFps.length) {
      skipped[symbol] = "no reference ligands available to rank with";
      continue;
    }

    const protein = {
      id: t.pdb_id,
      queryName: symbol,
      ligands: t.reference_smiles
        ? [{ compId: t.ligand_resname, smiles: t.reference_smiles }]
        : [],
    };

    const single = rows.map((_, i) =>
      fps[i] && cocrystal ? tanimotoBinary(cocrystal, fps[i]) ?? 0 : 0
    );
    const fusion = rows.map((_, i) => {
      if (!fps[i]) return 0;
      let best = 0;
      for (const rf of refFps) {
        const v = tanimotoBinary(rf, fps[i]);
        if (v !== null && v > best) best = v;
      }
      return best;
    });
    const heur = rows.map((r) => heuristicScore(r, protein));
    const perHa = rows.map((r, i) => scorePerHeavyAtom(heur[i], r.heavyAtoms) ?? 0);
    const rnd = mulberry32(SEED + positiveIdx.length);
    const random = rows.map(() => rnd());

    const evaluate = (scores, keep) => {
      const idx = rows.map((_, i) => i).filter((i) => keep(i));
      const labels = idx.map((i) => (positives.has(i) ? 1 : 0));
      if (!labels.some((x) => x === 1) || !labels.some((x) => x === 0)) return null;
      return evaluateRankerMetrics(labels, idx.map((i) => scores[i]), {
        nBoot: 200,
        seed: SEED,
      });
    };

    const vsAll = () => true;
    const vsTierA = (i) => isTierA[i];

    perTarget.push({
      target_id: t.target_id,
      gene_symbol: symbol,
      accession,
      pdb_id: t.pdb_id,
      post_cutoff_entries: found.n_entries,
      n_positives: positiveIdx.length,
      n_references: refFps.length,
      evidence: evidence.slice(0, 12),
      whole_library: {
        single_reference: evaluate(single, vsAll),
        group_fusion: evaluate(fusion, vsAll),
        heuristic_score: evaluate(heur, vsAll),
        score_per_heavy_atom: evaluate(perHa, vsAll),
        random: evaluate(random, vsAll),
      },
      tier_a_only: {
        single_reference: evaluate(single, vsTierA),
        group_fusion: evaluate(fusion, vsTierA),
        heuristic_score: evaluate(heur, vsTierA),
        score_per_heavy_atom: evaluate(perHa, vsTierA),
        random: evaluate(random, vsTierA),
      },
    });
    process.stderr.write(
      `[task22] ${symbol.padEnd(10)} ${String(positiveIdx.length).padStart(3)} positives  ` +
        `fusion ${perTarget.at(-1).whole_library.group_fusion?.roc_auc?.toFixed(3) ?? "  -  "} ` +
        `(tierA ${perTarget.at(-1).tier_a_only.group_fusion?.roc_auc?.toFixed(3) ?? "  -  "})\n`
    );
  }

  flush();

  if (perTarget.length < 3) {
    throw new Error(
      `only ${perTarget.length} targets have at least ${MIN_POSITIVES} post-cutoff fragment ` +
        "observations in the library; refusing to report a retrospective this thin. The " +
        "gap this task set out to close is not closable with the data available."
    );
  }

  const RANKERS = [
    "single_reference",
    "group_fusion",
    "heuristic_score",
    "score_per_heavy_atom",
    "random",
  ];
  const summarise = (which) => {
    const out = {};
    for (const r of RANKERS) {
      const v = perTarget.map((t) => t[which][r]?.roc_auc).filter(Number.isFinite);
      const ef = perTarget.map((t) => t[which][r]?.ef_1pct).filter(Number.isFinite);
      out[r] = {
        n: v.length,
        roc_auc_mean: v.length ? Number(mean(v).toFixed(4)) : null,
        roc_auc_median: v.length ? Number(median(v).toFixed(4)) : null,
        roc_auc_sd: v.length > 1 ? Number(sd(v).toFixed(4)) : null,
        ef_1pct_mean: ef.length ? Number(mean(ef).toFixed(2)) : null,
      };
    }
    // Every ranker is compared against the random control, which is the only
    // comparison that answers "does this work at all".
    out.vs_random = {};
    for (const r of RANKERS.filter((x) => x !== "random")) {
      const diffs = perTarget
        .map((t) =>
          Number.isFinite(t[which][r]?.roc_auc) && Number.isFinite(t[which].random?.roc_auc)
            ? t[which][r].roc_auc - t[which].random.roc_auc
            : null
        )
        .filter((x) => x !== null);
      out.vs_random[r] = diffs.length >= 3 ? pairedCi(diffs) : { skipped: "too few targets" };
    }
    return out;
  };

  const report = {
    benchmark_id: "task22_fragment_retrospective",
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/task22_fragment_retrospective.mjs",
    cutoff: CUTOFF,
    library: { path: "server/data/fragmentLibrary.json", n_compounds: rows.length },
    question:
      "Does the shipped pipeline rank fragments that were later crystallised with a " +
      "target above fragments it has no evidence for? This is the fragment-specific " +
      "validation the library shipped without.",
    design: {
      positives:
        `library fragments observed bound to the target in PDB entries released on or ` +
        `after ${CUTOFF}`,
      negatives:
        "reported twice: against the whole library, and against tier A only. Positives " +
        "are all tier A by construction, so the whole-library figure rewards any signal " +
        "that merely separates PDB-derived from ChEMBL-derived chemistry. The tier-A-only " +
        "figure is the one that isolates fragment recovery.",
      holdout:
        "by date, not by a split of our choosing. The staged structures are pre-2021 by " +
        "construction, so a target's own co-crystal reference can never be one of its " +
        "positives.",
      what_a_positive_is_not:
        "Observed bound is not progressed to a lead. This measures ranking of fragments " +
        "someone later crystallised, not whether those fragments became anything.",
      reference_caveat:
        "Group fusion references include pack actives from ChEMBL, which carry no " +
        "deposition date, so they are not date-filtered. The co-crystal reference is.",
    },
    n_targets: perTarget.length,
    n_skipped: Object.keys(skipped).length,
    skipped,
    total_positives: perTarget.reduce((n, t) => n + t.n_positives, 0),
    whole_library: summarise("whole_library"),
    tier_a_only: summarise("tier_a_only"),
    per_target: perTarget,
  };

  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  process.stderr.write(`[task22] wrote ${path.relative(ROOT, OUT_JSON)}\n`);
  fs.writeFileSync(OUT_MD, renderMd(report));
  process.stderr.write(`[task22] wrote ${path.relative(ROOT, OUT_MD)}\n`);
}

function renderMd(r) {
  const f = (v, d = 4) => (v === null || v === undefined ? "—" : Number(v).toFixed(d));
  const sgn = (v, d = 4) => (v === null || v === undefined ? "—" : (v >= 0 ? "+" : "") + Number(v).toFixed(d));
  const NAMES = {
    single_reference: "similarity to co-crystal ligand",
    group_fusion: "group fusion similarity",
    heuristic_score: "heuristic score",
    score_per_heavy_atom: "score per heavy atom (shipped ranking)",
    random: "random (control)",
  };
  const L = [];
  L.push("# Task 22 — Fragment Retrospective");
  L.push("");
  L.push(`Generated ${r.generated_at} by \`${r.generator}\`.`);
  L.push("");
  L.push("## The gap this closes");
  L.push("");
  L.push(r.question);
  L.push("");
  L.push(
    `${r.n_targets} targets with at least 3 library fragments crystallised after ` +
      `${r.cutoff}, ${r.total_positives} positives in total, ranked against a library of ` +
      `${r.library.n_compounds.toLocaleString()}.`
  );
  L.push("");
  for (const [key, title] of [
    ["tier_a_only", "Against tier A only — the figure that isolates fragment recovery"],
    ["whole_library", "Against the whole library — confounded, reported for completeness"],
  ]) {
    const s = r[key];
    L.push(`## ${title}`);
    L.push("");
    L.push("| ranker | ROC-AUC | median | EF@1% | Δ vs random | p |");
    L.push("|---|---:|---:|---:|---|---:|");
    for (const rk of ["single_reference", "group_fusion", "heuristic_score", "score_per_heavy_atom", "random"]) {
      const e = s[rk];
      const d = s.vs_random[rk];
      L.push(
        `| ${NAMES[rk]} | **${f(e.roc_auc_mean)}** | ${f(e.roc_auc_median)} | ` +
          `${f(e.ef_1pct_mean, 1)} | ` +
          (d && !d.skipped ? `${sgn(d.delta)} [${sgn(d.ci_low)}, ${sgn(d.ci_high)}]` : "—") +
          ` | ${d && !d.skipped ? f(d.p_value, 4) : "—"} |`
      );
    }
    L.push("");
  }
  L.push("## How positives were defined");
  L.push("");
  L.push(`**Positives:** ${r.design.positives}`);
  L.push("");
  L.push(`**Negatives:** ${r.design.negatives}`);
  L.push("");
  L.push(`**Hold-out:** ${r.design.holdout}`);
  L.push("");
  L.push(`**What a positive is not:** ${r.design.what_a_positive_is_not}`);
  L.push("");
  L.push(`**Reference caveat:** ${r.design.reference_caveat}`);
  L.push("");
  L.push("## Per target");
  L.push("");
  L.push("| target | post-cutoff entries | positives | fusion (tier A) | shipped ranking (tier A) |");
  L.push("|---|---:|---:|---:|---:|");
  for (const t of [...r.per_target].sort((a, b) => b.n_positives - a.n_positives)) {
    L.push(
      `| ${t.gene_symbol} | ${t.post_cutoff_entries} | ${t.n_positives} | ` +
        `${f(t.tier_a_only.group_fusion?.roc_auc)} | ${f(t.tier_a_only.score_per_heavy_atom?.roc_auc)} |`
    );
  }
  L.push("");
  if (r.n_skipped) {
    L.push(`## ${r.n_skipped} targets skipped`);
    L.push("");
    const counts = {};
    for (const reason of Object.values(r.skipped)) {
      const k = String(reason).replace(/\d+/g, "N");
      counts[k] = (counts[k] || 0) + 1;
    }
    for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
      L.push(`- ${v} — ${k}`);
    }
    L.push("");
  }
  L.push("## Reproducing");
  L.push("");
  L.push("```");
  L.push("node benchmark/docking/scripts/task22_fragment_retrospective.mjs");
  L.push("```");
  L.push("");
  return L.join("\n");
}

main().catch((err) => {
  flush();
  process.stderr.write(`[task22] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
