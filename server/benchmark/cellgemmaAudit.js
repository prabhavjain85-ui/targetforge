/**
 * Task 13 — is CellGemma's gene prior another attention measure?
 *
 * The logic lives here rather than in the task script because Jest, via
 * react-scripts, cannot parse `import.meta`, so nothing in a `.mjs` under
 * benchmark/docking/scripts/ is importable from a test. Every other
 * benchmark module in this directory is here for the same reason.
 *
 * WHAT THIS TASK IS FOR
 *
 * Three scores have now been withdrawn or never shipped in this repository
 * because the thing they measured turned out to be how much had already been
 * written about a gene: the hand-set novelty formula (below chance), the
 * gene-property feature set (worse than the evidence model), and the
 * prior-chemistry score (withdrawn when its features fell below the join
 * gate). The literature datatype score alone regresses on publication count
 * at R-squared 0.407. So the first question to ask of any new per-gene signal
 * is whether it is attention in a different coat.
 *
 * WHAT THIS TASK IS NOT FOR
 *
 * It does not measure whether CellGemma predicts clinical progression, and no
 * such measurement is possible on this benchmark. The retrospective scores
 * the 2021 -> 2026 window; CellGemma's backbone has a January 2025 data
 * cutoff and its perturbation fine-tuning sets include 2025 releases, so the
 * model has seen a large part of the outcome it would be asked to predict.
 * `retrospectiveEligibility` records that as a hard ineligibility with its
 * reason, so a later reader cannot mistake the absence of a performance
 * figure for an oversight.
 *
 * Nothing here may become a feature in a fitted model. The audit exists to
 * decide whether that question is even worth asking prospectively.
 */

/** CellGemma sources that postdate the 21.04 snapshot, with what they date to. */
export const POST_CUTOFF_SOURCES = [
  {
    source: "Gemma 4 E4B backbone pretraining",
    dates_to: "2025-01",
    evidence: "CellGemma report, Data availability: the backbone's pretraining data cutoff is January 2025.",
  },
  {
    source: "Tahoe-100M chemical perturbation screen",
    dates_to: "2025",
    evidence: "Released through the Arc Institute Virtual Cell Atlas after the Gemma 4 cutoff.",
  },
  {
    source: "Virtual Cell Challenge benchmark",
    dates_to: "2025",
    evidence: "The report names it as a 2025 benchmark, released after the backbone cutoff.",
  },
  {
    source: "WikiCrow literature-derived functional gene summaries",
    dates_to: "post-2021",
    evidence:
      "Literature-derived gene summaries carry knowledge of which genes became drug targets after 2021, which is the outcome this benchmark scores.",
  },
];

/**
 * The reason no progression figure is reported, in one place.
 *
 * Written as a sentence rather than a boolean alone, because a bare
 * `eligible: false` in an artifact invites someone to flip it.
 */
export const RETROSPECTIVE_INELIGIBILITY =
  "CellGemma cannot be scored on this retrospective at any coverage or " +
  "threshold. The benchmark predicts which 2021 targets acquired a clinical " +
  "or approved drug by 2026 using only predictors read from Open Targets " +
  "21.04 (2021-05-05). CellGemma's backbone pretraining runs to January 2025 " +
  "and its perturbation fine-tuning sets include 2025 releases, so the model " +
  "has already seen most of the outcome window. A feature derived from it " +
  "would leak the label, and Task 8's vintage rule - every feature source " +
  "must predate 2021-05-31 - rejects every one of its sources. The only " +
  "sound evaluation is prospective: freeze predictions before the outcomes " +
  "exist.";

/** Pearson correlation, or null where a series has no variance to correlate. */
export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3 || ys.length !== n) return null;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i += 1) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx === 0 || syy === 0) return null;
  return sxy / Math.sqrt(sxx * syy);
}

