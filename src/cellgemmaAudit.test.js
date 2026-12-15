import fs from "fs";
import path from "path";
import zlib from "zlib";

import {
  auditGeneContext,
  parseContextBlock,
  pearson,
  spearman,
  midRanks,
  POST_CUTOFF_SOURCES,
  RETROSPECTIVE_INELIGIBILITY,
} from "../server/benchmark/cellgemmaAudit";

const repoRoot = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(repoRoot, p), "utf8");
const readGz = (p) =>
  JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(repoRoot, p))).toString("utf8"));

const report = JSON.parse(read("benchmark/docking/results/task13_cellgemma_audit.json"));
const asset = readGz("benchmark/docking/data/cellgemma_gene_context.json.gz");
const task4 = JSON.parse(read("benchmark/docking/results/task4_attention_control.json"));
const task8 = JSON.parse(read("benchmark/docking/results/task8_tractability.json"));
const md = read("benchmark/docking/TASK13_CELLGEMMA_AUDIT.md");

describe("the correlation helpers are correct, not just plausible", () => {
  test("Pearson matches a hand-computed case", () => {
    // r = 1 for a perfect increasing line, -1 reversed, and 0 for orthogonal.
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1, 10);
    expect(pearson([1, 2, 3, 4], [8, 6, 4, 2])).toBeCloseTo(-1, 10);
    // A series with no variance has no correlation to report, not zero.
    expect(pearson([1, 1, 1, 1], [1, 2, 3, 4])).toBeNull();
    expect(pearson([1, 2], [1, 2])).toBeNull();
  });

  test("mid-ranks average ties rather than ordering them arbitrarily", () => {
    // Ties at value 5 occupy ranks 2 and 3, so both get 2.5. Getting this
    // wrong inflates rho on the many genes that share an edge count.
    expect(midRanks([1, 5, 5, 9])).toEqual([1, 2.5, 2.5, 4]);
    expect(midRanks([7, 7, 7])).toEqual([2, 2, 2]);
  });

  test("Spearman is monotone-invariant where Pearson is not", () => {
    const xs = [1, 2, 3, 4, 5];
    const ys = xs.map((x) => Math.exp(x));
    expect(spearman(xs, ys)).toBeCloseTo(1, 10);
    expect(pearson(xs, ys)).toBeLessThan(1);
  });
});

describe("the context parser does not silently understate a gene", () => {
  test("counts edges and distinct partners", () => {
    const block = "A functional B\nA functional C\nB functional C\n";
    expect(parseContextBlock(block)).toMatchObject({ edges: 3, partners: 3, unparsed: 0 });
  });

  test("lines that do not match the edge shape are counted, not guessed at", () => {
    // If the upstream format changes, this count is what makes it visible.
    const block = "A functional B\nsome prose line\nA interacts B\n";
    const out = parseContextBlock(block);
    expect(out.edges).toBe(1);
    expect(out.unparsed).toBe(2);
  });

  test("an empty or absent block is zero rather than a crash", () => {
    expect(parseContextBlock("")).toMatchObject({ edges: 0, partners: 0 });
    expect(parseContextBlock(null)).toMatchObject({ edges: 0, partners: 0 });
    expect(parseContextBlock(undefined)).toMatchObject({ edges: 0, partners: 0 });
  });
});

describe("the audit refuses to invent its comparators", () => {
  const diseases = [
    {
      disease_id_2021: "EFO_1",
      disease_name: "d1",
      targets: [
        { symbol: "A", publicationCount_2021: 1 },
        { symbol: "B", publicationCount_2021: 5 },
        { symbol: "C", publicationCount_2021: 9 },
      ],
    },
  ];
  const ctx = new Map([
    ["A", { edges: 2, partners: 2 }],
    ["B", { edges: 6, partners: 5 }],
    ["C", { edges: 11, partners: 9 }],
  ]);

  test("it throws without Task 4's literature R-squared", () => {
    expect(() =>
      auditGeneContext({ contextBySymbol: ctx, diseases, minJoinRate: 0.7 })
    ).toThrow(/literatureR2 must be read/i);
  });

  test("it throws without Task 8's join gate", () => {
    expect(() =>
      auditGeneContext({ contextBySymbol: ctx, diseases, literatureR2: 0.4 })
    ).toThrow(/minJoinRate must be read/i);
  });

  test("it throws on an empty context map rather than reporting a null result", () => {
    expect(() =>
      auditGeneContext({
        contextBySymbol: new Map(),
        diseases,
        literatureR2: 0.4,
        minJoinRate: 0.7,
      })
    ).toThrow(/non-empty Map/i);
  });

  test("the verdict is a comparison against Task 4, not a bare threshold", () => {
    const out = auditGeneContext({
      contextBySymbol: ctx,
      diseases,
      literatureR2: 0.4073,
      minJoinRate: 0.7,
    });
    expect(out.attention_proxy_verdict.comparator_r_squared).toBe(0.4073);
    // This fixture is perfectly rank-correlated, so it IS an attention proxy
    // by the repository's own standard, and the verdict must say so.
    expect(out.within_disease.median_spearman_rho).toBeCloseTo(1, 4);
    expect(out.attention_proxy_verdict.is_attention_proxy).toBe(true);
  });

  test("a gene prior unrelated to attention comes out as not a proxy", () => {
    const flat = new Map([
      ["A", { edges: 7, partners: 7 }],
      ["B", { edges: 7, partners: 7 }],
      ["C", { edges: 7, partners: 7 }],
      ["D", { edges: 1, partners: 1 }],
    ]);
    const d2 = [
      {
        disease_id_2021: "EFO_2",
        disease_name: "d2",
        targets: [
          { symbol: "A", publicationCount_2021: 100 },
          { symbol: "B", publicationCount_2021: 3 },
          { symbol: "C", publicationCount_2021: 40 },
          { symbol: "D", publicationCount_2021: 70 },
        ],
      },
    ];
    const out = auditGeneContext({
      contextBySymbol: flat,
      diseases: d2,
      literatureR2: 0.4073,
      minJoinRate: 0.7,
    });
    expect(out.attention_proxy_verdict.is_attention_proxy).toBe(false);
  });
});

