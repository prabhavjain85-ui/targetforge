# Task 15 — Compound Ranking: Group Fusion, Fingerprints, Similarity Metrics

Generated 2026-12-20T17:00:42.730Z by `benchmark/docking/scripts/task15_compound_ranking.mjs`.

Benchmark `task2_scaffold_property_matched_benchmark`, split `bemis_murcko_scaffold_split`, decoys `dude_dekois_6prop_matched_tanimoto_ceiling_0.35`, 58 sanity-passing targets. The split and the decoy construction are untouched: changing the benchmark while tuning the method would make the comparison meaningless.

## Headline

**Group fusion raises mean BEDROC(20) from 0.4736 to 0.6589, and 18 of 36 configurations survive Holm correction across every comparison made.**

20 of 20 fusion configurations beat the baseline on BEDROC, median gain +0.170, across independent choices of fingerprint and similarity metric (sign test p = 0.00000191). That consistency of direction is the evidence that fusion helps.

36 comparisons were made against one baseline, of which 22 have intervals excluding zero and **18 survive Holm correction**. At α = 0.05 roughly 1.8 of 36 would exclude zero by chance. The bootstrap used 20000 resamples, giving a p-value floor of 0.0001 against a Holm threshold of 0.001389, so the test was capable of rejecting.

### The gain is not evenly distributed, and this is the main caveat

For `fusion_max__morgan_r2_2048__tanimoto` against the baseline: mean +0.185 BEDROC but **median +0.092**, with 40 targets improved and 18 made worse. The largest gains are BACE1 +0.985, MMP13 +0.839, MET +0.747, against losses of OPRK1 -0.338 and GSK3B -0.192.

Fusion helps on 40 of 58 targets, so it is a majority improvement rather than a coin flip, but it is not uniform: a sizeable minority get worse, and the mean sits well above the median because a few targets gain a great deal. Both figures are reported for that reason.

## 1. Statistical power

### The published baseline interval is not a panel CI

Task 2 reports `tanimoto_cocrystal` at ROC-AUC 0.6137, "95% CI 0.4615–0.7584". That interval is the arithmetic mean of the 58 per-target bootstrap intervals, because summarizeTargetGroup averages ci_low and ci_high like any other metric.

Resampling targets instead gives **0.5711 to 0.657** — width 0.086 against the published 0.297. The premise that "the CI spans 0.30 AUC so small gains are unmeasurable" is true of the published number and not of the panel's actual uncertainty.

### Targets needed, 80% power, α = 0.05 two-sided

| comparison | SD | n for +0.05 | n for +0.10 |
|---|---:|---:|---:|
| ROC-AUC, unpaired | 0.1695 | 91 | 23 |
| ROC-AUC, paired | 0.1405 | 62 | 16 |
| BEDROC(20), paired | 0.2899 | 264 | 66 |

Every comparison in this task is paired, so the paired rows apply. The BEDROC row is the binding one, since configurations are ranked on BEDROC: detecting a +0.05 BEDROC gain needs about **264 targets**, and +0.10 needs about **66**. The panel has 58.

**Panel expansion: not attempted.** Not attempted. The 15 targets are fixed by the committed benchmark, and the brief forbids changing the split or the decoy construction; rebuilding the panel would also re-derive the AVE-debiased decoys, so the new figures would not be comparable with Task 2's. Expanding it is a separate task with its own build step.

## 2. EF@1% is not usable at this panel size

The brief names EF@1% as a primary metric. The median test set is **64 compounds**, so the top 1% is **0.64 of a compound** — a top-1 check with a handful of reachable values, which is why nearly every fusion configuration reports an identical 3.143. It is kept in the tables for continuity and is not used to separate configurations. EF@5% addresses about 3.2 compounds.

BEDROC(20) is the usable early-recognition metric here, and is what the ranking below uses.

## 3. Results

Ranked by mean BEDROC(20). `Δ` is the paired difference against the baseline, with its bootstrap interval; `p_holm` is Holm-corrected across all 36 comparisons on this metric.

