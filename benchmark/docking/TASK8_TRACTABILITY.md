# Task 8 — Do Pre-2021 Tractability Features Beat Attention?

Generated: 2026-11-30T18:56:38.649Z

Cohort 2 (`drugCount_2021 == 0`), Open Targets 21.04 (2021-05-05) → 26.09 (2026-09). Fitted on 151 training diseases (246906 pairs, 5020 positives); evaluated on 148 held-out diseases (222191 pairs, 5153 positives, base rate 0.023).

## Headline finding

**No public pre-2021 feature set tested here predicts clinical progression beyond attention.** Adding tractability, protein class, genetic constraint, essentiality and expression selectivity to publication count and the eight Open Targets biology features moves held-out ROC-AUC by +0.000 against publication count alone (95% CI −0.008 to +0.009), an interval that includes zero. Against M1 the delta is −0.016 (95% CI −0.022 to −0.008). No production score is promoted on this result.

## Table 1 — Feature vintage

Every source had to be shown to predate May 2021 before it could be used.

| Source | Release | Release date | Pre-cutoff | Evidence |
|---|---|---|:---:|---|
| Open Targets Platform 21.04 target ETL | `21.04` | 2021-05-05 | yes | The 21.04 release is the historical snapshot this retrospective is built on; its date is the release date itself. |
| gnomAD v2.1.1 loss-of-function constraint metrics by gene | `v2.1.1` | 2019-03-01 | yes | gnomAD 2.1.1 was released in March 2019, two years before the cutoff. |
| DepMap Public 21Q2 CRISPR gene effect (Chronos-corrected CERES) | `21Q2` | 2021-05-05 | yes | figshare article 14541774 'DepMap 21Q2 Public' carries published_date 2021-05-05T20:26:49Z, which is within May 2021 and is the latest release the brief permits. |
| GTEx v8 median gene TPM by tissue | `v8` | 2017-06-05 | yes | The GTEx v8 analysis freeze date 2017-06-05 is carried in the filename. |

No feature was skipped for an unestablished vintage.

## Table 2 — Join rates

Joined on Ensembl gene ID, except DepMap which joins on approved symbol. 469097 of 469097 cohort rows (100.0%) have a record in the 21.04 target ETL at all. A feature joining under 70% of targets is reported but excluded from the fitted model.

| Feature | Vintage | Joined | Join rate | Constant? | In model | Why excluded |
|---|---|---:|---:|:---:|:---:|---|
| `tract_sm_min_bucket` | ot_21_04 | 170326 | 36.3% | no | **no** | join rate 36.3% is below the 70% gate |
| `tract_ab_min_bucket` | ot_21_04 | 253245 | 54.0% | no | **no** | join rate 54.0% is below the 70% gate |
| `tract_sm_clinical_precedence` | ot_21_04 | 323521 | 69.0% | no | **no** | join rate 69.0% is below the 70% gate |
| `tract_ab_clinical_precedence` | ot_21_04 | 323521 | 69.0% | no | **no** | join rate 69.0% is below the 70% gate |
| `tract_sm_predicted_tractable` | ot_21_04 | 323521 | 69.0% | no | **no** | join rate 69.0% is below the 70% gate |
| `tract_sm_high_quality_compounds` | ot_21_04 | 323521 | 69.0% | no | **no** | join rate 69.0% is below the 70% gate |
| `tract_sm_genome_member` | ot_21_04 | 323521 | 69.0% | no | **no** | join rate 69.0% is below the 70% gate |
| `pli` | gnomad_v2_1_1 | 437557 | 93.3% | no | yes | — |
| `loeuf` | gnomad_v2_1_1 | 437557 | 93.3% | no | yes | — |
| `depmap_mean_gene_effect` | depmap_21q2 | 428021 | 91.2% | no | yes | — |
| `depmap_frac_dependent_lines` | depmap_21q2 | 428021 | 91.2% | no | yes | — |
| `depmap_common_essential` | depmap_21q2 | 428021 | 91.2% | no | yes | — |
| `gtex_tau` | gtex_v8 | 463061 | 98.7% | no | yes | — |
| `gtex_n_tissues_above_1tpm` | gtex_v8 | 466907 | 99.5% | no | yes | — |
| `protein_class_l1 (8 indicators)` | ot_21_04 | 132674 | 28.3% | no | **no** | join rate 28.3% is below the 70% gate |

