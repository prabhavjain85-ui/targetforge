# Task 19 — The Shipped Ranker on the Library It Actually Screens

Generated 2026-12-23T09:23:50.751Z by `benchmark/docking/scripts/task19_clinical_library_screen.mjs`.

## Why

Every figure behind the shipped ranker was measured on ChEMBL compounds. The library screen runs against 9409 clinical and investigational drugs, a different chemical population, and nothing measured so far said how a fitted model behaves there. That was the largest untested assumption in what shipped.

## Result

56 targets with at least 5 held-out clinical positives.

| ranker | ROC-AUC | 95% CI | BEDROC(20) | EF@1% | EF@5% |
|---|---:|---|---:|---:|---:|
| single reference (18 targets) | **0.7440** | [0.656, 0.826] | 0.3515 | 25.15 | 7.52 |
| group fusion | **0.9411** | [0.919, 0.958] | 0.7293 | 63.68 | 15.60 |
| supervised model | **0.7960** | [0.758, 0.832] | 0.4520 | 34.14 | 9.88 |
| hybrid (shipped) | **0.8948** | [0.870, 0.917] | 0.6017 | 47.43 | 13.12 |

| comparison | Δ ROC-AUC | 95% CI | p_holm | |
|---|---:|---|---:|---|
| hybrid vs fusion (56) | -0.0462 | [-0.0624, -0.0314] | 0.0004 | the reverse is demonstrated |
| hybrid vs single (18) | +0.1674 | [+0.0847, +0.2539] | 0.0004 | demonstrated |
| fusion vs single (18) | +0.2029 | [+0.1210, +0.2933] | 0.0004 | demonstrated |
| model vs fusion (56) | -0.1450 | [-0.1801, -0.1117] | 0.0004 | the reverse is demonstrated |

## How positives and negatives were defined

**Positives:** library compounds ChEMBL records at pChEMBL >= 6 against the target

**Negatives:** every other library compound. Some were never tested against the target, so a few are false negatives; absolute figures are therefore a floor rather than a point estimate. This is the situation a user screening a library is in.

**Hold-out:** every compound present in the library is removed from the model's training data and the model refitted, so no positive was trained on. Reference ligands for fusion are likewise the training actives only.

EF@1% is meaningful here: 1% of 9409 compounds is 94, against 0.68 on the benchmark panels where the metric had to be discarded.

## 151 targets skipped

- 140 — N library positives, need N
- 11 — after removing library compounds: N actives, N weak binders

## Reproducing

```
node benchmark/docking/scripts/task19_clinical_library_screen.mjs
```
