# Task 18 — Scaffold Split over Measured Weak Binders

Generated 2026-12-22T08:28:07.821Z by `benchmark/docking/scripts/build_task18_weak_binder_benchmark.mjs`.

## Why

Actives at pChEMBL >= 6 against MEASURED weak binders at pChEMBL < 5, split by Bemis-Murcko scaffold across both classes. Built to remove both artefacts at once: Task 1's negatives are measured but its MD5 split leaves 58.5% of test actives sharing a scaffold with training, while Task 2 splits by scaffold but its property-matched decoys are a learnable construction. No Tanimoto ceiling and no property matching are applied here - real weak binders may resemble potent ones, and pruning them would rebuild the construction this benchmark removes.

## Panel

| target | train a/w | test a/w | ratio | AVE | shared scaffolds | max neg→act Tanimoto | drug-likeness bias | sanity |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| EGFR | 33/54 | 29/44 | 1.52 | 0.098 | 0 | 0.74 | 0.290 | FAIL |
| ERBB2 | 33/55 | 29/44 | 1.52 | -0.131 | 0 | 0.80 | 0.409 | FAIL |
| ABL1 | 49/54 | 29/44 | 1.52 | 0.144 | 0 | 0.76 | 0.256 | FAIL |
| BRAF | 28/56 | 28/44 | 1.57 | 0.199 | 0 | 0.73 | 0.113 | PASS |
| JAK2 | 33/53 | 29/44 | 1.52 | 0.088 | 0 | 0.43 | 0.143 | PASS |
| ADRB2 | 37/55 | 29/44 | 1.52 | -0.031 | 0 | 0.81 | 0.145 | PASS |
| PTGS2 | 29/53 | 29/44 | 1.52 | -0.047 | 0 | 1.00 | 0.085 | PASS |
| HMGCR | 22/13 | 6/10 | 1.67 | 0.097 | 0 | 0.53 | 0.325 | FAIL |
| DPP4 | 33/56 | 29/44 | 1.52 | 0.043 | 0 | 0.84 | 0.083 | PASS |
| HIV1PR | 26/55 | 27/44 | 1.63 | -0.004 | 0 | 0.36 | 0.186 | FAIL |
| MPRO | 50/55 | 29/44 | 1.52 | 0.179 | 0 | 0.25 | 0.223 | FAIL |
| PDE5A | 28/55 | 28/45 | 1.61 | 0.194 | 0 | 0.65 | 0.110 | PASS |
| HDAC1 | 34/56 | 29/44 | 1.52 | 0.083 | 0 | 0.53 | 0.246 | FAIL |
| ESR1 | 38/55 | 29/44 | 1.52 | 0.039 | 0 | 0.51 | 0.166 | FAIL |
| F2 | 43/55 | 30/45 | 1.50 | 0.106 | 0 | 0.74 | 0.012 | PASS |

**7 of 15 targets pass.**

Failures, with the reason recorded rather than the threshold relaxed:

- `egfr` — drug-likeness alone separates the classes (bias 0.290)
- `erbb2` — drug-likeness alone separates the classes (bias 0.409)
- `abl1` — drug-likeness alone separates the classes (bias 0.256)
- `hmgcr` — only 6 test actives, need 15; only 10 test weak binders, need 30; drug-likeness alone separates the classes (bias 0.325)
- `hivpr` — drug-likeness alone separates the classes (bias 0.186)
- `sars_mpro` — drug-likeness alone separates the classes (bias 0.223)
- `hdac1` — drug-likeness alone separates the classes (bias 0.246)
- `esr1` — drug-likeness alone separates the classes (bias 0.166)

## What is deliberately absent

No Tanimoto ceiling between negatives and actives, and no property matching. The maximum negative-to-active similarity is reported per target above so the difficulty is visible rather than engineered away. Drug-likeness bias is still enforced, so a panel separable by a Lipinski filter alone would be flagged.

## Reproducing

```
node benchmark/docking/scripts/build_task18_weak_binder_benchmark.mjs
```
