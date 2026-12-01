# Task 4 — Does Open Targets Biology Predict Progression Beyond Attention?

Generated: 2026-11-30T18:40:13.636Z

Cohort 2 (`drugCount_2021 == 0`), Open Targets 21.04 (2021-05-05) → 26.09 (2026-09). Fitted on 151 training diseases (246906 pairs, 5020 positives); evaluated on 148 held-out diseases (222191 pairs, 5153 positives, base rate 0.023).

## Headline finding

**The biology features carry ranking signal beyond attention.** Adding the eight biology features to publication count moves held-out ROC-AUC by +0.016 (95% CI +0.010 to +0.022) and PR-AUC by +0.005 (95% CI +0.002 to +0.008), resampling pairs. The ROC-AUC interval excludes zero under both resampling schemes: resampling whole diseases it is +0.005 to +0.027, with the lower bound close to zero. PR-AUC holds under disease resampling too (+0.001 to +0.009). Publication count alone reaches ROC-AUC 0.666; with the biology features, 0.682. The biology features ALONE (M2, ROC-AUC 0.621) do not beat publication count under disease resampling, so they are a useful addition to attention, not a replacement for it.

## Table 1 — Nested models, held-out test diseases

| Model | Features | ROC-AUC | PR-AUC | precision@25 | recall@25 |
|---|---|---:|---:|---:|---:|
| `M0` | publication_count alone | **0.666** | **0.053** | 0.200 | 0.001 |
| `M1` | publication_count + 8 biology features | **0.682** | **0.058** | 0.440 | 0.002 |
| `M2` | 8 biology features alone | **0.621** | **0.037** | 0.040 | 0.000 |

Training-set figures, for reference (fitting diagnostics, not evidence):

| Model | ROC-AUC | PR-AUC | precision@25 | recall@25 |
|---|---:|---:|---:|---:|
| `M0` | 0.657 | 0.041 | 0.240 | 0.001 |
| `M1` | 0.677 | 0.051 | 0.360 | 0.002 |
| `M2` | 0.615 | 0.035 | 0.240 | 0.001 |

## Table 2 — Paired delta, held-out test diseases

Both models are rescored on the same resampled rows and the delta taken per resample (2000 resamples, seed 42). This is the interval that answers whether one model beats the other; two overlapping marginal CIs do not.

| Comparison | Metric | Delta | 95% CI on the delta | CI includes zero? |
|---|---|---:|---:|:---:|
| M1 vs M0 | ROC-AUC | **+0.016** | +0.010 to +0.022 | no |
| M1 vs M0 | PR-AUC | **+0.005** | +0.002 to +0.008 | no |
| M2 vs M0 | ROC-AUC | **−0.045** | −0.054 to −0.036 | no |
| M2 vs M0 | PR-AUC | **−0.016** | −0.020 to −0.014 | no |

## Table 2b — Same delta, resampling whole diseases

The held-out rows are not independent: they cluster into 147 diseases, and rows within a disease share both the disease base rate and its literature volume. Resampling pairs understates that variance. Resampling whole diseases is the conservative reading; at this cluster count it is also coarse.

| Comparison | Metric | Median delta | 95% CI on the delta | CI includes zero? |
|---|---|---:|---:|:---:|
| M1 vs M0 | ROC-AUC | +0.016 | +0.005 to +0.027 | no |
| M1 vs M0 | PR-AUC | +0.005 | +0.001 to +0.009 | no |
| M2 vs M0 | ROC-AUC | −0.045 | −0.066 to −0.025 | no |
| M2 vs M0 | PR-AUC | −0.016 | −0.022 to −0.011 | no |

## Table 3 — Residualised features

Each biology feature is regressed on `log1p(publication_count)` across the training diseases, and the held-out AUC of the residual is reported. A feature whose residual AUC collapses to chance was ranking by attention, not by biology.

| Feature | Variance explained by attention (R²) | Held-out ROC-AUC, raw | Held-out ROC-AUC, residualised |
|---|---:|---:|---:|
| `genetic_association` | 0.000 | 0.485 | **0.626** |
| `genetic_literature` | 0.002 | 0.501 | **0.336** |
| `somatic_mutation` | 0.001 | 0.529 | **0.683** |
| `overall` | 0.000 | 0.610 | **0.608** |
| `literature` | 0.407 | 0.654 | **0.473** |
| `affected_pathway` | 0.013 | 0.497 | **0.648** |
| `animal_model` | 0.002 | 0.504 | **0.659** |
| `rna_expression` | 0.044 | 0.465 | **0.602** |

## Table 4 — Fitted coefficients

| Feature | `M0` | `M1` | `M2` |
|---|---:|---:|---:|
| `log1p_pub_count` | 1.464 | 1.417 | — |
| `genetic_association` | — | 0.071 | 0.079 |
| `genetic_literature` | — | 0.002 | 0.003 |
| `somatic_mutation` | — | 0.672 | 0.684 |
| `overall` | — | 0.600 | 0.645 |
| `literature` | — | 0.237 | 0.318 |
| `affected_pathway` | — | -0.128 | -0.142 |
| `animal_model` | — | 0.027 | 0.028 |
| `rna_expression` | — | -0.062 | -0.067 |
| _(intercept)_ | -0.227 | -0.302 | -0.090 |

## Leakage controls

- Every predictor is read from the Open Targets 21.04 snapshot (2021-05-05). No quantity from any later release enters any model.
- Outcomes come only from 26.09.
- All three models and every residualisation regression are fitted on the 151 training diseases. The 148 held-out test diseases are used once, for evaluation.
- The split is by disease, not by target, so a target appearing in two diseases cannot straddle train and test.
- Bootstrap resamples pairs, and both models are rescored on the same resampled rows, so the delta CI is paired.

## Reproducing

```
node benchmark/docking/scripts/attention_control.mjs
```