## Table 3 — Nested models, held-out test diseases

| Model | Features | n features | ROC-AUC | PR-AUC | precision@25 | recall@25 |
|---|---|---:|---:|---:|---:|---:|
| `M0` | publication_count alone | 1 | **0.666** | **0.053** | 0.200 | 0.001 |
| `M1` | publication_count + 8 biology features | 9 | **0.682** | **0.058** | 0.440 | 0.002 |
| `M3` | publication_count + 8 biology features + tractability features | 16 | **0.666** | **0.060** | 0.360 | 0.002 |
| `M4` | publication_count + 8 biology features + gene-property features only (no effort proxies) | 16 | **0.666** | **0.060** | 0.360 | 0.002 |

Training-set figures (fitting diagnostics, not evidence):

| Model | ROC-AUC | PR-AUC |
|---|---:|---:|
| `M0` | 0.657 | 0.041 |
| `M1` | 0.677 | 0.051 |
| `M3` | 0.673 | 0.053 |
| `M4` | 0.673 | 0.053 |

## Table 4 — Paired deltas, resampling pairs

| Comparison | Metric | Delta | 95% CI on the delta | CI includes zero? |
|---|---|---:|---:|:---:|
| M3 vs M0 | ROC-AUC | **+0.000** | −0.008 to +0.009 | **yes** |
| M3 vs M0 | PR-AUC | **+0.007** | +0.003 to +0.011 | no |
| M3 vs M1 | ROC-AUC | **−0.016** | −0.022 to −0.008 | no |
| M3 vs M1 | PR-AUC | **+0.002** | +0.000 to +0.004 | no |
| M4 vs M0 | ROC-AUC | **+0.000** | −0.008 to +0.009 | **yes** |
| M4 vs M0 | PR-AUC | **+0.007** | +0.003 to +0.011 | no |
| M4 vs M1 (gene properties only) | ROC-AUC | **−0.016** | −0.022 to −0.008 | no |
| M4 vs M1 (gene properties only) | PR-AUC | **+0.002** | +0.000 to +0.004 | no |
| M1 vs M0 | ROC-AUC | **+0.016** | +0.010 to +0.022 | no |
| M1 vs M0 | PR-AUC | **+0.005** | +0.002 to +0.008 | no |

## Table 5 — Same deltas, resampling whole diseases

The held-out rows cluster into 147 diseases and are not independent. This is the conservative reading and it governs the headline.

| Comparison | Metric | Median delta | 95% CI on the delta | CI includes zero? |
|---|---|---:|---:|:---:|
| M3 vs M0 | ROC-AUC | +0.000 | −0.017 to +0.017 | **yes** |
| M3 vs M0 | PR-AUC | +0.007 | +0.002 to +0.012 | no |
| M3 vs M1 | ROC-AUC | −0.016 | −0.029 to −0.004 | no |
| M3 vs M1 | PR-AUC | +0.002 | +0.000 to +0.004 | no |
| M4 vs M0 | ROC-AUC | +0.000 | −0.017 to +0.017 | **yes** |
| M4 vs M0 | PR-AUC | +0.007 | +0.002 to +0.012 | no |

## Table 6 — Each feature alone, and which kind it is

`effort` features record medicinal chemistry or clinical work already done on the target; `biology` features are properties of the gene that hold whether or not anyone has studied it. Solo AUC is the held-out ROC-AUC of that one feature used as the whole ranker, with misses filled at zero. This table is the instrumentation that shows which kind carries the gain, and it is the reason the headline does not read as a win.

| Feature | Kind | Solo held-out ROC-AUC | In model |
|---|---|---:|:---:|
| `tract_sm_min_bucket` | effort | 0.691 | no |
| `tract_ab_min_bucket` | effort | 0.549 | no |
| `tract_sm_clinical_precedence` | effort | 0.512 | no |
| `tract_ab_clinical_precedence` | effort | 0.530 | no |
| `tract_sm_predicted_tractable` | effort | 0.689 | no |
| `tract_sm_high_quality_compounds` | effort | 0.765 | no |
| `tract_sm_genome_member` | effort | 0.683 | no |
| `pli` | biology | 0.601 | yes |
| `loeuf` | biology | 0.432 | yes |
| `depmap_mean_gene_effect` | biology | 0.499 | yes |
| `depmap_frac_dependent_lines` | biology | 0.541 | yes |
| `depmap_common_essential` | biology | 0.500 | yes |
| `gtex_tau` | biology | 0.473 | yes |
| `gtex_n_tissues_above_1tpm` | biology | 0.556 | yes |

