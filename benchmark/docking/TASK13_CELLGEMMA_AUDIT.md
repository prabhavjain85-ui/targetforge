# Task 13 — CellGemma: Attention-Proxy Audit

Generated 2026-12-02T07:59:43.208Z by `benchmark/docking/scripts/cellgemma_attention_audit.mjs`.

## What this task does and does not report

**There is no ROC-AUC in this report, and that is the finding.** CellGemma cannot be scored on this retrospective. The reason is recorded in full below.

## 1. Is CellGemma's gene prior another attention measure?

CellGemma conditions each gene on a functional-interaction neighbourhood. Neighbourhood size is compared with Open Targets 21.04 publication count. Both are present-tense quantities, so no outcome is involved and nothing leaks.

Joined on HGNC symbol: **523748 of 547360** candidate rows (95.7%), against the Task 8 join gate of 70% — clears it.

### Within disease

The comparison that matters, because the benchmark's baseline ranks targets inside one disease. Spearman per disease, over the panel.

| | |
|---|---:|
| Diseases measured | 299 |
| Median Spearman rho | **0.1218** |
| IQR | 0.0789 to 0.1710 |
| Min / max | -0.1168 / 0.3610 |
| Share above 0.3 | 0.7% |
| Share above 0.5 | 0.0% |

### Across genes

n = 18443 joined symbols. Aggregation is named, because attention summed over a disease panel is a different quantity from attention for one disease.

| Publication count | Spearman rho | log–log R² |
|---|---:|---:|
| Summed over panel diseases | 0.2266 | 0.0652 |
| Max over panel diseases | 0.2162 | 0.0569 |

### Verdict

Against the comparator this repository already treats as an attention proxy — Task 4 literature datatype score, R-squared against log1p(publication_count), R² **0.4073** — CellGemma's worst case is R² **0.0652**.

**It is not an attention proxy.** CellGemma's gene context tracks publication count less closely than the literature score does, so it is not attention in a different coat. That clears a necessary condition and establishes nothing about whether it predicts progression.

## 2. Why no progression figure is reported

CellGemma cannot be scored on this retrospective at any coverage or threshold. The benchmark predicts which 2021 targets acquired a clinical or approved drug by 2026 using only predictors read from Open Targets 21.04 (2021-05-05). CellGemma's backbone pretraining runs to January 2025 and its perturbation fine-tuning sets include 2025 releases, so the model has already seen most of the outcome window. A feature derived from it would leak the label, and Task 8's vintage rule - every feature source must predate 2021-05-31 - rejects every one of its sources. The only sound evaluation is prospective: freeze predictions before the outcomes exist.

| Source | Dates to | Why it matters |
|---|---|---|
| Gemma 4 E4B backbone pretraining | 2025-01 | CellGemma report, Data availability: the backbone's pretraining data cutoff is January 2025. |
| Tahoe-100M chemical perturbation screen | 2025 | Released through the Arc Institute Virtual Cell Atlas after the Gemma 4 cutoff. |
| Virtual Cell Challenge benchmark | 2025 | The report names it as a 2025 benchmark, released after the backbone cutoff. |
| WikiCrow literature-derived functional gene summaries | post-2021 | Literature-derived gene summaries carry knowledge of which genes became drug targets after 2021, which is the outcome this benchmark scores. |

Only valid design: **prospective: predictions frozen and committed before the outcomes exist**.

## 3. What CellGemma claims, from its own report

- Trained on more than 564 million single-cell profiles as 500 billion tokens; fine-tuned on 10 datasets spanning 15,905 perturbations across 235 cell lines and 20 tissue lineages.
- Recovers 49% of achievable biological signal on differential expression correlation, against 33% for a population-mean baseline and 31% for the best broad-coverage published model, across 32 held-out settings.
- The report's own stated limitation: training data are concentrated in cancer cell lines and immune cells, leaving broader tissue and disease generalization insufficiently characterized.
- That limitation matches this repository's Task 7 finding about its own evidence model, which is oncology-specific: both are constrained to cancer, and both say so.

## Reproducing

```
node scripts/build-cellgemma-gene-context.mjs
node benchmark/docking/scripts/cellgemma_attention_audit.mjs
```
