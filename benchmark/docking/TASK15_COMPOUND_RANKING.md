# Task 15 — Compound Ranking: Group Fusion, Fingerprints, Similarity Metrics

Generated 2026-12-20T15:33:36.522Z by `benchmark/docking/scripts/task15_compound_ranking.mjs`.

Benchmark `task2_scaffold_property_matched_benchmark`, split `bemis_murcko_scaffold_split`, decoys `dude_dekois_6prop_matched_tanimoto_ceiling_0.35`, 14 sanity-passing targets. The split and the decoy construction are untouched: changing the benchmark while tuning the method would make the comparison meaningless.

## Headline

**Group fusion raises mean BEDROC(20) from 0.6172 to 0.7274, and no single configuration is demonstrated to beat the baseline.** Both halves of that sentence matter.

19 of 20 fusion configurations beat the baseline on BEDROC, median gain +0.106, across independent choices of fingerprint and similarity metric (sign test p = 0.00004005). That consistency of direction is the evidence that fusion helps.

But 36 comparisons were made against one baseline, of which 6 have intervals excluding zero and **0 survive Holm correction**. At α = 0.05 roughly 1.8 of 36 would exclude zero by chance. No individual configuration here clears that bar.

### The gain is not evenly distributed, and this is the main caveat

For `fusion_max__morgan_r2_2048__tanimoto` against the baseline: mean +0.110 BEDROC but **median +0.009**, with 8 targets improved and 6 made worse. The mean is carried by three targets — DPP4 +0.745, ADRB2 +0.586, PDE5A +0.285 — while BRAF and JAK2 lose about 0.10 each.

So fusion is not a reliable per-target improvement. For a user screening one target it is close to a coin flip with a large upside tail. Reporting only the mean would misrepresent that.

## 1. Statistical power

### The published baseline interval is not a panel CI

Task 2 reports `tanimoto_cocrystal` at ROC-AUC 0.6616, "95% CI 0.5047–0.805". That interval is the arithmetic mean of the 14 per-target bootstrap intervals, because summarizeTargetGroup averages ci_low and ci_high like any other metric.

Resampling targets instead gives **0.571 to 0.7471** — width 0.176 against the published 0.300. The premise that "the CI spans 0.30 AUC so small gains are unmeasurable" is true of the published number and not of the panel's actual uncertainty.

### Targets needed, 80% power, α = 0.05 two-sided

| comparison | SD | n for +0.05 | n for +0.10 |
|---|---:|---:|---:|
| ROC-AUC, unpaired | 0.1844 | 107 | 27 |
| ROC-AUC, paired | 0.1167 | 43 | 11 |
| BEDROC(20), paired | 0.2556 | 206 | 52 |

Every comparison in this task is paired, so the paired rows apply. The BEDROC row is the binding one, since configurations are ranked on BEDROC: detecting a +0.05 BEDROC gain needs about **206 targets**, and +0.10 needs about **52**. The panel has 14.

**Panel expansion: not attempted.** Not attempted. The 15 targets are fixed by the committed benchmark, and the brief forbids changing the split or the decoy construction; rebuilding the panel would also re-derive the AVE-debiased decoys, so the new figures would not be comparable with Task 2's. Expanding it is a separate task with its own build step.

## 2. EF@1% is not usable at this panel size

The brief names EF@1% as a primary metric. The median test set is **68 compounds**, so the top 1% is **0.68 of a compound** — a top-1 check with a handful of reachable values, which is why nearly every fusion configuration reports an identical 3.143. It is kept in the tables for continuity and is not used to separate configurations. EF@5% addresses about 3.4 compounds.

BEDROC(20) is the usable early-recognition metric here, and is what the ranking below uses.

## 3. Results

Ranked by mean BEDROC(20). `Δ` is the paired difference against the baseline, with its bootstrap interval; `p_holm` is Holm-corrected across all 36 comparisons on this metric.

