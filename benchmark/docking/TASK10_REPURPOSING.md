# Task 10 — Does the Repurposing Score Work?

Generated: 2026-12-17T17:14:37.241Z

cohort 1 — targets associated with disease D in 21.04 with no clinical drug for D; outcome is acquiring one by 26.09. Open Targets 21.04 (2021-05-05) → 26.09 (2026-09), fitted on 151 training diseases (286914 pairs, 4795 positives), evaluated on 148 held out (260446 pairs, 5363 positives, base rate 0.021).

## Headline finding

**Drug count is the signal, and the shipped score does not use it.** On the held-out diseases of cohort 1 (260446 target-disease pairs, 5363 positives), drug count alone reaches held-out ROC-AUC 0.894 (PR-AUC 0.188, precision@25 0.240), while the shipped `repurposingSignal` reaches 0.867 (PR-AUC 0.116, precision@25 0.400).

Drug count against the shipped score: +0.027 ROC-AUC (95% CI +0.024 to +0.030 resampling pairs, +0.014 to +0.042 resampling diseases), excluding zero under both. A single feature the shipped score caps at a 0.15 bonus beats the whole hand-weighted formula.

**It is not merely an attention effect.** Publication count alone reaches 0.695; drug count beats it by +0.199 (95% CI +0.190 to +0.208 pairs, +0.171 to +0.223 diseases), excluding zero under both. This was the load-bearing check: a well-drugged target attracts more trials, so drug count could have been popularity in disguise, as publication count largely was in Task 4. It is not.

Adding the eight Open Targets biology features to drug count alone helps: +0.029 (95% CI +0.026 to +0.032 pairs, +0.024 to +0.034 diseases). Publication count buys the same ground, and the two are substitutes rather than additive.

On top of drug count AND publication count they add nothing: R2 and R3 both reach 0.923 held-out ROC-AUC, a paired difference of −0.000 (95% CI −0.001 to +0.001 pairs, −0.003 to +0.003 diseases). R3's precision@25 reads 0.760 against 0.600, a difference of +0.160 with a 95% CI of −0.040 to +0.320, which includes zero. R2 is the model to ship: eight features that do not improve the ranking are eight features to maintain, and each one is a claim the interface would have to support.

**The one metric the shipped score wins, and why it does not change the answer.** The shipped score shows precision@25 0.400 against 0.600 for the recommended model, which looks like it finds more at the very top of the list. It is computed from 25 rows, so that gap is two target-disease pairs. A paired bootstrap on precision@25 puts the difference at +0.200 with a 95% CI of −0.080 to +0.560 — an interval several times wider than the gap and comfortably including zero. There is no evidence the shipped score is better at the top of the list, and strong evidence it is worse across the whole list.

**What this does not license.** Drug count ranks targets by how often the field has already drugged them elsewhere, which is a statement about where effort has gone, not about biology. It cannot say a repurposing hypothesis is correct, only that targets like it have historically entered the clinic for new indications more often. Cohort 1 is also the same panel Task 7 stratified — 59 held-out cancers against 89 non-cancer — so the oncology scope limit applies here exactly as it does to the neglect screen.

## Table 1 — Held-out performance

| Model | What it is | ROC-AUC | PR-AUC | precision@25 | recall@25 |
|---|---|---:|---:|---:|---:|
| `R0` | publication count alone | **0.695** | 0.059 | 0.120 | 0.001 |
| `R1` | drug count alone | **0.894** | 0.188 | 0.240 | 0.001 |
| `R2` | drug count + publication count | **0.923** | 0.208 | 0.600 | 0.003 |
| `R3` | drug count + publication count + 8 biology features | **0.923** | 0.214 | 0.760 | 0.004 |
| `RS` | shipped repurposingSignal (not fitted) | **0.867** | 0.116 | 0.400 | 0.002 |

The shipped score gives drug count bonus capped at 0.15, via min(0.15, log1p(drugCount) * 0.035). Tractability joined 74.2% of held-out targets; where absent, no boost is applied, as in production.

## Table 2 — Paired deltas

| Comparison | Metric | Delta | 95% CI (pairs) | 95% CI (diseases) |
|---|---|---:|---:|---:|
| drug count vs publication count | ROC-AUC | **+0.199** | +0.190 to +0.208 | +0.171 to +0.223 |
| drug count vs publication count | PR-AUC | **+0.129** | +0.120 to +0.136 | +0.101 to +0.156 |
| drug count vs shipped score | ROC-AUC | **+0.027** | +0.024 to +0.030 | +0.014 to +0.042 |
| drug count vs shipped score | PR-AUC | **+0.072** | +0.064 to +0.078 | +0.044 to +0.093 |
| + biology vs drug count | ROC-AUC | **+0.029** | +0.026 to +0.032 | +0.024 to +0.034 |
| + biology vs drug count | PR-AUC | **+0.026** | +0.023 to +0.029 | +0.020 to +0.031 |
| + biology vs shipped score | ROC-AUC | **+0.056** | +0.054 to +0.058 | +0.042 to +0.071 |
| + biology vs shipped score | PR-AUC | **+0.098** | +0.090 to +0.104 | +0.068 to +0.119 |
| + publications vs drug count | ROC-AUC | **+0.029** | +0.026 to +0.032 | +0.024 to +0.035 |
| + publications vs drug count | PR-AUC | **+0.020** | +0.018 to +0.022 | +0.015 to +0.025 |

## Table 3 — Per stratum

Cohort 1 is the same 15-cancer / 7-non-cancer panel Task 7 stratified, so the oncology scope limit applies here too.

| Stratum | Diseases | Pairs | Positives | R0 | R1 | RS | drug count vs shipped (pairs) |
|---|---:|---:|---:|---:|---:|---:|---:|
| cancer | 59 | 128517 | 3227 | 0.713 | 0.898 | 0.846 | +0.053 (+0.049 to +0.058) |
| non_cancer | 89 | 131929 | 2136 | 0.673 | 0.891 | 0.887 | +0.004 (−0.001 to +0.009) incl. 0 |

## Table 4 — Fitted coefficients

| Feature | `R0` | `R1` | `R2` | `R3` |
|---|---:|---:|---:|---:|
| `log1p_drug_count` | — | 4.569 | 4.498 | 4.485 |
| `log1p_pub_count` | 1.657 | — | 1.289 | 1.255 |
| `genetic_association` | — | — | — | 0.076 |
| `genetic_literature` | — | — | — | -0.004 |
| `somatic_mutation` | — | — | — | 0.263 |
| `overall` | — | — | — | 0.431 |
| `literature` | — | — | — | 0.155 |
| `affected_pathway` | — | — | — | 0.180 |
| `animal_model` | — | — | — | 0.029 |
| `rna_expression` | — | — | — | -0.046 |

## Recommendation

- Drug count beats attention: **yes**
- Drug count beats the shipped score: **yes**
- Biology features add over drug count: **yes**
- Model to ship: **`R2`** — drug count + publication count

## Leakage controls

- Predictors come only from the Open Targets 21.04 snapshot; outcomes only from 26.09.
- All four fitted models are fitted on the 151 training diseases; the 148 held-out diseases are scored once.
- The shipped score is not fitted at all, so it has no opportunity to learn the held-out data.
- The split is by disease, so a target appearing in two diseases cannot straddle train and test.
- Deltas are reported under both pair-level and disease-level resampling, with the disease-level interval governing the conclusions.

## Reproducing

```
node benchmark/docking/scripts/repurposing_validation.mjs
```
