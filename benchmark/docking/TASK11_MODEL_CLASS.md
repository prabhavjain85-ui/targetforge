# Task 11 — Does a different model class beat the shipped logistic?

Generated 2026-11-30T12:59:11.040Z

> **Finding:** No alternative model class beats the shipped logistic by a margin the data can support. Every disease-clustered interval on the paired difference includes zero, so the shipped model stays. The limit here is the data — 258 held-out positives clustered in 11 diseases — not the choice of linear model.

## Protocol

- Cohort: Cohort 2 — targets with drugCount_2021 === 0; label `acquired_global_from_zero`.
- Train 12869 rows / 399 positives; held out 11711 rows / 258 positives.
- leave-one-disease-out CV within the 11 training diseases; the held-out diseases are scored once per model after selection.
- Ship rule: disease-clustered paired CI must exclude zero, the same bar Task 8 used when it declined to ship a compound-count score.
- 2000 bootstrap resamples, seed 42.

## Held-out performance

| Model | ROC-AUC | PR-AUC | precision@25 |
| --- | ---: | ---: | ---: |
| `L_base` — committed logistic (Task 4 M1), reproduced | 0.721 | 0.069 | 0.240 |
| `L_tuned` — standardised converged logistic, L2 0.01 by grouped CV | 0.715 | 0.069 | 0.120 |
| `GBDT` — gradient-boosted trees, depth 2 / 100 rounds / lr 0.12 by grouped CV | 0.713 | 0.058 | 0.160 |

## Paired difference against the shipped model

| Comparison | Delta ROC-AUC | 95% CI (pairs) | 95% CI (diseases) | Ship? |
| --- | ---: | ---: | ---: | --- |
| L tuned vs L base | −0.006 | −0.021 to +0.006 | −0.019 to +0.008 | no |
| GBDT vs L base | −0.009 | −0.029 to +0.010 | −0.034 to +0.014 | no |

The disease-level interval governs. Rows cluster into diseases, so the pair-level interval is the optimistic one and is shown only for comparison.

## Hyperparameter selection (training diseases only)

Logistic L2 grid [0.0005,0.002,0.01,0.05,0.2,1] — chosen **0.01**.

| L2 | grouped-CV mean ROC-AUC | folds |
| ---: | ---: | ---: |
| 0.0005 | 0.687 | 11 |
| 0.002 | 0.687 | 11 |
| 0.01 | 0.688 | 11 |
| 0.05 | 0.688 | 11 |
| 0.2 | 0.681 | 11 |
| 1 | 0.680 | 11 |

GBDT grid of 36 settings — chosen depth **2**, rounds **100**, lr **0.12**.

| depth | rounds | lr | grouped-CV mean ROC-AUC | folds |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 50 | 0.05 | 0.695 | 11 |
| 2 | 100 | 0.05 | 0.697 | 11 |
| 2 | 150 | 0.05 | 0.699 | 11 |
| 2 | 200 | 0.05 | 0.698 | 11 |
| 2 | 250 | 0.05 | 0.698 | 11 |
| 2 | 300 | 0.05 | 0.698 | 11 |
| 2 | 50 | 0.12 | 0.695 | 11 |
| 2 | 100 | 0.12 | 0.699 | 11 |
| 2 | 150 | 0.12 | 0.696 | 11 |
| 2 | 200 | 0.12 | 0.696 | 11 |
| 2 | 250 | 0.12 | 0.696 | 11 |
| 2 | 300 | 0.12 | 0.695 | 11 |
| 3 | 50 | 0.05 | 0.695 | 11 |
| 3 | 100 | 0.05 | 0.695 | 11 |
| 3 | 150 | 0.05 | 0.696 | 11 |
| 3 | 200 | 0.05 | 0.693 | 11 |
| 3 | 250 | 0.05 | 0.688 | 11 |
| 3 | 300 | 0.05 | 0.686 | 11 |
| 3 | 50 | 0.12 | 0.690 | 11 |
| 3 | 100 | 0.12 | 0.687 | 11 |
| 3 | 150 | 0.12 | 0.679 | 11 |
| 3 | 200 | 0.12 | 0.678 | 11 |
| 3 | 250 | 0.12 | 0.672 | 11 |
| 3 | 300 | 0.12 | 0.666 | 11 |
| 4 | 50 | 0.05 | 0.686 | 11 |
| 4 | 100 | 0.05 | 0.681 | 11 |
| 4 | 150 | 0.05 | 0.678 | 11 |
| 4 | 200 | 0.05 | 0.676 | 11 |
| 4 | 250 | 0.05 | 0.672 | 11 |
| 4 | 300 | 0.05 | 0.668 | 11 |
| 4 | 50 | 0.12 | 0.671 | 11 |
| 4 | 100 | 0.12 | 0.663 | 11 |
| 4 | 150 | 0.12 | 0.657 | 11 |
| 4 | 200 | 0.12 | 0.649 | 11 |
| 4 | 250 | 0.12 | 0.643 | 11 |
| 4 | 300 | 0.12 | 0.624 | 11 |

## Reproducing

```bash
node benchmark/docking/scripts/model_class_comparison.mjs
```

