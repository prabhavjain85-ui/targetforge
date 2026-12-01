# Task 11 — Does a different model class beat the shipped logistic?

Generated 2026-11-30T20:49:44.352Z

> **Finding:** L_tuned_vs_L_base, GBDT_vs_L_base beats the shipped model with a disease-clustered interval excluding zero.

## Protocol

- Cohort: Cohort 2 — targets with drugCount_2021 === 0; label `acquired_global_from_zero`.
- Train 246906 rows / 5020 positives; held out 222191 rows / 5153 positives.
- 10-fold disease-grouped CV within the 151 training diseases; the held-out diseases are scored once per model after selection.
- Ship rule: disease-clustered paired CI must exclude zero, the same bar Task 8 used when it declined to ship a compound-count score.
- 2000 bootstrap resamples, seed 42.

## Held-out performance

| Model | ROC-AUC | PR-AUC | precision@25 |
| --- | ---: | ---: | ---: |
| `L_base` — committed logistic (Task 4 M1), reproduced | 0.682 | 0.058 | 0.440 |
| `L_tuned` — standardised converged logistic, L2 0.05 by grouped CV | 0.692 | 0.062 | 0.440 |
| `GBDT` — gradient-boosted trees, depth 2 / 100 rounds / lr 0.05 by grouped CV | 0.696 | 0.062 | 0.440 |

## Paired difference against the shipped model

| Comparison | Delta ROC-AUC | 95% CI (pairs) | 95% CI (diseases) | Ship? |
| --- | ---: | ---: | ---: | --- |
| L tuned vs L base | +0.010 | +0.008 to +0.012 | +0.005 to +0.017 | **yes** |
| GBDT vs L base | +0.014 | +0.012 to +0.017 | +0.009 to +0.021 | **yes** |

The disease-level interval governs. Rows cluster into diseases, so the pair-level interval is the optimistic one and is shown only for comparison.

## Hyperparameter selection (training diseases only)

Logistic L2 grid [0.0005,0.002,0.01,0.05,0.2,1] — chosen **0.05**.

| L2 | grouped-CV mean ROC-AUC | folds |
| ---: | ---: | ---: |
| 0.0005 | 0.688 | 10 |
| 0.002 | 0.688 | 10 |
| 0.01 | 0.689 | 10 |
| 0.05 | 0.692 | 10 |
| 0.2 | 0.692 | 10 |
| 1 | 0.688 | 10 |

GBDT grid of 36 settings — chosen depth **2**, rounds **100**, lr **0.05**.

| depth | rounds | lr | grouped-CV mean ROC-AUC | folds |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 50 | 0.05 | 0.692 | 10 |
| 2 | 100 | 0.05 | 0.693 | 10 |
| 2 | 150 | 0.05 | 0.693 | 10 |
| 2 | 200 | 0.05 | 0.693 | 10 |
| 2 | 250 | 0.05 | 0.693 | 10 |
| 2 | 300 | 0.05 | 0.692 | 10 |
| 2 | 50 | 0.12 | 0.691 | 10 |
| 2 | 100 | 0.12 | 0.693 | 10 |
| 2 | 150 | 0.12 | 0.693 | 10 |
| 2 | 200 | 0.12 | 0.692 | 10 |
| 2 | 250 | 0.12 | 0.692 | 10 |
| 2 | 300 | 0.12 | 0.692 | 10 |
| 3 | 50 | 0.05 | 0.693 | 10 |
| 3 | 100 | 0.05 | 0.693 | 10 |
| 3 | 150 | 0.05 | 0.693 | 10 |
| 3 | 200 | 0.05 | 0.692 | 10 |
| 3 | 250 | 0.05 | 0.691 | 10 |
| 3 | 300 | 0.05 | 0.691 | 10 |
| 3 | 50 | 0.12 | 0.692 | 10 |
| 3 | 100 | 0.12 | 0.691 | 10 |
| 3 | 150 | 0.12 | 0.690 | 10 |
| 3 | 200 | 0.12 | 0.689 | 10 |
| 3 | 250 | 0.12 | 0.687 | 10 |
| 3 | 300 | 0.12 | 0.685 | 10 |
| 4 | 50 | 0.05 | 0.691 | 10 |
| 4 | 100 | 0.05 | 0.691 | 10 |
| 4 | 150 | 0.05 | 0.690 | 10 |
| 4 | 200 | 0.05 | 0.688 | 10 |
| 4 | 250 | 0.05 | 0.687 | 10 |
| 4 | 300 | 0.05 | 0.686 | 10 |
| 4 | 50 | 0.12 | 0.690 | 10 |
| 4 | 100 | 0.12 | 0.686 | 10 |
| 4 | 150 | 0.12 | 0.682 | 10 |
| 4 | 200 | 0.12 | 0.679 | 10 |
| 4 | 250 | 0.12 | 0.677 | 10 |
| 4 | 300 | 0.12 | 0.675 | 10 |

## Reproducing

```bash
node benchmark/docking/scripts/model_class_comparison.mjs
```

