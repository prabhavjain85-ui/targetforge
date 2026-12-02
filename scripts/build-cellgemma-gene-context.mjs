#!/usr/bin/env node
/**
 * Derive the committed CellGemma gene-context asset.
 *
 * CellGemma ships `kg_sentences.json`: for each of its 19,881 HGNC
 * protein-coding gene tokens, a block of "A functional B" edges that is the
 * gene's prior context. The file is 31 MB of upstream text. What Task 13
 * needs from it is two integers per gene, so the raw file is cached
 * gitignored and the derived counts are committed - the same split the
 * disease-panel row cache uses, and for the same reason: a benchmark has to
 * be reproducible without re-downloading its inputs, but the repository is
 * not a mirror of them.
 *
 * The asset records the upstream file's sha256 and the model revision it came
 * from. If Google republishes the weights, the sha changes, `--check` fails,
 * and whoever rebuilds has to say so in a commit rather than having the
 * numbers shift underneath the artifact.
 *
 * Usage:
 *   node scripts/build-cellgemma-gene-context.mjs            # fetch if absent, build
 *   node scripts/build-cellgemma-gene-context.mjs --check    # fail if stale
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import crypto from "crypto";
import { fileURLToPath } from "url";

import { parseContextBlock } from "../server/benchmark/cellgemmaAudit.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const MODEL_ID = "google/cellgemma-e4b";
/** Pinned revision. A different revision is a different measurement. */
const MODEL_REVISION = "6212145e0131d3744171739ea5232afc6aaa7c76";
const KG_URL = `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/kg_sentences.json`;
/** sha256 of kg_sentences.json at the pinned revision. */
const KG_SHA256 = "789851c4a58e60f2affce93b10bcafddb6b30000aeba1f62714a02afd1e697d3";

const CACHE_DIR = path.join(repoRoot, "benchmark", "docking", "data", ".cellgemma_cache");
const CACHE_FILE = path.join(CACHE_DIR, "kg_sentences.json");
const OUT = path.join(repoRoot, "benchmark", "docking", "data", "cellgemma_gene_context.json.gz");

const check = process.argv.includes("--check");

async function ensureRawFile() {
  if (fs.existsSync(CACHE_FILE)) return fs.readFileSync(CACHE_FILE);
  if (check) {
    throw new Error(
      `--check needs the upstream file at ${CACHE_FILE}. Run without --check to fetch it.`
    );
  }
  process.stderr.write(`[cellgemma] fetching ${KG_URL}\n`);
  const res = await fetch(KG_URL, { redirect: "follow" });
  if (!res.ok) throw new Error(`fetch failed: HTTP ${res.status} for ${KG_URL}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(CACHE_FILE, buf);
  return buf;
}

function main(buf) {
  const sha = crypto.createHash("sha256").update(buf).digest("hex");
  if (sha !== KG_SHA256) {
    throw new Error(
      `kg_sentences.json sha256 is ${sha}, expected ${KG_SHA256}. The upstream file at ` +
        `revision ${MODEL_REVISION} has changed, or the cache is a different revision. ` +
        "Do not rebuild the asset against an unpinned input: update the pin deliberately."
    );
  }

  const kg = JSON.parse(buf.toString("utf8"));
  const symbols = Object.keys(kg);
  if (symbols.length === 0) throw new Error("kg_sentences.json parsed to zero genes");

  const context = {};
  let totalUnparsed = 0;
  let zeroEdge = 0;
  for (const sym of symbols) {
    const { edges, partners, unparsed } = parseContextBlock(kg[sym]);
    totalUnparsed += unparsed;
    if (edges === 0) zeroEdge += 1;
    context[sym] = [edges, partners];
  }

  // A format change upstream would show up as most lines failing to parse.
  // Refuse rather than emit an asset of zeros.
  const parsedEdges = Object.values(context).reduce((a, c) => a + c[0], 0);
  if (parsedEdges === 0) {
    throw new Error("No edges parsed from any gene; the upstream format has changed");
  }
  if (totalUnparsed > parsedEdges) {
    throw new Error(
      `More unparsed lines (${totalUnparsed}) than parsed edges (${parsedEdges}); ` +
        "the upstream format has changed and the parser would silently understate every gene"
    );
  }

  const asset = {
    schemaVersion: 1,
    id: "cellgemma-gene-context",
    description:
      "Per-gene functional-context size from CellGemma's kg_sentences.json: [edges, distinct partner genes] " +
      "keyed by HGNC symbol. Derived counts only; the 31 MB upstream file is cached gitignored.",
    provenance: {
      model_id: MODEL_ID,
      model_revision: MODEL_REVISION,
      licence: "Apache-2.0",
      source_url: KG_URL,
      source_sha256: KG_SHA256,
      generator: "scripts/build-cellgemma-gene-context.mjs",
      generatedAt: new Date().toISOString(),
    },
    counts: {
      n_genes: symbols.length,
      n_genes_with_zero_edges: zeroEdge,
      total_edges: parsedEdges,
      unparsed_lines: totalUnparsed,
    },
    /**
     * Stated on the asset itself, not only in the task that reads it, so a
     * future reader who finds this file cannot take it for a feature table.
     */
    not_a_feature:
      "These counts must not enter a fitted model scored on the 21.04 -> 26.09 retrospective. " +
      "CellGemma's backbone pretraining runs to January 2025 and its fine-tuning sets include " +
      "2025 releases, so it has seen the outcome window. See Task 13.",
    context,
  };

  const json = JSON.stringify(asset);
  const gz = zlib.gzipSync(Buffer.from(json, "utf8"), { level: 9 });

  if (check) {
    if (!fs.existsSync(OUT)) throw new Error(`${path.relative(repoRoot, OUT)} is missing`);
    const existing = JSON.parse(zlib.gunzipSync(fs.readFileSync(OUT)).toString("utf8"));
    // generatedAt moves every run; compare everything else.
    const strip = (a) => {
      const c = JSON.parse(JSON.stringify(a));
      delete c.provenance.generatedAt;
      return JSON.stringify(c);
    };
    if (strip(existing) !== strip(asset)) {
      throw new Error(
        `${path.relative(repoRoot, OUT)} is not what the builder produces. Rebuild it.`
      );
    }
    process.stdout.write("[cellgemma] gene-context asset is current\n");
    return;
  }

  fs.writeFileSync(OUT, gz);
  process.stdout.write(
    `[cellgemma] wrote ${path.relative(repoRoot, OUT)} — ${symbols.length} genes, ` +
      `${parsedEdges} edges, ${(gz.length / 1e3).toFixed(0)} kB gzipped\n`
  );
}

main(await ensureRawFile());