/** Mid-ranks, so ties do not bias the rank correlation. */
export function midRanks(values) {
  const idx = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array(values.length);
  let i = 0;
  while (i < idx.length) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j += 1;
    const rank = (i + j) / 2 + 1;
    for (let k = i; k <= j; k += 1) out[idx[k][1]] = rank;
    i = j + 1;
  }
  return out;
}

export function spearman(xs, ys) {
  if (xs.length < 3 || ys.length !== xs.length) return null;
  return pearson(midRanks(xs), midRanks(ys));
}

export function quantile(sortedAsc, q) {
  if (!sortedAsc.length) return null;
  const i = Math.min(sortedAsc.length - 1, Math.max(0, Math.floor(q * sortedAsc.length)));
  return sortedAsc[i];
}

/**
 * Count the "A functional B" edges in one gene's CellGemma context block.
 *
 * The block is upstream text. Lines that do not match the edge shape are
 * ignored rather than guessed at, and the count of ignored lines is returned
 * so a format change upstream shows up as a number instead of silently
 * reducing every gene's context to zero.
 */
export function parseContextBlock(block) {
  const text = String(block == null ? "" : block);
  let edges = 0;
  let unparsed = 0;
  const partners = new Set();
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(\S+)\s+functional\s+(\S+)$/);
    if (!m) {
      unparsed += 1;
      continue;
    }
    edges += 1;
    partners.add(m[1]);
    partners.add(m[2]);
  }
  return { edges, partners: partners.size, chars: text.length, unparsed };
}

/**
 * The audit.
 *
 * `contextBySymbol`  : Map<HGNC symbol, {edges, partners}> from CellGemma.
 * `diseases`         : the snapshot's disease records, each with `targets`.
 * `literatureR2`     : Task 4's measured R-squared for the literature feature
 *                      against log1p(publication count), read from that
 *                      artifact rather than written here. Task 7 shipped a
 *                      hardcoded cross-task figure once and it outlived the
 *                      run it came from.
 * `minJoinRate`      : Task 8's gate, passed in for the same reason.
 */