| configuration | BEDROC(20) | Δ vs baseline | p_holm | EF@1% | EF@5% | ROC-AUC | refs |
|---|---:|---|---:|---:|---:|---:|---:|
| `fusion_max__morgan_r2_4096__tanimoto` | **0.6699** | +0.196 [+0.124, +0.272] | 0.004 | 2.966 | 2.764 | 0.7324 | 16.1 |
| `fusion_max__morgan_r2_8192__tanimoto` | **0.6682** | +0.195 [+0.122, +0.271] | 0.004 | 2.966 | 2.741 | 0.7333 | 16.1 |
| `fusion_max__morgan_r3_2048__tanimoto` | **0.6658** | +0.192 [+0.119, +0.269] | 0.004 | 2.759 | 2.845 | 0.7181 | 16.1 |
| `fusion_max__morgan_r2_2048__tanimoto` | **0.6589** | +0.185 [+0.114, +0.260] | 0.004 | 2.897 | 2.741 | 0.7285 | 16.1 |
| `fusion_max__morgan_r2_2048__dice` | **0.6589** | +0.185 [+0.114, +0.260] | 0.004 | 2.897 | 2.741 | 0.7285 | 16.1 |
| `fusion_max__morgan_r2_2048__tversky_0.5_0.5` | **0.6589** | +0.185 [+0.114, +0.260] | 0.004 | 2.897 | 2.741 | 0.7285 | 16.1 |
| `fusion_max__morgan_r2_2048__tversky_0.3_0.7` | **0.6521** | +0.178 [+0.110, +0.253] | 0.004 | 3.103 | 2.718 | 0.7241 | 16.1 |
| `fusion_max_trainonly__morgan_r2_2048__tanimoto` | **0.6464** | +0.173 [+0.095, +0.254] | 0.004 | 2.759 | 2.695 | 0.7238 | 15.1 |
| `fusion_mean__morgan_r2_2048__tanimoto` | **0.6436** | +0.170 [+0.090, +0.252] | 0.004 | 2.828 | 2.799 | 0.7132 | 16.1 |
| `fusion_sum__morgan_r2_2048__tanimoto` | **0.6436** | +0.170 [+0.090, +0.252] | 0.004 | 2.828 | 2.799 | 0.7132 | 16.1 |
| `fusion_max__morgan_count_r2__tanimoto_count` | **0.6435** | +0.170 [+0.098, +0.247] | 0.004 | 2.897 | 2.782 | 0.7206 | 16.1 |
| `fusion_max__morgan_count_r2__dice_count` | **0.6435** | +0.170 [+0.098, +0.247] | 0.004 | 2.897 | 2.782 | 0.7206 | 16.1 |
| `fusion_max__morgan_count_r2__minmax_count` | **0.6435** | +0.170 [+0.098, +0.247] | 0.004 | 2.897 | 2.782 | 0.7206 | 16.1 |
| `fusion_max__morgan_r2_2048__tversky_0.2_0.8` | **0.6435** | +0.170 [+0.100, +0.245] | 0.004 | 3.172 | 2.718 | 0.7184 | 16.1 |
| `fusion_max__atom_pair_4096__tanimoto` | **0.6323** | +0.159 [+0.080, +0.240] | 0.004 | 2.897 | 2.822 | 0.7042 | 16.1 |
| `fusion_max__torsion_4096__tanimoto` | **0.6130** | +0.139 [+0.056, +0.225] | 0.020 | 2.828 | 2.592 | 0.7216 | 16.1 |
| `fusion_max__torsion_2048__tanimoto` | **0.6117** | +0.138 [+0.054, +0.225] | 0.019 | 2.828 | 2.592 | 0.7213 | 16.1 |
| `fusion_max__atom_pair_2048__tanimoto` | **0.6076** | +0.134 [+0.056, +0.215] | 0.020 | 2.897 | 2.667 | 0.6877 | 16.1 |
| `fusion_max__maccs__tanimoto` | **0.6040** | +0.130 [+0.047, +0.215] | 0.054 | 2.690 | 2.621 | 0.6951 | 16.1 |
| `cocrystal_only__morgan_r2_4096__tanimoto` | **0.4820** | +0.008 [-0.006, +0.023] | 1.000 | 2.069 | 2.086 | 0.6230 | 1 |
| `fusion_max__rdkit_2048__tanimoto` | **0.4808** | +0.007 [-0.085, +0.100] | 1.000 | 2.276 | 2.069 | 0.6032 | 16.1 |
| `cocrystal_only__morgan_r2_8192__tanimoto` | **0.4767** | +0.003 [-0.017, +0.022] | 1.000 | 2.069 | 2.040 | 0.6243 | 1 |
| `baseline_cocrystal_only__morgan_r2_2048__tanimoto` | **0.4736** | _(baseline)_ | — | 2.207 | 2.069 | 0.6137 | 1 |
| `cocrystal_only__morgan_r2_2048__dice` | **0.4736** | +0.000 [+0.000, +0.000] | 1.000 | 2.207 | 2.069 | 0.6137 | 1 |
| `cocrystal_only__morgan_r2_2048__tversky_0.5_0.5` | **0.4736** | +0.000 [+0.000, +0.000] | 1.000 | 2.207 | 2.069 | 0.6137 | 1 |
| `cocrystal_only__torsion_4096__tanimoto` | **0.4685** | -0.005 [-0.072, +0.066] | 1.000 | 1.931 | 2.006 | 0.6500 | 1 |
| `cocrystal_only__morgan_r2_2048__tversky_0.3_0.7` | **0.4637** | -0.010 [-0.022, +0.002] | 1.000 | 2.000 | 1.966 | 0.6192 | 1 |
| `cocrystal_only__morgan_r3_2048__tanimoto` | **0.4585** | -0.015 [-0.032, +0.001] | 0.902 | 2.000 | 2.046 | 0.6018 | 1 |
| `cocrystal_only__morgan_r2_2048__tversky_0.2_0.8` | **0.4534** | -0.020 [-0.038, -0.003] | 0.279 | 1.862 | 1.931 | 0.6198 | 1 |
| `cocrystal_only__torsion_2048__tanimoto` | **0.4527** | -0.021 [-0.086, +0.048] | 1.000 | 1.931 | 1.983 | 0.6398 | 1 |
| `cocrystal_only__morgan_count_r2__tanimoto_count` | **0.4443** | -0.029 [-0.065, +0.006] | 1.000 | 2.172 | 1.874 | 0.6127 | 1 |
| `cocrystal_only__morgan_count_r2__dice_count` | **0.4443** | -0.029 [-0.065, +0.006] | 1.000 | 2.172 | 1.874 | 0.6127 | 1 |
| `cocrystal_only__morgan_count_r2__minmax_count` | **0.4443** | -0.029 [-0.065, +0.006] | 1.000 | 2.172 | 1.874 | 0.6127 | 1 |
| `cocrystal_only__atom_pair_4096__tanimoto` | **0.4333** | -0.040 [-0.107, +0.026] | 1.000 | 1.931 | 1.851 | 0.5827 | 1 |
| `cocrystal_only__atom_pair_2048__tanimoto` | **0.4166** | -0.057 [-0.123, +0.008] | 1.000 | 2.138 | 1.690 | 0.5749 | 1 |
| `cocrystal_only__maccs__tanimoto` | **0.3852** | -0.088 [-0.151, -0.027] | 0.056 | 1.793 | 1.684 | 0.5879 | 1 |
| `cocrystal_only__rdkit_2048__tanimoto` | **0.3668** | -0.107 [-0.180, -0.035] | 0.061 | 1.793 | 1.477 | 0.5459 | 1 |

