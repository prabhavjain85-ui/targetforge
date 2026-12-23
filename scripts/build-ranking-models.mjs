#!/usr/bin/env node
/**
 * Fit one supervised ranking model per reference-pack target and ship the
 * WEIGHTS, not the training data.
 *
 * WHY OFFLINE
 *
 * The hybrid ranker needs a model fitted on that target's known actives against
 * compounds measured and found weak. Fitting at request time would mean the
 * lambda cross-validation too - 25 fits of 2048 features - which is seconds of
 * work for something that does not depend on the candidate library at all. The
 * model is a property of the target, so it is fitted once here.
 *
 * WHAT SHIPS
 *
 * server/data/ranking-models.json.gz: per gene symbol, a sparse map of
 * fingerprint bit to weight plus an intercept. Bits never seen in training
 * carry no weight and are omitted, which is most of the vector.
 *
 * WHAT THE BENCHMARK SAYS ABOUT THIS
 *
 * On Task 18's 29 clean targets - measured weak binders, scaffold split, no
 * property matching - the hybrid of this model with group fusion scored +0.0519
 * ROC-AUC against fusion alone at p_holm 0.0027, one of only two configurations
 * to survive Holm correction there. Pure logistic had a larger point estimate
 * (+0.0638) and more than twice the per-target variance, and did not survive.
 * The hybrid is shipped because it is the one that was demonstrated.
 *
 * Against the ORIGINAL single-reference ranker the hybrid is +0.0783 with
 * p_holm 0.0711: the interval excludes zero but it does not clear correction
 * over nine comparisons. So this is a demonstrated improvement on what ships
 * today, and not a demonstrated improvement on what shipped before fusion.
 *
 * Usage:
 *   node scripts/build-ranking-models.mjs
 */

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

import { getRDKit } from "../server/rdkitLoader.js";
import { murckoScaffoldSmiles } from "../server/evolution/evolutionMurcko.js";
import {
  BINARY_FINGERPRINTS,
  binaryFingerprint,
} from "../server/benchmark/compoundFingerprints.js";
import {
  logisticFit,
  chooseLambdaByScaffoldCv,
  setBits,
} from "../server/benchmark/compoundModels.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

const REF_PACK = path.join(ROOT, "server", "data", "reference-ligands.json.gz");
const WEAK = path.join(ROOT, "benchmark", "docking", "data", "pack_weak_binders.json.gz");
const OUT = path.join(ROOT, "server", "data", "ranking-models.json.gz");

/** Matches the benchmark exactly: same fingerprint, same bit count. */
const FP = { ...BINARY_FINGERPRINTS.morgan_r2_2048, key: "morgan_r2_2048" };
const N_BITS = 2048;

/** Below this there is not enough of either class to fit anything meaningful. */
const MIN_ACTIVES = 8;
const MIN_NEGATIVES = 15;

/** Weights are rounded before shipping; 4 decimals is far finer than ranking needs. */
const WEIGHT_DECIMALS = 4;

function readGz(p) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString("utf8"));
}

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load.");

  for (const [label, p] of [["reference pack", REF_PACK], ["weak binders", WEAK]]) {
    if (!fs.existsSync(p)) {
      throw new Error(
        `missing ${label} at ${path.relative(ROOT, p)}. Run ` +
          "scripts/build-reference-ligands.mjs and " +
          "benchmark/docking/scripts/fetch_pack_weak_binders.mjs first. Refusing to " +
          "ship ranking models fitted on data that is not there."
      );
    }
  }

  const pack = readGz(REF_PACK);
  const weak = readGz(WEAK);

  const models = {};
  const skipped = {};
  let fitted = 0;

  for (const [symbol, actives] of Object.entries(pack.bySymbol || {})) {
    const negatives = weak.pool?.[symbol] || [];
    if (actives.length < MIN_ACTIVES || negatives.length < MIN_NEGATIVES) {
      skipped[symbol] = `${actives.length} actives, ${negatives.length} weak binders`;
      continue;
    }

    const rows = [
      ...actives.map(([, smiles]) => ({ smiles, label: 1 })),
      ...negatives.map(([, smiles]) => ({ smiles, label: 0 })),
    ];
    const fps = [];
    const labels = [];
    const scaffolds = [];
    for (const r of rows) {
      const fp = binaryFingerprint(RDKit, r.smiles, FP);
      if (!fp) continue;
      let scaf = r.smiles;
      try {
        const m = murckoScaffoldSmiles(RDKit, r.smiles);
        if (m && m.ok && m.smiles) scaf = m.smiles;
      } catch {
        /* fall back to the molecule itself, which forms its own group */
      }
      fps.push(fp);
      labels.push(r.label);
      scaffolds.push(scaf);
    }
    if (
      labels.filter((x) => x === 1).length < MIN_ACTIVES ||
      labels.filter((x) => x === 0).length < MIN_NEGATIVES
    ) {
      skipped[symbol] = "too few parseable structures";
      continue;
    }

    // Lambda is chosen by cross-validation whose folds are split by Murcko
    // scaffold, so it is not tuned against analogues of its own validation set.
    const pick = chooseLambdaByScaffoldCv(fps, labels, scaffolds, N_BITS);
    const model = logisticFit(fps, labels, N_BITS, pick.lambda);
    if (!model) {
      skipped[symbol] = "fit failed";
      continue;
    }

    // Ship only the bits the training data actually touched.
    const touched = new Set();
    for (const fp of fps) for (const b of setBits(fp)) if (b < N_BITS) touched.add(b);
    const w = {};
    for (const b of touched) {
      const v = Number(model.w[b].toFixed(WEIGHT_DECIMALS));
      if (v !== 0) w[b] = v;
    }

    models[symbol] = {
      b: Number(model.b.toFixed(WEIGHT_DECIMALS)),
      lambda: pick.lambda,
      n_actives: labels.filter((x) => x === 1).length,
      n_negatives: labels.filter((x) => x === 0).length,
      w,
    };
    fitted += 1;
    if (fitted % 25 === 0) process.stderr.write(`[models] fitted ${fitted}\n`);
  }

  if (!fitted) throw new Error("refusing to write an empty model pack");

  const out = {
    description:
      "L2 logistic regression over Morgan r2 2048-bit fingerprints, one model per " +
      "target, fitted on the reference pack's known actives against compounds measured " +
      "against the same target and found weak (pChEMBL < 5). Scored at request time and " +
      "rank-averaged with group fusion; see server/rankingModel.js. Weights are sparse: " +
      "bits unseen in training are omitted.",
    generated_at: new Date().toISOString(),
    generator: "scripts/build-ranking-models.mjs",
    fingerprint: "morgan_r2_2048",
    n_bits: N_BITS,
    min_actives: MIN_ACTIVES,
    min_negatives: MIN_NEGATIVES,
    n_models: fitted,
    n_skipped: Object.keys(skipped).length,
    skipped,
    models,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, zlib.gzipSync(Buffer.from(JSON.stringify(out)), { level: 9 }));
  process.stderr.write(
    `[models] wrote ${path.relative(ROOT, OUT)} — ${fitted} models, ` +
      `${Object.keys(skipped).length} skipped, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[models] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
