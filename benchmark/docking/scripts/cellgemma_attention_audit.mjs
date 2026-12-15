#!/usr/bin/env node
/**
 * Task 13 — CellGemma: attention-proxy audit, and why it cannot be scored here
 * (`benchmark/docking/scripts/cellgemma_attention_audit.mjs`)
 *
 * CellGemma (Google DeepMind, 2026-12-01, Apache-2.0, google/cellgemma-e4b) is
 * an autoregressive model that predicts transcriptional responses to
 * small-molecule, genetic, cytokine and clinical perturbations. It is not a
 * target-selection model: its own report makes no claim about drug approval or
 * clinical success, and its prospective validation raised GPNMB surface
 * expression to sensitise thyroid carcinoma cells to CAR T cells.
 *
 * This task answers one question and refuses another.
 *
 * ANSWERED — is CellGemma's per-gene prior another attention measure?
 *   Three scores in this repository have failed because what they measured
 *   turned out to be publication count wearing a different hat. CellGemma
 *   conditions each gene on a functional-interaction neighbourhood
 *   (`kg_sentences.json`). The size of that neighbourhood is compared with
 *   Open Targets 21.04 publication count, within disease and across genes.
 *   Both quantities are present-tense; no outcome enters, so there is nothing
 *   to leak.
 *
 * REFUSED — does CellGemma predict clinical progression?
 *   Not measurable on this benchmark, and the task says so rather than
 *   reporting a number it cannot stand behind. The retrospective predicts the
 *   2021 -> 2026 window from predictors read at 2021-05-05. CellGemma's
 *   backbone pretraining runs to January 2025 and its perturbation
 *   fine-tuning sets include 2025 releases, so it has seen most of that
 *   window. Task 8's vintage rule rejects every one of its sources.
 *
 * The output therefore has no ROC-AUC in it. That is the finding, not a gap.
 *
 * Usage: node benchmark/docking/scripts/cellgemma_attention_audit.mjs
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

import { decodeSnapshot } from "../../../server/benchmark/snapshotCodec.js";
import {
  auditGeneContext,
  POST_CUTOFF_SOURCES,
} from "../../../server/benchmark/cellgemmaAudit.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "../../..");

const CONTEXT_ASSET = path.join(
  REPO_ROOT,
  "benchmark/docking/data/cellgemma_gene_context.json.gz"
);
const SNAPSHOT = path.join(
  REPO_ROOT,
  "benchmark/docking/data/task3_ot_21_04_retrospective_snapshot.json.gz"
);
const TASK4 = path.join(REPO_ROOT, "benchmark/docking/results/task4_attention_control.json");
const TASK8 = path.join(REPO_ROOT, "benchmark/docking/results/task8_tractability.json");
const OUT_JSON = path.join(REPO_ROOT, "benchmark/docking/results/task13_cellgemma_audit.json");
const OUT_MD = path.join(REPO_ROOT, "benchmark/docking/TASK13_CELLGEMMA_AUDIT.md");

const readGz = (p) => JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString("utf8"));
const readJson = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
const rel = (p) => path.relative(REPO_ROOT, p).replace(/\\/g, "/");

function fmt(x, dp = 4) {
  if (x === null || x === undefined) return "—";
  return Number(x).toFixed(dp);
}

function renderMarkdown(report) {
  const L = [];
  const w = report.within_disease;
  const a = report.across_genes;
  const v = report.attention_proxy_verdict;

  L.push("# Task 13 — CellGemma: Attention-Proxy Audit");
  L.push("");
  L.push(`Generated ${report.generated_at} by \`${report.generator}\`.`);
  L.push("");
  L.push("## What this task does and does not report");
  L.push("");
  L.push(
    "**There is no ROC-AUC in this report, and that is the finding.** CellGemma cannot be " +
      "scored on this retrospective. The reason is recorded in full below."
  );
  L.push("");
  L.push("## 1. Is CellGemma's gene prior another attention measure?");
  L.push("");
  L.push(
    "CellGemma conditions each gene on a functional-interaction neighbourhood. Neighbourhood " +
      "size is compared with Open Targets 21.04 publication count. Both are present-tense " +
      "quantities, so no outcome is involved and nothing leaks."
  );
  L.push("");
  L.push(`Joined on HGNC symbol: **${report.join.n_rows_joined} of ${report.join.n_candidate_rows}** candidate rows (${(report.join.join_rate * 100).toFixed(1)}%), against the Task 8 join gate of ${(report.join.min_join_rate * 100).toFixed(0)}% — ${report.join.clears_join_gate ? "clears it" : "below it"}.`);
  L.push("");
  L.push("### Within disease");
  L.push("");
  L.push(
    "The comparison that matters, because the benchmark's baseline ranks targets inside one " +
      "disease. Spearman per disease, over the panel."
  );
  L.push("");
  L.push("| | |");
  L.push("|---|---:|");
  L.push(`| Diseases measured | ${w.n_diseases} |`);
  L.push(`| Median Spearman rho | **${fmt(w.median_spearman_rho)}** |`);
  L.push(`| IQR | ${fmt(w.iqr[0])} to ${fmt(w.iqr[1])} |`);
  L.push(`| Min / max | ${fmt(w.min)} / ${fmt(w.max)} |`);
  L.push(`| Share above 0.3 | ${(w.share_above_0_3 * 100).toFixed(1)}% |`);
  L.push(`| Share above 0.5 | ${(w.share_above_0_5 * 100).toFixed(1)}% |`);
  L.push("");
  L.push("### Across genes");
  L.push("");
  L.push(`n = ${a.n_symbols} joined symbols. Aggregation is named, because attention summed over a disease panel is a different quantity from attention for one disease.`);
  L.push("");
  L.push("| Publication count | Spearman rho | log–log R² |");
  L.push("|---|---:|---:|");
  L.push(
    `| Summed over panel diseases | ${fmt(a.summed_over_panel_diseases.spearman_rho)} | ${fmt(a.summed_over_panel_diseases.r_squared)} |`
  );
  L.push(
    `| Max over panel diseases | ${fmt(a.max_over_panel_diseases.spearman_rho)} | ${fmt(a.max_over_panel_diseases.r_squared)} |`
  );
  L.push("");
  L.push("### Verdict");
  L.push("");
  L.push(
    `Against the comparator this repository already treats as an attention proxy — ${v.comparator}, ` +
      `R² **${v.comparator_r_squared}** — CellGemma's worst case is R² **${v.cellgemma_worst_case_r_squared}**.`
  );
  L.push("");
  L.push(`**${v.is_attention_proxy ? "It is an attention proxy." : "It is not an attention proxy."}** ${v.note}`);
  L.push("");
  L.push("## 2. Why no progression figure is reported");
  L.push("");
  L.push(report.retrospective_eligibility.reason);
  L.push("");
  L.push("| Source | Dates to | Why it matters |");
  L.push("|---|---|---|");
  for (const s of report.retrospective_eligibility.post_cutoff_sources) {
    L.push(`| ${s.source} | ${s.dates_to} | ${s.evidence} |`);
  }
  L.push("");
  L.push(`Only valid design: **${report.retrospective_eligibility.only_valid_design}**.`);
  L.push("");
  L.push("## 3. What CellGemma claims, from its own report");
  L.push("");
  for (const c of report.upstream_claims) L.push(`- ${c}`);
  L.push("");
  L.push("## Reproducing");
  L.push("");
  L.push("```");
  L.push("node scripts/build-cellgemma-gene-context.mjs");
  L.push("node benchmark/docking/scripts/cellgemma_attention_audit.mjs");
  L.push("```");
  L.push("");
  return L.join("\n");
}

function main() {
  const asset = readGz(CONTEXT_ASSET);
  const snapshot = decodeSnapshot(readGz(SNAPSHOT));
  const task4 = readJson(TASK4);
  const task8 = readJson(TASK8);

  const litRow = (task4.residualised || []).find((r) => r.feature === "literature");
  if (!litRow) {
    throw new Error(
      `Could not read the literature feature's residualisation from ${rel(TASK4)}. Task 13 ` +
        "quotes it as its comparator and will not substitute a literal."
    );
  }

  const contextBySymbol = new Map(
    Object.entries(asset.context).map(([sym, [edges, partners]]) => [sym, { edges, partners }])
  );

  const audit = auditGeneContext({
    contextBySymbol,
    diseases: snapshot.diseases,
    literatureR2: litRow.regression_on_log1p_pub_count.r2,
    minJoinRate: task8.min_join_rate,
  });

  const report = {
    task: "Task 13 — CellGemma attention-proxy audit",
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/cellgemma_attention_audit.mjs",
    question:
      "Is CellGemma's per-gene prior another measure of how much has been written about a gene? " +
      "And can CellGemma be scored on this retrospective at all?",
    model: {
      id: asset.provenance.model_id,
      revision: asset.provenance.model_revision,
      licence: asset.provenance.licence,
      published: "2026-12-01",
      what_it_predicts:
        "transcriptional responses to small-molecule, genetic, cytokine and clinical perturbations",
      what_it_does_not_predict:
        "drug approval, clinical success, or whether a target will yield an approved drug — its report makes no such claim",
    },
    /** Quoted from the CellGemma report, so the comparison is not hearsay. */
    upstream_claims: [
      "Trained on more than 564 million single-cell profiles as 500 billion tokens; fine-tuned on 10 datasets spanning 15,905 perturbations across 235 cell lines and 20 tissue lineages.",
      "Recovers 49% of achievable biological signal on differential expression correlation, against 33% for a population-mean baseline and 31% for the best broad-coverage published model, across 32 held-out settings.",
      "The report's own stated limitation: training data are concentrated in cancer cell lines and immune cells, leaving broader tissue and disease generalization insufficiently characterized.",
      "That limitation matches this repository's Task 7 finding about its own evidence model, which is oncology-specific: both are constrained to cancer, and both say so.",
    ],
    source_files: [
      rel(CONTEXT_ASSET),
      rel(SNAPSHOT),
      rel(TASK4),
      rel(TASK8),
    ],
    ...audit,
    /**
     * This task may not become a feature. Recorded in the artifact because a
     * boolean in a comment does not survive a refactor.
     */
    may_enter_a_fitted_model: false,
    leakage_controls: [
      "No outcome field is read: the audit touches publicationCount_2021 and nothing from 26.09.",
      "publicationCount_2021 is a disease-target quantity, so the within-disease comparison is computed per disease rather than joined by gene symbol alone. An earlier version of this probe made that mistake and read whichever disease came first for 17,071 of 18,443 symbols.",
      "The comparator R-squared and the join gate are read from the Task 4 and Task 8 artifacts, never written here.",
      "The upstream file is pinned by sha256 at a named model revision, so the numbers cannot shift under the artifact.",
    ],
  };

  fs.writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
  fs.writeFileSync(OUT_MD, renderMarkdown(report));

  const v = report.attention_proxy_verdict;
  process.stdout.write(
    `[task13] join ${(report.join.join_rate * 100).toFixed(1)}% (gate ${(report.join.min_join_rate * 100).toFixed(0)}%), ` +
      `within-disease median rho ${fmt(report.within_disease.median_spearman_rho)}, ` +
      `worst-case R2 ${v.cellgemma_worst_case_r_squared} vs literature ${v.comparator_r_squared}\n`
  );
  process.stdout.write(
    `[task13] attention proxy: ${v.is_attention_proxy ? "YES" : "NO"}; ` +
      "retrospective eligibility: NO (training window covers the outcome window)\n"
  );
  process.stdout.write(`[task13] wrote ${rel(OUT_JSON)} and ${rel(OUT_MD)}\n`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) main();

export { main as runCellgemmaAudit };