describe("Task 13 reports no performance figure, and says why", () => {
  test("the artifact carries no ROC-AUC or PR-AUC anywhere", () => {
    // The point of the task. A performance number appearing here would mean
    // somebody scored a model that has seen the outcome window.
    const text = JSON.stringify(report);
    expect(text).not.toMatch(/roc_auc/i);
    expect(text).not.toMatch(/pr_auc/i);
    expect(text).not.toMatch(/precision_at_/i);
    expect(md).not.toMatch(/ROC-AUC\s*[0-9]/);
  });

  test("retrospective eligibility is false with the reason spelled out", () => {
    const e = report.retrospective_eligibility;
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe(RETROSPECTIVE_INELIGIBILITY);
    expect(e.reason).toMatch(/January 2025/);
    expect(e.reason).toMatch(/leak the label/i);
    expect(e.only_valid_design).toMatch(/prospective/i);
    expect(md).toContain(e.reason);
  });

  test("every post-cutoff source is named with what it dates to", () => {
    expect(report.retrospective_eligibility.post_cutoff_sources).toEqual(POST_CUTOFF_SOURCES);
    expect(POST_CUTOFF_SOURCES.length).toBeGreaterThanOrEqual(4);
    for (const s of POST_CUTOFF_SOURCES) {
      expect(s.source.length).toBeGreaterThan(5);
      expect(s.dates_to).toMatch(/2021|2025/);
      expect(s.evidence.length).toBeGreaterThan(20);
    }
    // The vintage rule this collides with is Task 8's, and it still bites.
    for (const v of Object.values(task8.feature_source_vintage)) {
      expect(v.predates_cutoff).toBe(true);
      expect(v.release_date <= "2021-05-31").toBe(true);
    }
  });

  test("the model's own scope is recorded, including what it does not claim", () => {
    expect(report.model.licence).toBe("Apache-2.0");
    expect(report.model.what_it_predicts).toMatch(/transcriptional responses/i);
    expect(report.model.what_it_does_not_predict).toMatch(/drug approval|clinical success/i);
    expect(report.upstream_claims.join(" ")).toMatch(/cancer cell lines and immune cells/i);
  });
});

