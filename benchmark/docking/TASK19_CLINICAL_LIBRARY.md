# Task 19 — The Shipped Ranker on the Library It Actually Screens

Generated 2026-12-23T07:28:14.326Z by `benchmark/docking/scripts/task19_clinical_library_screen.mjs`.

## Why

Every figure behind the shipped ranker was measured on ChEMBL compounds. The library screen runs against 9409 clinical and investigational drugs, a different chemical population, and nothing measured so far said how a fitted model behaves there. That was the largest untested assumption in what shipped.

## Result

16 targets with at least 5 held-out clinical positives.

| ranker | ROC-AUC | 95% CI | BEDROC(20) | EF@1% | EF@5% |
|---|---:|---|---:|---:|---:|
| single reference | **0.6881** | [0.580, 0.791] | 0.2776 | 15.67 | 6.24 |
| group fusion | **0.9357** | [0.899, 0.967] | 0.7329 | 65.69 | 15.76 |
| supervised model | **0.8389** | [0.779, 0.897] | 0.5465 | 41.97 | 12.01 |
| hybrid (shipped) | **0.9112** | [0.872, 0.948] | 0.6626 | 55.99 | 14.46 |

| comparison | Δ ROC-AUC | 95% CI | p_holm | |
|---|---:|---|---:|---|
| hybrid vs fusion | -0.0245 | [-0.0493, -0.0003] | 0.0476 | not demonstrated |
| hybrid vs single | +0.2231 | [+0.1334, +0.3154] | 0.0004 | demonstrated |
| fusion vs single | +0.2476 | [+0.1539, +0.3459] | 0.0004 | demonstrated |
| model vs fusion | -0.0967 | [-0.1443, -0.0506] | 0.0004 | not demonstrated |

## How positives and negatives were defined

**Positives:** library compounds ChEMBL records at pChEMBL >= 6 against the target

**Negatives:** every other library compound. Some were never tested against the target, so a few are false negatives; absolute figures are therefore a floor rather than a point estimate. This is the situation a user screening a library is in.

**Hold-out:** every compound present in the library is removed from the model's training data and the model refitted, so no positive was trained on. Reference ligands for fusion are likewise the training actives only.

EF@1% is meaningful here: 1% of 9409 compounds is 94, against 0.68 on the benchmark panels where the metric had to be discarded.

## 44 targets skipped

- 44 — N library positives, need N

## Reproducing

```
node benchmark/docking/scripts/task19_clinical_library_screen.mjs
```
