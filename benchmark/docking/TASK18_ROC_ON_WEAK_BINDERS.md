# Task 17 — Can anything beat group fusion on ROC-AUC?

Generated 2026-12-22T08:29:23.194Z by `benchmark/docking/scripts/task17_roc_improvement.mjs`.

7 sanity-passing targets, split `bemis_murcko_scaffold_split_both_classes`, decoys `chembl_measured_weak_binders_pchembl_lt_5_unfiltered`. Neither was changed.

## Headline

**Nothing beats group fusion on ROC-AUC.** No method here clears the fusion bar with an interval excluding zero after Holm correction over 9 comparisons.

Fusion itself remains far above the original single-reference baseline (0.4835 to 0.5490), so the ceiling being hit is fusion's, not the baseline's.

## ROC-AUC, every method

| method | ROC-AUC | Δ vs single-ref | Δ vs fusion bar | p_holm vs fusion | refs | train rows fitted |
|---|---:|---|---|---:|---:|---:|
| `hybrid_logistic_plus_fusion` | **0.5900** | +0.1066 [+0.0131, +0.2055] | +0.0410 [-0.0247, +0.1186] | 1.0000 | 34 | 87.7 |
| `rrf_morgan_atompair_torsion` | **0.5856** | +0.1022 [-0.0374, +0.2590] | +0.0366 [-0.0025, +0.0792] | 0.5160 | 34 | 0 |
| `control_logistic_fitted_on_foreign_target` | **0.5832** | _(control, outside the family)_ | _(control)_ | — | 0 | 87.7 |
| `logistic_l2__morgan_r2_2048` | **0.5799** | +0.0964 [-0.0221, +0.2049] | +0.0309 [-0.1116, +0.1941] | 1.0000 | 0 | 87.7 |
| `naive_bayes__morgan_r2_2048` | **0.5750** | +0.0915 [-0.0193, +0.1918] | +0.0260 [-0.0665, +0.1293] | 1.0000 | 0 | 87.7 |
| `hybrid_naive_bayes_plus_fusion` | **0.5699** | +0.0864 [-0.0246, +0.2105] | +0.0208 [-0.0355, +0.0764] | 1.0000 | 34 | 87.7 |
| `fusion_potency_weighted__morgan_r2_2048` | **0.5625** | +0.0791 [+0.0048, +0.1616] | +0.0135 [-0.0445, +0.0726] | 1.0000 | 34 | 0 |
| `ref_fusion_max__morgan_r2_8192` | **0.5490** | +0.0655 [-0.0445, +0.1890] | _(bar)_ | — | 34 | 0 |
| `ref_fusion_max__morgan_r2_2048` | **0.5452** | +0.0618 [-0.0556, +0.1931] | -0.0038 [-0.0190, +0.0091] | 1.0000 | 34 | 0 |
| `control_naive_bayes_fitted_on_foreign_target` | **0.4982** | _(control, outside the family)_ | _(control)_ | — | 0 | 87.7 |
| `ref_single__morgan_r2_2048` | **0.4835** | _(reference)_ | -0.0655 [-0.1890, +0.0445] | 1.0000 | 1 | 0 |
| `fusion_scaffold_stripped__morgan_r2_2048` | **0.4655** | -0.0180 [-0.1007, +0.0683] | -0.0835 [-0.1979, -0.0019] | 0.3708 | 34 | 0 |

Against the fusion bar: 1 of 9 intervals exclude zero, 0 survive Holm. The bootstrap used 20000 resamples, a p-value floor of 0.0001 against a Holm threshold of 0.005556, so the test could reject.

## What each method was testing, and what happened

- `hybrid_logistic_plus_fusion` — +0.0410 ROC-AUC against fusion [-0.0247, +0.1186], p_holm 1.0000, better on 3 of 7 targets.
- `rrf_morgan_atompair_torsion` — +0.0366 ROC-AUC against fusion [-0.0025, +0.0792], p_holm 0.5160, better on 5 of 7 targets.
- `logistic_l2__morgan_r2_2048` — +0.0309 ROC-AUC against fusion [-0.1116, +0.1941], p_holm 1.0000, better on 3 of 7 targets.
- `naive_bayes__morgan_r2_2048` — +0.0260 ROC-AUC against fusion [-0.0665, +0.1293], p_holm 1.0000, better on 4 of 7 targets.
- `hybrid_naive_bayes_plus_fusion` — +0.0208 ROC-AUC against fusion [-0.0355, +0.0764], p_holm 1.0000, better on 5 of 7 targets.
- `fusion_potency_weighted__morgan_r2_2048` — +0.0135 ROC-AUC against fusion [-0.0445, +0.0726], p_holm 1.0000, better on 4 of 7 targets.
- `ref_fusion_max__morgan_r2_2048` — -0.0038 ROC-AUC against fusion [-0.0190, +0.0091], p_holm 1.0000, better on 4 of 7 targets.
- `ref_single__morgan_r2_2048` — -0.0655 ROC-AUC against fusion [-0.1890, +0.0445], p_holm 1.0000, better on 3 of 7 targets.
- `fusion_scaffold_stripped__morgan_r2_2048` — -0.0835 ROC-AUC against fusion [-0.1979, -0.0019], p_holm 0.3708, better on 2 of 7 targets.

## Power

Beating an already-strong comparator means the effect to detect is small, so the relevant question is the panel needed for a few points of AUC rather than ten.

Median paired SD of the ROC-AUC difference against fusion is 0.1052, so detecting +0.02 would need about 218 targets and +0.05 about 35. The panel has 7.

## The cross-target control

Each supervised model was refitted on another target's training compounds and used to rank this target's held-out set. A model that has never seen a target knows nothing about what binds it, so anything above chance here is the decoy construction showing through.

| control | ROC-AUC | 95% CI | above chance |
|---|---:|---|---:|
| `control_logistic_fitted_on_foreign_target` | **0.5832** | [0.4880, 0.6862] | +0.0832 |
| `control_naive_bayes_fitted_on_foreign_target` | **0.4982** | [0.3823, 0.6172] | -0.0018 |

Put another way, 104.1% of the supervised model's above-chance performance on this panel is reachable without knowing which protein is being screened.

## Limits of the supervised methods on this benchmark

Decoys are property-matched with a Tanimoto ceiling. A model trained to separate training actives from training decoys may learn that construction rather than activity, and since test decoys come from the same process this benchmark cannot tell the two apart. Any gain from a supervised method here is an upper bound on what it would deliver against a library that was not built as a decoy set.

## Leakage control

Supervised models fit on training compounds only. assertNoTestLeakage throws if any training row matches a held-out compound by ChEMBL id or canonical SMILES. Logistic lambda is chosen by cross-validation whose folds are split by Murcko scaffold, so it is not tuned against analogues of its own validation actives.

## Reproducing

```
node benchmark/docking/scripts/task17_roc_improvement.mjs
```