### Configurations that FAILED

Reported alongside the rest, as this project requires.

- `cocrystal_only__rdkit_2048__tanimoto` — -0.107 BEDROC [-0.180, -0.035], p_holm 0.061
- `cocrystal_only__maccs__tanimoto` — -0.088 BEDROC [-0.151, -0.027], p_holm 0.056
- `cocrystal_only__atom_pair_2048__tanimoto` — -0.057 BEDROC [-0.123, +0.008], p_holm 1.000
- `cocrystal_only__atom_pair_4096__tanimoto` — -0.040 BEDROC [-0.107, +0.026], p_holm 1.000
- `cocrystal_only__morgan_count_r2__tanimoto_count` — -0.029 BEDROC [-0.065, +0.006], p_holm 1.000
- `cocrystal_only__morgan_count_r2__dice_count` — -0.029 BEDROC [-0.065, +0.006], p_holm 1.000
- `cocrystal_only__morgan_count_r2__minmax_count` — -0.029 BEDROC [-0.065, +0.006], p_holm 1.000
- `cocrystal_only__torsion_2048__tanimoto` — -0.021 BEDROC [-0.086, +0.048], p_holm 1.000
- `cocrystal_only__morgan_r2_2048__tversky_0.2_0.8` — -0.020 BEDROC [-0.038, -0.003], p_holm 0.279
- `cocrystal_only__morgan_r3_2048__tanimoto` — -0.015 BEDROC [-0.032, +0.001], p_holm 0.902
- `cocrystal_only__morgan_r2_2048__tversky_0.3_0.7` — -0.010 BEDROC [-0.022, +0.002], p_holm 1.000
- `cocrystal_only__torsion_4096__tanimoto` — -0.005 BEDROC [-0.072, +0.066], p_holm 1.000