## Table 7 — Residualised tractability features

Each feature regressed on `log1p(publication_count)` across the training diseases, with the held-out AUC of the residual reported. This matters most for the `effort` features, since those are themselves a measure of attention: if a feature's AUC survives residualisation it carries something publication count does not.

| Feature | Kind | R² vs attention | Raw AUC | Residualised AUC |
|---|---|---:|---:|---:|
| `pli` | biology | 0.001 | 0.589 | **0.540** |
| `loeuf` | biology | 0.000 | 0.404 | **0.402** |
| `depmap_mean_gene_effect` | biology | 0.000 | 0.503 | **0.512** |
| `depmap_frac_dependent_lines` | biology | 0.001 | 0.526 | **0.445** |
| `depmap_common_essential` | biology | 0.000 | 0.500 | **0.358** |
| `gtex_tau` | biology | 0.001 | 0.466 | **0.474** |
| `gtex_n_tissues_above_1tpm` | biology | 0.003 | 0.554 | **0.500** |

## Table 8 — Contribution per cancer / non-cancer stratum

Task 7 established that the held-out set is 9 cancers and effectively 1 non-cancer disease, and that every pooled figure is therefore an oncology result. DepMap CRISPR data in particular is cancer cell-line data, so its contribution is reported per stratum rather than pooled. Labelling: `benchmark/docking/data/disease_cancer_labels.json`. Models stay fitted on the full training set; only which held-out rows are scored changes.

| Stratum | Diseases | Pairs | Positives | M0 | M1 | M3 | M4 | M3 vs M1 (pairs) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| cancer | 59 | 111248 | 2258 | 0.663 | 0.709 | 0.721 | 0.721 | +0.012 (+0.001 to +0.023) |
| non_cancer | 89 | 110943 | 2895 | 0.666 | 0.669 | 0.628 | 0.628 | −0.041 (−0.052 to −0.031) |

### The DepMap and tractability features, solo, per stratum

| Feature | Kind | Solo AUC (cancer) | Solo AUC (non-cancer) |
|---|---|---:|---:|
| `pli` | biology | 0.654 | 0.541 |
| `loeuf` | biology | 0.352 | 0.440 |
| `depmap_mean_gene_effect` | biology | 0.475 | 0.522 |
| `depmap_frac_dependent_lines` | biology | 0.575 | 0.491 |
| `depmap_common_essential` | biology | 0.511 | 0.493 |
| `gtex_tau` | biology | 0.419 | 0.502 |
| `gtex_n_tissues_above_1tpm` | biology | 0.598 | 0.520 |

The non-cancer column is one disease. It is a count, not a comparison, and nothing should be concluded from the direction it points.

## Promotion decision

- Criterion: M3 must beat M0 with a paired CI excluding zero
- Beats M0, pair-level bootstrap: **no**
- Beats M0, disease-clustered bootstrap: **no**
- Criterion met: **no**
- Promoted to production: **no**

No production score was changed by this run. The criterion (M3 beats M0 with a CI excluding zero) is met, but it is met by features recording prior medicinal chemistry effort, not by gene properties: M4, which keeps only the gene properties, does not improve on M1 (CI includes zero). Promoting a score dominated by existing compound count would rank highest the targets the field has already chosen, which is the Goodhart failure this benchmark exists to catch.

## Leakage controls

- Every feature comes from a source dated before the May 2021 cutoff; each source's release date and the evidence for it are in `feature_source_vintage`.
- Features whose vintage could not be established were not built; see `features_skipped_at_build`.
- Outcomes come only from 26.09.
- All three models are fitted on the 151 training diseases; the 148 held-out diseases are used once, for evaluation.
- Fill values for failed joins are training-set medians, so no held-out value informs any fill.
- Features that are constant on the cohort are excluded and reported, so a model's feature count is not inflated by features that cannot contribute.

## Reproducing

```
node benchmark/docking/scripts/build_target_features.mjs
node benchmark/docking/scripts/tractability_models.mjs
```
