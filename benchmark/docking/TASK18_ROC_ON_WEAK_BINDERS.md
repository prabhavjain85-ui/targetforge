# Task 17 — Can anything beat group fusion on ROC-AUC?

Generated 2026-12-22T08:46:46.169Z by `benchmark/docking/scripts/task17_roc_improvement.mjs`.

29 sanity-passing targets, split `bemis_murcko_scaffold_split_both_classes`, decoys `chembl_measured_weak_binders_pchembl_lt_5_unfiltered`. Neither was changed.

## Headline

On the benchmark as written, 2 method(s) beat group fusion on ROC-AUC and survive Holm correction: `hybrid_logistic_plus_fusion` +0.0519, `hybrid_naive_bayes_plus_fusion` +0.0446.

Fusion itself remains far above the original single-reference baseline (0.5498 to 0.5763), so the ceiling being hit is fusion's, not the baseline's.

## ROC-AUC, every method

| method | ROC-AUC | Δ vs single-ref | Δ vs fusion bar | p_holm vs fusion | refs | train rows fitted |
|---|---:|---|---|---:|---:|---:|
| `logistic_l2__morgan_r2_2048` | **0.6401** | +0.0903 [+0.0132, +0.1615] | +0.0638 [+0.0031, +0.1219] | 0.2400 | 0 | 119.5 |
| `hybrid_logistic_plus_fusion` | **0.6282** | +0.0783 [+0.0208, +0.1364] | +0.0519 [+0.0250, +0.0783] | 0.0027 | 39.4 | 119.5 |
| `naive_bayes__morgan_r2_2048` | **0.6219** | +0.0721 [+0.0017, +0.1385] | +0.0456 [-0.0100, +0.1021] | 0.5504 | 0 | 119.5 |
| `hybrid_naive_bayes_plus_fusion` | **0.6209** | +0.0710 [+0.0171, +0.1263] | +0.0446 [+0.0193, +0.0711] | 0.0056 | 39.4 | 119.5 |
| `rrf_morgan_atompair_torsion` | **0.6077** | +0.0579 [+0.0054, +0.1113] | +0.0314 [+0.0063, +0.0584] | 0.0840 | 39.4 | 0 |
| `fusion_potency_weighted__morgan_r2_2048` | **0.5779** | +0.0281 [-0.0183, +0.0778] | +0.0016 [-0.0198, +0.0233] | 1.0000 | 39.4 | 0 |
| `ref_fusion_max__morgan_r2_8192` | **0.5763** | +0.0265 [-0.0234, +0.0779] | _(bar)_ | — | 39.4 | 0 |
| `ref_fusion_max__morgan_r2_2048` | **0.5757** | +0.0259 [-0.0247, +0.0780] | -0.0006 [-0.0064, +0.0049] | 1.0000 | 39.4 | 0 |
| `fusion_scaffold_stripped__morgan_r2_2048` | **0.5520** | +0.0022 [-0.0587, +0.0611] | -0.0243 [-0.0553, +0.0063] | 0.5504 | 39.4 | 0 |
| `ref_single__morgan_r2_2048` | **0.5498** | _(reference)_ | -0.0265 [-0.0779, +0.0234] | 0.9278 | 1 | 0 |
| `control_logistic_fitted_on_foreign_target` | **0.5050** | _(control, outside the family)_ | _(control)_ | — | 0 | 119.5 |
| `control_naive_bayes_fitted_on_foreign_target` | **0.4795** | _(control, outside the family)_ | _(control)_ | — | 0 | 119.5 |

Against the fusion bar: 4 of 9 intervals exclude zero, 2 survive Holm. The bootstrap used 20000 resamples, a p-value floor of 0.0001 against a Holm threshold of 0.005556, so the test could reject.

## What each method was testing, and what happened

- `logistic_l2__morgan_r2_2048` — +0.0638 ROC-AUC against fusion [+0.0031, +0.1219], p_holm 0.2400, better on 19 of 29 targets.
- `hybrid_logistic_plus_fusion` — +0.0519 ROC-AUC against fusion [+0.0250, +0.0783], p_holm 0.0027, better on 19 of 28 targets.
- `naive_bayes__morgan_r2_2048` — +0.0456 ROC-AUC against fusion [-0.0100, +0.1021], p_holm 0.5504, better on 18 of 29 targets.
- `hybrid_naive_bayes_plus_fusion` — +0.0446 ROC-AUC against fusion [+0.0193, +0.0711], p_holm 0.0056, better on 21 of 29 targets.
- `rrf_morgan_atompair_torsion` — +0.0314 ROC-AUC against fusion [+0.0063, +0.0584], p_holm 0.0840, better on 23 of 29 targets.
- `fusion_potency_weighted__morgan_r2_2048` — +0.0016 ROC-AUC against fusion [-0.0198, +0.0233], p_holm 1.0000, better on 17 of 29 targets.
- `ref_fusion_max__morgan_r2_2048` — -0.0006 ROC-AUC against fusion [-0.0064, +0.0049], p_holm 1.0000, better on 15 of 28 targets.
- `fusion_scaffold_stripped__morgan_r2_2048` — -0.0243 ROC-AUC against fusion [-0.0553, +0.0063], p_holm 0.5504, better on 11 of 29 targets.
- `ref_single__morgan_r2_2048` — -0.0265 ROC-AUC against fusion [-0.0779, +0.0234], p_holm 0.9278, better on 12 of 29 targets.

## Power

Beating an already-strong comparator means the effect to detect is small, so the relevant question is the panel needed for a few points of AUC rather than ten.

Median paired SD of the ROC-AUC difference against fusion is 0.0745, so detecting +0.02 would need about 109 targets and +0.05 about 18. The panel has 29.

## The cross-target control

Each supervised model was refitted on another target's training compounds and used to rank this target's held-out set. A model that has never seen a target knows nothing about what binds it, so anything above chance here is the decoy construction showing through.

| control | ROC-AUC | 95% CI | above chance |
|---|---:|---|---:|
| `control_logistic_fitted_on_foreign_target` | **0.5050** | [0.4571, 0.5501] | +0.0050 |
| `control_naive_bayes_fitted_on_foreign_target` | **0.4795** | [0.4378, 0.5221] | -0.0205 |

Put another way, 3.6% of the supervised model's above-chance performance on this panel is reachable without knowing which protein is being screened.

## Limits of the supervised methods on this benchmark

Decoys are property-matched with a Tanimoto ceiling. A model trained to separate training actives from training decoys may learn that construction rather than activity, and since test decoys come from the same process this benchmark cannot tell the two apart. Any gain from a supervised method here is an upper bound on what it would deliver against a library that was not built as a decoy set.

## Leakage control

Supervised models fit on training compounds only. assertNoTestLeakage throws if any training row matches a held-out compound by ChEMBL id or canonical SMILES. Logistic lambda is chosen by cross-validation whose folds are split by Murcko scaffold, so it is not tuned against analogues of its own validation actives.

## Reproducing

```
node benchmark/docking/scripts/task17_roc_improvement.mjs
```