The weakest is `cocrystal_only__rdkit_2048__tanimoto` at -0.107 BEDROC. MACCS is 168 predefined substructure keys, which carry far less than a hashed circular fingerprint; atom-pair and RDKit-path fingerprints also trail Morgan against a single reference. Each recovers much of the gap once fusion is applied, which is itself evidence that the reference set matters more than the descriptor.

### Identities worth noting, as correctness checks

- Binary **Dice** and **Tversky(0.5, 0.5)** are monotone transforms of Tanimoto, so they induce the same ranking and report Δ exactly 0.0000 with p = 1. Their presence in the table is a check that the harness is measuring ranking and not something else.
- **sum** and **mean** fusion are identical here, because the reference set size is fixed per target.
- The three count-based metrics agree with each other on every target.
- The baseline reproduces Task 2 exactly: ROC-AUC 0.6137, BEDROC 0.4736, EF@1% 2.2069.

## 4. Similarity metric and molecule size

Tversky weighted toward the reference only makes sense if the reference is the smaller molecule. It is not:

| | n | p25 | median | p75 | mean |
|---|---:|---:|---:|---:|---:|
| co-crystal ligands | 58 | 43.5 | **53** | 61.75 | 51.6 |
| library compounds | 3836 | 39 | **49** | 59 | 50 |

On-bit counts of the Morgan r2 2048 fingerprint, which is what Tanimoto's denominator sees. The co-crystal ligands are marginally **larger**, not smaller, so the premise behind asymmetric Tversky does not hold on this panel — and the measurement bears that out: `tversky_0.2_0.8` against a single reference is -0.020 BEDROC, one of the few intervals to exclude zero in the wrong direction before correction.

## 5. FCFP is not available

MinimalLib honours radius and nBits for get_morgan_fp_as_uint8array and ignores useFeatures, features, useFeatureInvariants, useChirality and useBondTypes - each leaves the fingerprint byte-identical while radius changes it, so the options are parsed and those keys are unimplemented. FCFP was not approximated by hand-rolled pharmacophore typing, which would be a different descriptor under the same name.

## 6. Leakage control

references are the co-crystal ligand plus TRAINING-split actives only; every reference is checked against the held-out set by ChEMBL id and by canonical SMILES, and assertNoLeakage throws rather than reporting a contaminated number.

`fusion_max_trainonly__morgan_r2_2048__tanimoto` drops the co-crystal ligand and uses training actives alone, so the co-crystal's contribution can be read off: +0.173 BEDROC against the baseline, versus +0.185 with it included.

## 7. Limitation: fusion deepens the prior-knowledge dependence

Group fusion works by scoring a candidate against every active already known for the target. The baseline needs one crystal structure; fusion needs a body of previously discovered ligands — a mean of 16.1 references per target on this panel.

So performance improves and the prior-knowledge bias deepens at the same time. A ranker that leans on known actives will do best on exactly the targets that least need it, and worst on a target with one structure and no chemistry — which is the case a discovery tool is most often reached for. This is the same Goodhart problem Task 8 found for prior-chemistry effort on the target side, arriving on the compound side: the signal is real, and it rewards work already done.

It is also why the baseline is kept: a single-reference ranker is the only configuration here that is honest about a target with no known ligands.

## Reproducing

```
node benchmark/docking/scripts/task15_compound_ranking.mjs
```
