# Task 17 — Can anything beat group fusion on ROC-AUC?

Generated 2026-12-22T04:07:26.608Z by `benchmark/docking/scripts/task17_roc_improvement.mjs`.

58 sanity-passing targets, split `null`, decoys `null`. Neither was changed.

## Headline

On the benchmark as written, 3 method(s) beat group fusion on ROC-AUC and survive Holm correction: `logistic_l2__morgan_r2_2048` +0.0545, `hybrid_naive_bayes_plus_fusion` +0.0293, `hybrid_logistic_plus_fusion` +0.0425.

**But that gain is not demonstrated to be pharmacological.** A model of the same class fitted on a DIFFERENT target - one whose biology it has never seen - still reaches ROC-AUC 0.5875 [0.5446, 0.6305] on this panel, which is +0.0875 above chance with an interval excluding 0.5. That artefact is LARGER than the best measured advantage over fusion (+0.0545), so this benchmark cannot establish that supervised ranking beats fusion for reasons that would survive contact with a real library.

The mechanism is not subtle. The decoys are property-matched with a Tanimoto ceiling, which makes "decoy" a learnable construction. Fusion never trains on decoys and so cannot exploit it; any method that fits on the negative labels can. The comparison is therefore not symmetric, and the asymmetry favours the supervised methods.

Fusion itself remains far above the original single-reference baseline (0.6137 to 0.7333), so the ceiling being hit is fusion's, not the baseline's.

## ROC-AUC, every method

| method | ROC-AUC | Δ vs single-ref | Δ vs fusion bar | p_holm vs fusion | refs | train rows fitted |
|---|---:|---|---|---:|---:|---:|
| `logistic_l2__morgan_r2_2048` | **0.7877** | +0.1740 [+0.1359, +0.2147] | +0.0545 [+0.0291, +0.0813] | 0.0009 | 0 | 60.4 |
| `hybrid_logistic_plus_fusion` | **0.7758** | +0.1621 [+0.1281, +0.1984] | +0.0425 [+0.0284, +0.0573] | 0.0009 | 16.1 | 60.4 |
| `hybrid_naive_bayes_plus_fusion` | **0.7626** | +0.1489 [+0.1138, +0.1861] | +0.0293 [+0.0148, +0.0445] | 0.0009 | 16.1 | 60.4 |
| `naive_bayes__morgan_r2_2048` | **0.7599** | +0.1461 [+0.1053, +0.1893] | +0.0266 [+0.0003, +0.0547] | 0.1416 | 0 | 60.4 |
| `rrf_morgan_atompair_torsion` | **0.7396** | +0.1259 [+0.0898, +0.1635] | +0.0063 [-0.0125, +0.0237] | 0.4776 | 16.1 | 0 |
| `ref_fusion_max__morgan_r2_8192` | **0.7333** | +0.1195 [+0.0857, +0.1567] | _(bar)_ | — | 16.1 | 0 |
| `ref_fusion_max__morgan_r2_2048` | **0.7285** | +0.1147 [+0.0810, +0.1516] | -0.0048 [-0.0116, +0.0020] | 0.3312 | 16.1 | 0 |
| `fusion_potency_weighted__morgan_r2_2048` | **0.7039** | +0.0901 [+0.0570, +0.1261] | -0.0294 [-0.0458, -0.0133] | 0.0012 | 16.1 | 0 |
| `fusion_scaffold_stripped__morgan_r2_2048` | **0.6778** | +0.0640 [+0.0257, +0.1053] | -0.0555 [-0.0750, -0.0368] | 0.0009 | 16.1 | 0 |
| `ref_single__morgan_r2_2048` | **0.6137** | _(reference)_ | -0.1195 [-0.1567, -0.0857] | 0.0009 | 1 | 0 |
| `control_logistic_fitted_on_foreign_target` | **0.5875** | _(control, outside the family)_ | _(control)_ | — | 0 | 60.4 |
| `control_naive_bayes_fitted_on_foreign_target` | **0.5856** | _(control, outside the family)_ | _(control)_ | — | 0 | 60.4 |

Against the fusion bar: 7 of 9 intervals exclude zero, 6 survive Holm. The bootstrap used 20000 resamples, a p-value floor of 0.0001 against a Holm threshold of 0.005556, so the test could reject.

## What each method was testing, and what happened

- `logistic_l2__morgan_r2_2048` — +0.0545 ROC-AUC against fusion [+0.0291, +0.0813], p_holm 0.0009, better on 44 of 58 targets.
- `hybrid_logistic_plus_fusion` — +0.0425 ROC-AUC against fusion [+0.0284, +0.0573], p_holm 0.0009, better on 48 of 57 targets.
- `hybrid_naive_bayes_plus_fusion` — +0.0293 ROC-AUC against fusion [+0.0148, +0.0445], p_holm 0.0009, better on 41 of 58 targets.
- `naive_bayes__morgan_r2_2048` — +0.0266 ROC-AUC against fusion [+0.0003, +0.0547], p_holm 0.1416, better on 34 of 58 targets.
- `rrf_morgan_atompair_torsion` — +0.0063 ROC-AUC against fusion [-0.0125, +0.0237], p_holm 0.4776, better on 36 of 58 targets.
- `ref_fusion_max__morgan_r2_2048` — -0.0048 ROC-AUC against fusion [-0.0116, +0.0020], p_holm 0.3312, better on 25 of 58 targets.
- `fusion_potency_weighted__morgan_r2_2048` — -0.0294 ROC-AUC against fusion [-0.0458, -0.0133], p_holm 0.0012, better on 21 of 58 targets.
- `fusion_scaffold_stripped__morgan_r2_2048` — -0.0555 ROC-AUC against fusion [-0.0750, -0.0368], p_holm 0.0009, better on 14 of 58 targets.
- `ref_single__morgan_r2_2048` — -0.1195 ROC-AUC against fusion [-0.1567, -0.0857], p_holm 0.0009, better on 13 of 58 targets.

## Power

Beating an already-strong comparator means the effect to detect is small, so the relevant question is the panel needed for a few points of AUC rather than ten.

Median paired SD of the ROC-AUC difference against fusion is 0.0705, so detecting +0.02 would need about 98 targets and +0.05 about 16. The panel has 58.

## The cross-target control

Each supervised model was refitted on another target's training compounds and used to rank this target's held-out set. A model that has never seen a target knows nothing about what binds it, so anything above chance here is the decoy construction showing through.

| control | ROC-AUC | 95% CI | above chance |
|---|---:|---|---:|
| `control_logistic_fitted_on_foreign_target` | **0.5875** | [0.5446, 0.6305] | +0.0875 |
| `control_naive_bayes_fitted_on_foreign_target` | **0.5856** | [0.5464, 0.6250] | +0.0856 |

Put another way, 30.4% of the supervised model's above-chance performance on this panel is reachable without knowing which protein is being screened.

## Limits of the supervised methods on this benchmark

Decoys are property-matched with a Tanimoto ceiling. A model trained to separate training actives from training decoys may learn that construction rather than activity, and since test decoys come from the same process this benchmark cannot tell the two apart. Any gain from a supervised method here is an upper bound on what it would deliver against a library that was not built as a decoy set.

## Leakage control

Supervised models fit on training compounds only. assertNoTestLeakage throws if any training row matches a held-out compound by ChEMBL id or canonical SMILES. Logistic lambda is chosen by cross-validation whose folds are split by Murcko scaffold, so it is not tuned against analogues of its own validation actives.

## Reproducing

```
node benchmark/docking/scripts/task17_roc_improvement.mjs
```