export function auditGeneContext({ contextBySymbol, diseases, literatureR2, minJoinRate }) {
  if (!(contextBySymbol instanceof Map) || contextBySymbol.size === 0) {
    throw new Error("auditGeneContext needs a non-empty Map of gene contexts");
  }
  if (typeof literatureR2 !== "number") {
    throw new Error(
      "literatureR2 must be read from benchmark/docking/results/task4_attention_control.json; " +
        "this task will not substitute a literal for another task's measurement"
    );
  }
  if (typeof minJoinRate !== "number") {
    throw new Error("minJoinRate must be read from the Task 8 artifact");
  }

  // ---------------------------------------------------------------------
  // Within disease. This is the comparison that matters: the benchmark's
  // baseline ranks targets inside one disease, so that is the ranking a new
  // signal would have to be distinguishable from.
  //
  // publicationCount_2021 is a property of the disease-target association,
  // not of the gene - Open Targets `literatureOcurrences` is per association.
  // An earlier version of this probe joined it by symbol alone and read
  // whichever disease came first for 17,071 of 18,443 symbols.
  // ---------------------------------------------------------------------
  const perDisease = [];
  let joinedRows = 0;
  let totalRows = 0;
  for (const d of diseases) {
    const xs = [];
    const ys = [];
    for (const t of d.targets || []) {
      totalRows += 1;
      const ctx = contextBySymbol.get(t.symbol);
      if (!ctx) continue;
      joinedRows += 1;
      xs.push(ctx.edges);
      ys.push(Number(t.publicationCount_2021) || 0);
    }
    const rho = spearman(xs, ys);
    if (rho === null) continue;
    perDisease.push({
      disease_id_2021: d.disease_id_2021,
      disease_name: d.disease_name,
      n_rows: xs.length,
      spearman_rho: Number(rho.toFixed(4)),
    });
  }
  if (!perDisease.length) {
    throw new Error("No disease produced a usable rank correlation; the join or the snapshot is wrong");
  }

  const rhos = perDisease.map((p) => p.spearman_rho).sort((a, b) => a - b);
  const joinRate = totalRows ? joinedRows / totalRows : 0;

  // ---------------------------------------------------------------------
  // Across genes. A gene-level quantity against a gene-level aggregate, with
  // the aggregation named, because summing attention over a disease panel is
  // a different quantity from attention for one disease.
  // ---------------------------------------------------------------------
  const pubTotal = new Map();
  const pubMax = new Map();
  for (const d of diseases) {
    for (const t of d.targets || []) {
      if (!t.symbol) continue;
      const p = Number(t.publicationCount_2021) || 0;
      pubTotal.set(t.symbol, (pubTotal.get(t.symbol) || 0) + p);
      pubMax.set(t.symbol, Math.max(pubMax.get(t.symbol) || 0, p));
    }
  }
  const symbols = [...pubTotal.keys()].filter((s) => contextBySymbol.has(s));
  const edges = symbols.map((s) => contextBySymbol.get(s).edges);
  const log1p = (x) => Math.log1p(Math.max(0, Number(x) || 0));

  const across = {};
  for (const [key, m] of [
    ["summed_over_panel_diseases", pubTotal],
    ["max_over_panel_diseases", pubMax],
  ]) {
    const pv = symbols.map((s) => m.get(s));
    const rho = spearman(edges, pv);
    const r = pearson(edges.map(log1p), pv.map(log1p));
    across[key] = {
      spearman_rho: rho === null ? null : Number(rho.toFixed(4)),
      log_log_pearson_r: r === null ? null : Number(r.toFixed(4)),
      r_squared: r === null ? null : Number((r * r).toFixed(4)),
    };
  }

  const worstCaseR2 = Math.max(
    ...Object.values(across).map((a) => (a.r_squared === null ? 0 : a.r_squared))
  );
  const medianRho = quantile(rhos, 0.5);

  return {
    join: {
      n_candidate_rows: totalRows,
      n_rows_joined: joinedRows,
      join_rate: Number(joinRate.toFixed(4)),
      min_join_rate: minJoinRate,
      clears_join_gate: joinRate >= minJoinRate,
      basis: "HGNC gene symbol",
    },
    within_disease: {
      n_diseases: perDisease.length,
      median_spearman_rho: medianRho,
      iqr: [quantile(rhos, 0.25), quantile(rhos, 0.75)],
      min: rhos[0],
      max: rhos[rhos.length - 1],
      share_above_0_3: Number((rhos.filter((r) => r > 0.3).length / rhos.length).toFixed(4)),
      share_above_0_5: Number((rhos.filter((r) => r > 0.5).length / rhos.length).toFixed(4)),
      per_disease: perDisease,
    },
    across_genes: {
      n_symbols: symbols.length,
      ...across,
    },
    attention_proxy_verdict: {
      // The comparator is Task 4's own literature feature. "Low" on its own
      // would be an assertion; low *against the thing this repo already calls
      // an attention proxy* is a measurement.
      comparator: "Task 4 literature datatype score, R-squared against log1p(publication_count)",
      comparator_r_squared: literatureR2,
      cellgemma_worst_case_r_squared: worstCaseR2,
      is_attention_proxy: worstCaseR2 >= literatureR2,
      note:
        worstCaseR2 >= literatureR2
          ? "CellGemma's gene context tracks publication count at least as closely as the literature score does, so it is an attention measure by the standard this repository already applies."
          : "CellGemma's gene context tracks publication count less closely than the literature score does, so it is not attention in a different coat. That clears a necessary condition and establishes nothing about whether it predicts progression.",
    },
    retrospective_eligibility: {
      eligible: false,
      reason: RETROSPECTIVE_INELIGIBILITY,
      post_cutoff_sources: POST_CUTOFF_SOURCES,
      only_valid_design: "prospective: predictions frozen and committed before the outcomes exist",
    },
  };
}