| configuration | BEDROC(20) | Δ vs baseline | p_holm | EF@1% | EF@5% | ROC-AUC | refs |
|---|---:|---|---:|---:|---:|---:|---:|
| `fusion_max__morgan_r3_2048__tanimoto` | **0.7481** | +0.131 [+0.015, +0.266] | 0.700 | 3.143 | 3.167 | 0.7345 | 17.1 |
| `fusion_max__morgan_r2_8192__tanimoto` | **0.7384** | +0.121 [+0.010, +0.254] | 1.000 | 3.143 | 3.000 | 0.7533 | 17.1 |
| `fusion_max__morgan_r2_4096__tanimoto` | **0.7362** | +0.119 [+0.006, +0.252] | 1.000 | 3.143 | 3.000 | 0.7522 | 17.1 |
| `fusion_max__torsion_4096__tanimoto` | **0.7352** | +0.118 [-0.024, +0.276] | 1.000 | 3.143 | 3.119 | 0.7638 | 17.1 |
| `fusion_max__morgan_r2_2048__tanimoto` | **0.7274** | +0.110 [-0.004, +0.248] | 1.000 | 3.143 | 2.905 | 0.7473 | 17.1 |
| `fusion_max__morgan_r2_2048__dice` | **0.7274** | +0.110 [-0.004, +0.248] | 1.000 | 3.143 | 2.905 | 0.7473 | 17.1 |
| `fusion_max__morgan_r2_2048__tversky_0.5_0.5` | **0.7274** | +0.110 [-0.004, +0.248] | 1.000 | 3.143 | 2.905 | 0.7473 | 17.1 |
| `fusion_max__morgan_count_r2__tanimoto_count` | **0.7230** | +0.106 [-0.019, +0.242] | 1.000 | 3.143 | 2.976 | 0.7404 | 17.1 |
| `fusion_max__morgan_count_r2__dice_count` | **0.7230** | +0.106 [-0.019, +0.242] | 1.000 | 3.143 | 2.976 | 0.7404 | 17.1 |
| `fusion_max__morgan_count_r2__minmax_count` | **0.7230** | +0.106 [-0.019, +0.242] | 1.000 | 3.143 | 2.976 | 0.7404 | 17.1 |
| `fusion_max__torsion_2048__tanimoto` | **0.7229** | +0.106 [-0.036, +0.261] | 1.000 | 3.143 | 3.024 | 0.7538 | 17.1 |
| `fusion_mean__morgan_r2_2048__tanimoto` | **0.7196** | +0.102 [-0.017, +0.240] | 1.000 | 3.143 | 3.167 | 0.7014 | 17.1 |
| `fusion_sum__morgan_r2_2048__tanimoto` | **0.7196** | +0.102 [-0.017, +0.240] | 1.000 | 3.143 | 3.167 | 0.7014 | 17.1 |
| `fusion_max__atom_pair_2048__tanimoto` | **0.7166** | +0.099 [-0.036, +0.243] | 1.000 | 3.429 | 3.238 | 0.7104 | 17.1 |
| `fusion_max_trainonly__morgan_r2_2048__tanimoto` | **0.7159** | +0.099 [-0.024, +0.243] | 1.000 | 2.857 | 3.095 | 0.7392 | 16.1 |
| `fusion_max__morgan_r2_2048__tversky_0.3_0.7` | **0.7063** | +0.089 [-0.031, +0.236] | 1.000 | 3.143 | 2.929 | 0.7438 | 17.1 |
| `fusion_max__atom_pair_4096__tanimoto` | **0.7036** | +0.086 [-0.074, +0.248] | 1.000 | 3.143 | 3.095 | 0.7388 | 17.1 |
| `fusion_max__morgan_r2_2048__tversky_0.2_0.8` | **0.7024** | +0.085 [-0.036, +0.230] | 1.000 | 3.143 | 3.000 | 0.7355 | 17.1 |
| `fusion_max__maccs__tanimoto` | **0.6589** | +0.042 [-0.118, +0.220] | 1.000 | 3.143 | 2.976 | 0.6742 | 17.1 |
| `cocrystal_only__morgan_r2_4096__tanimoto` | **0.6355** | +0.018 [-0.007, +0.051] | 1.000 | 2.857 | 2.786 | 0.6652 | 1 |
| `cocrystal_only__morgan_r2_8192__tanimoto` | **0.6300** | +0.013 [-0.011, +0.042] | 1.000 | 2.857 | 2.786 | 0.6629 | 1 |
| `baseline_cocrystal_only__morgan_r2_2048__tanimoto` | **0.6172** | _(baseline)_ | — | 2.571 | 2.714 | 0.6616 | 1 |
| `cocrystal_only__morgan_r2_2048__dice` | **0.6172** | +0.000 [+0.000, +0.000] | 1.000 | 2.571 | 2.714 | 0.6616 | 1 |
| `cocrystal_only__morgan_r2_2048__tversky_0.5_0.5` | **0.6172** | +0.000 [+0.000, +0.000] | 1.000 | 2.571 | 2.714 | 0.6616 | 1 |
| `cocrystal_only__morgan_r3_2048__tanimoto` | **0.6131** | -0.004 [-0.029, +0.019] | 1.000 | 2.571 | 2.714 | 0.6477 | 1 |
| `cocrystal_only__morgan_count_r2__tanimoto_count` | **0.6063** | -0.011 [-0.083, +0.049] | 1.000 | 3.143 | 2.691 | 0.6733 | 1 |
| `cocrystal_only__morgan_count_r2__dice_count` | **0.6063** | -0.011 [-0.083, +0.049] | 1.000 | 3.143 | 2.691 | 0.6733 | 1 |
| `cocrystal_only__morgan_count_r2__minmax_count` | **0.6063** | -0.011 [-0.083, +0.049] | 1.000 | 3.143 | 2.691 | 0.6733 | 1 |
| `cocrystal_only__morgan_r2_2048__tversky_0.3_0.7` | **0.5990** | -0.018 [-0.044, +0.005] | 1.000 | 2.857 | 2.619 | 0.6677 | 1 |
| `fusion_max__rdkit_2048__tanimoto` | **0.5905** | -0.027 [-0.193, +0.154] | 1.000 | 2.857 | 2.833 | 0.5892 | 17.1 |
| `cocrystal_only__torsion_2048__tanimoto` | **0.5852** | -0.032 [-0.110, +0.043] | 1.000 | 2.571 | 2.714 | 0.6871 | 1 |
| `cocrystal_only__torsion_4096__tanimoto` | **0.5809** | -0.036 [-0.102, +0.021] | 1.000 | 2.857 | 2.524 | 0.6918 | 1 |
| `cocrystal_only__morgan_r2_2048__tversky_0.2_0.8` | **0.5745** | -0.043 [-0.086, -0.004] | 1.000 | 2.857 | 2.524 | 0.6676 | 1 |
| `cocrystal_only__atom_pair_4096__tanimoto` | **0.5164** | -0.101 [-0.227, +0.013] | 1.000 | 2.571 | 2.143 | 0.6296 | 1 |
| `cocrystal_only__atom_pair_2048__tanimoto` | **0.5052** | -0.112 [-0.217, -0.014] | 0.748 | 2.857 | 2.214 | 0.6157 | 1 |
| `cocrystal_only__rdkit_2048__tanimoto` | **0.4950** | -0.122 [-0.258, -0.002] | 1.000 | 2.571 | 2.309 | 0.5700 | 1 |
| `cocrystal_only__maccs__tanimoto` | **0.4366** | -0.181 [-0.320, -0.051] | 0.144 | 2.286 | 2.024 | 0.5605 | 1 |