describe("the attention-proxy result traces to the artifacts it compares against", () => {
  test("the comparator is Task 4's measured literature R-squared, not a literal", () => {
    const lit = task4.residualised.find((r) => r.feature === "literature");
    expect(report.attention_proxy_verdict.comparator_r_squared).toBe(
      lit.regression_on_log1p_pub_count.r2
    );
  });

  test("the join gate is Task 8's, and CellGemma clears it", () => {
    expect(report.join.min_join_rate).toBe(task8.min_join_rate);
    expect(report.join.clears_join_gate).toBe(true);
    expect(report.join.join_rate).toBeGreaterThanOrEqual(task8.min_join_rate);
    expect(report.join.basis).toBe("HGNC gene symbol");
  });

  test("the verdict follows from the numbers rather than being asserted", () => {
    const v = report.attention_proxy_verdict;
    expect(v.is_attention_proxy).toBe(v.cellgemma_worst_case_r_squared >= v.comparator_r_squared);
    // As measured: well below the literature feature, so not a proxy.
    expect(v.is_attention_proxy).toBe(false);
    expect(v.cellgemma_worst_case_r_squared).toBeLessThan(v.comparator_r_squared);
    expect(v.note).toMatch(/establishes nothing about whether it predicts progression/i);
  });

  test("the within-disease comparison is per disease, not joined by symbol alone", () => {
    // The bug that invalidated the first run of this probe. publication count
    // is a disease-target quantity; a per-gene join reads an arbitrary one.
    const w = report.within_disease;
    expect(w.n_diseases).toBeGreaterThan(200);
    expect(w.per_disease.length).toBe(w.n_diseases);
    for (const p of w.per_disease.slice(0, 20)) {
      expect(p.disease_id_2021).toMatch(/^[A-Z]+_\d+$/);
      expect(p.n_rows).toBeGreaterThan(0);
      expect(Math.abs(p.spearman_rho)).toBeLessThanOrEqual(1);
    }
    expect(report.leakage_controls.join(" ")).toMatch(/17,071 of 18,443/);
  });

  test("the distribution is reported, not only its midpoint", () => {
    const w = report.within_disease;
    expect(w.iqr[0]).toBeLessThanOrEqual(w.median_spearman_rho);
    expect(w.median_spearman_rho).toBeLessThanOrEqual(w.iqr[1]);
    expect(w.min).toBeLessThanOrEqual(w.iqr[0]);
    expect(w.max).toBeGreaterThanOrEqual(w.iqr[1]);
    expect(md).toContain("IQR");
  });

  test("no outcome field is read", () => {
    const text = JSON.stringify(report);
    for (const field of [
      "acquired_disease_clinical",
      "acquired_global_from_zero",
      "drugCount_2026",
      "clinicalScore_2026",
    ]) {
      expect(text).not.toContain(field);
    }
  });
});

describe("the gene-context asset is derived, pinned and not a feature table", () => {
  test("it pins the upstream file by sha256 at a named revision", () => {
    expect(asset.provenance.model_id).toBe("google/cellgemma-e4b");
    expect(asset.provenance.model_revision).toMatch(/^[0-9a-f]{40}$/);
    expect(asset.provenance.source_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(asset.provenance.source_url).toContain(asset.provenance.model_revision);
    expect(asset.provenance.licence).toBe("Apache-2.0");
  });

  test("it holds derived counts, not the 31 MB upstream blob", () => {
    const bytes = fs.statSync(
      path.join(repoRoot, "benchmark/docking/data/cellgemma_gene_context.json.gz")
    ).size;
    expect(bytes).toBeLessThan(1_000_000);
    expect(asset.counts.n_genes).toBe(19881);
    expect(Object.keys(asset.context).length).toBe(asset.counts.n_genes);
    const [edges, partners] = asset.context.TP53 || [];
    expect(Number.isInteger(edges)).toBe(true);
    expect(Number.isInteger(partners)).toBe(true);
  });

  test("the parse did not silently fail", () => {
    expect(asset.counts.total_edges).toBeGreaterThan(100000);
    expect(asset.counts.unparsed_lines).toBeLessThan(asset.counts.total_edges);
  });

  test("the asset says on its own face that it is not a feature table", () => {
    expect(asset.not_a_feature).toMatch(/must not enter a fitted model/i);
    expect(asset.not_a_feature).toMatch(/January 2025/);
    expect(report.may_enter_a_fitted_model).toBe(false);
  });

  test("the raw upstream cache is gitignored, like the panel row cache", () => {
    const ignore = read(".gitignore");
    expect(ignore).toMatch(/\.cellgemma_cache/);
  });
});

describe("nothing in the app renders a CellGemma score", () => {
  // The Goodhart guard. A new model is exactly when a column gets added
  // because it is interesting rather than because it was measured.
  const surfaces = [
    "src/TargetDiscoveryPage.jsx",
    "src/NeglectScreenPage.jsx",
    "src/ValidationPage.jsx",
    "src/MethodologyPage.jsx",
    "src/shared/validationCopy.js",
    "src/reportExport.js",
    "server/noveltyScore.js",
    "server/neglectScreen.js",
  ];

  test("no user-facing surface mentions it at all yet", () => {
    for (const f of surfaces) {
      expect(read(f)).not.toMatch(/cellgemma/i);
    }
  });

  test("it is not a feature in any fitted model or shipped asset", () => {
    const assets = [
      "server/data/novelty/fitted-m1-weights.json",
      "server/data/novelty/fitted-simplex-weights.json",
      "server/data/novelty/fitted-repurposing-weights.json",
    ];
    for (const a of assets) {
      expect(read(a)).not.toMatch(/cellgemma|kg_sentences|gene_context/i);
    }
    const t8 = JSON.stringify(task8.feature_kinds) + JSON.stringify(task8.join_rates);
    expect(t8).not.toMatch(/cellgemma/i);
  });
});
