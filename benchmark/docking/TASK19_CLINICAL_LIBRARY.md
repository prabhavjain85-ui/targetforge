# Task 19 — The Shipped Ranker on the Library It Actually Screens

Generated 2026-12-24T05:45:49.937Z by `benchmark/docking/scripts/task19_clinical_library_screen.mjs`.

## Why

Every figure behind the shipped ranker was measured on ChEMBL compounds. The library screen runs against 9409 clinical and investigational drugs, a different chemical population, and nothing measured so far said how a fitted model behaves there. That was the largest untested assumption in what shipped.

## Result

56 targets with at least 5 held-out clinical positives.

| ranker | ROC-AUC | 95% CI | BEDROC(20) | EF@1% | EF@5% |
|---|---:|---|---:|---:|---:|
| single reference (18 targets) | **0.6920** | [0.615, 0.766] | 0.2655 | 15.73 | 5.54 |
| group fusion | **0.8625** | [0.839, 0.884] | 0.5305 | 37.23 | 11.45 |
| supervised model | **0.7035** | [0.667, 0.739] | 0.3215 | 19.79 | 6.99 |
| hybrid (shipped) | **0.8115** | [0.785, 0.837] | 0.4335 | 29.30 | 9.44 |

| comparison | Δ ROC-AUC | 95% CI | p_holm | |
|---|---:|---|---:|---|
| hybrid vs fusion (56) | -0.0509 | [-0.0678, -0.0351] | 0.0004 | the reverse is demonstrated |
| hybrid vs single (18) | +0.1346 | [+0.0588, +0.2102] | 0.0004 | demonstrated |
| fusion vs single (18) | +0.1698 | [+0.1061, +0.2392] | 0.0004 | demonstrated |
| model vs fusion (56) | -0.1590 | [-0.1942, -0.1259] | 0.0004 | the reverse is demonstrated |

## How positives and negatives were defined

**Positives:** library compounds ChEMBL records at pChEMBL >= 6 against the target, from a COMPLETE paginated scan of that target's activities

**Negatives:** every library compound with no recorded potent activity against the target. Known actives are no longer among them. They are still not MEASURED inactives: a compound with no record may never have been tested against this target, so absolute figures remain a floor.

**Hold-out:** every compound present in the library is removed from the model's training data and the model refitted, so no positive was trained on. Reference ligands for fusion are likewise the training actives only.

EF@1% is meaningful here: 1% of 9409 compounds is 94, against 0.68 on the benchmark panels where the metric had to be discarded.

## 151 targets skipped

- 140 — N library positives, need N
- 11 — after removing library compounds: N actives, N weak binders

## Reproducing

```
node benchmark/docking/scripts/task19_clinical_library_screen.mjs
```