### Configurations that FAILED

Reported alongside the rest, as this project requires.

- `cocrystal_only__maccs__tanimoto` — -0.181 BEDROC [-0.320, -0.051], p_holm 0.144
- `cocrystal_only__rdkit_2048__tanimoto` — -0.122 BEDROC [-0.258, -0.002], p_holm 1.000
- `cocrystal_only__atom_pair_2048__tanimoto` — -0.112 BEDROC [-0.217, -0.014], p_holm 0.748
- `cocrystal_only__atom_pair_4096__tanimoto` — -0.101 BEDROC [-0.227, +0.013], p_holm 1.000
- `cocrystal_only__morgan_r2_2048__tversky_0.2_0.8` — -0.043 BEDROC [-0.086, -0.004], p_holm 1.000
- `cocrystal_only__torsion_4096__tanimoto` — -0.036 BEDROC [-0.102, +0.021], p_holm 1.000
- `cocrystal_only__torsion_2048__tanimoto` — -0.032 BEDROC [-0.110, +0.043], p_holm 1.000
- `fusion_max__rdkit_2048__tanimoto` — -0.027 BEDROC [-0.193, +0.154], p_holm 1.000
- `cocrystal_only__morgan_r2_2048__tversky_0.3_0.7` — -0.018 BEDROC [-0.044, +0.005], p_holm 1.000
- `cocrystal_only__morgan_count_r2__tanimoto_count` — -0.011 BEDROC [-0.083, +0.049], p_holm 1.000
- `cocrystal_only__morgan_count_r2__dice_count` — -0.011 BEDROC [-0.083, +0.049], p_holm 1.000
- `cocrystal_only__morgan_count_r2__minmax_count` — -0.011 BEDROC [-0.083, +0.049], p_holm 1.000
- `cocrystal_only__morgan_r3_2048__tanimoto` — -0.004 BEDROC [-0.029, +0.019], p_holm 1.000

MACCS is the worst of them at -0.181 — 168 bits of predefined substructure keys carry far less than a hashed circular fingerprint. Atom-pair and RDKit-path fingerprints are also clearly worse than Morgan against a single reference, and every one of them recovers most of the gap once fusion is applied, which is itself evidence that the reference set matters more than the descriptor.

### Identities worth noting, as correctness checks

- Binary **Dice** and **Tversky(0.5, 0.5)** are monotone transforms of Tanimoto, so they induce the same ranking and report Δ exactly 0.0000 with p = 1. Their presence in the table is a check that the harness is measuring ranking and not something else.
- **sum** and **mean** fusion are identical here, because the reference set size is fixed per target.
- The three count-based metrics agree with each other on every target.
- The baseline reproduces Task 2 exactly: ROC-AUC 0.6616, BEDROC 0.6172, EF@1% 2.5714.

## 4. Similarity metric and molecule size

Tversky weighted toward the reference only makes sense if the reference is the smaller molecule. It is not:

| | n | p25 | median | p75 | mean |
|---|---:|---:|---:|---:|---:|
| co-crystal ligands | 14 | 48.25 | **57** | 61.75 | 53 |
| library compounds | 928 | 40 | **52** | 62 | 51.6 |

On-bit counts of the Morgan r2 2048 fingerprint, which is what Tanimoto's denominator sees. The co-crystal ligands are marginally **larger**, not smaller, so the premise behind asymmetric Tversky does not hold on this panel — and the measurement bears that out: `tversky_0.2_0.8` against a single reference is -0.043 BEDROC, one of the few intervals to exclude zero in the wrong direction before correction.

## 5. FCFP is not available

MinimalLib honours radius and nBits for get_morgan_fp_as_uint8array and ignores useFeatures, features, useFeatureInvariants, useChirality and useBondTypes - each leaves the fingerprint byte-identical while radius changes it, so the options are parsed and those keys are unimplemented. FCFP was not approximated by hand-rolled pharmacophore typing, which would be a different descriptor under the same name.

## 6. Leakage control

references are the co-crystal ligand plus TRAINING-split actives only; every reference is checked against the held-out set by ChEMBL id and by canonical SMILES, and assertNoLeakage throws rather than reporting a contaminated number.

`fusion_max_trainonly__morgan_r2_2048__tanimoto` drops the co-crystal ligand and uses training actives alone, so the co-crystal's contribution can be read off: +0.099 BEDROC against the baseline, versus +0.110 with it included.

## 7. Limitation: fusion deepens the prior-knowledge dependence

Group fusion works by scoring a candidate against every active already known for the target. The baseline needs one crystal structure; fusion needs a body of previously discovered ligands — a mean of 17.1 references per target on this panel.

So performance improves and the prior-knowledge bias deepens at the same time. A ranker that leans on known actives will do best on exactly the targets that least need it, and worst on a target with one structure and no chemistry — which is the case a discovery tool is most often reached for. This is the same Goodhart problem Task 8 found for prior-chemistry effort on the target side, arriving on the compound side: the signal is real, and it rewards work already done.

It is also why the baseline is kept: a single-reference ranker is the only configuration here that is honest about a target with no known ligands.

## Reproducing

```
node benchmark/docking/scripts/task15_compound_ranking.mjs
```
