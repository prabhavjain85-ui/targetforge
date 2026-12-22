# Task 18 — Scaffold Split over Measured Weak Binders

Generated 2026-12-22T08:45:36.823Z by `benchmark/docking/scripts/build_task18_weak_binder_benchmark.mjs`.

## Why

Actives at pChEMBL >= 6 against MEASURED weak binders at pChEMBL < 5, split by Bemis-Murcko scaffold across both classes. Built to remove both artefacts at once: Task 1's negatives are measured but its MD5 split leaves 58.5% of test actives sharing a scaffold with training, while Task 2 splits by scaffold but its property-matched decoys are a learnable construction. No Tanimoto ceiling and no property matching are applied here - real weak binders may resemble potent ones, and pruning them would rebuild the construction this benchmark removes.

## Panel

| target | train a/w | test a/w | ratio | AVE | shared scaffolds | max neg→act Tanimoto | drug-likeness bias | sanity |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| EGFR | 33/95 | 33/65 | 1.97 | 0.104 | 0 | 0.74 | 0.215 | FAIL |
| ERBB2 | 33/90 | 33/70 | 2.12 | -0.074 | 0 | 0.80 | 0.343 | FAIL |
| ABL1 | 49/88 | 48/72 | 1.50 | 0.062 | 0 | 0.68 | 0.255 | FAIL |
| BRAF | 28/90 | 28/70 | 2.50 | 0.146 | 0 | 0.73 | 0.035 | PASS |
| JAK2 | 33/88 | 33/72 | 2.18 | 0.086 | 0 | 0.46 | 0.082 | PASS |
| ADRB2 | 37/57 | 30/46 | 1.53 | -0.034 | 0 | 0.81 | 0.148 | PASS |
| PTGS2 | 26/88 | 27/72 | 2.67 | 0.040 | 0 | 1.00 | 0.033 | PASS |
| HMGCR | 25/15 | 7/11 | 1.57 | 0.060 | 0 | 0.53 | 0.208 | FAIL |
| DPP4 | 33/89 | 33/71 | 2.15 | 0.004 | 0 | 0.84 | 0.093 | PASS |
| HIV1PR | 26/88 | 27/72 | 2.67 | -0.030 | 0 | 0.40 | 0.163 | FAIL |
| MPRO | 49/90 | 45/68 | 1.51 | 0.179 | 0 | 0.58 | 0.170 | FAIL |
| PDE5A | 30/89 | 31/71 | 2.29 | 0.165 | 0 | 0.71 | 0.154 | FAIL |
| HDAC1 | 33/89 | 33/71 | 2.15 | 0.075 | 0 | 0.53 | 0.255 | FAIL |
| ESR1 | 38/88 | 39/71 | 1.82 | 0.078 | 0 | 0.51 | 0.191 | FAIL |
| F2 | 42/89 | 42/71 | 1.69 | 0.056 | 0 | 0.74 | 0.067 | PASS |
| JAK1 | 29/40 | 22/33 | 1.50 | 0.244 | 0 | 0.40 | 0.005 | PASS |
| CA2 | 39/89 | 39/70 | 1.79 | 0.107 | 0 | 0.47 | 0.294 | FAIL |
| DRD2 | 51/88 | 48/72 | 1.50 | 0.078 | 0 | 0.71 | 0.119 | PASS |
| HDAC6 | 40/88 | 41/72 | 1.76 | 0.121 | 0 | 0.82 | 0.037 | PASS |
| CA9 | 33/89 | 33/71 | 2.15 | 0.172 | 0 | 0.71 | 0.037 | PASS |
| SLC6A4 | 40/73 | 39/59 | 1.51 | 0.178 | 0 | 0.63 | 0.140 | PASS |
| BACE1 | 36/89 | 37/71 | 1.92 | 0.082 | 0 | 0.72 | 0.277 | FAIL |
| JAK3 | 30/51 | 27/41 | 1.52 | 0.074 | 0 | 0.32 | 0.110 | PASS |
| CA1 | 37/91 | 38/62 | 1.63 | 0.125 | 0 | 0.54 | 0.030 | PASS |
| HDAC2 | 41/88 | 42/72 | 1.71 | -0.001 | 0 | 0.72 | 0.055 | PASS |
| CA12 | 47/56 | 30/45 | 1.50 | 0.155 | 0 | 0.49 | 0.167 | FAIL |
| DRD3 | 55/62 | 33/50 | 1.52 | 0.032 | 0 | 0.46 | 0.175 | FAIL |
| HTR2A | 48/48 | 26/40 | 1.54 | 0.054 | 0 | 0.44 | 0.079 | PASS |
| HDAC3 | 41/88 | 42/72 | 1.71 | 0.075 | 0 | 0.72 | 0.078 | PASS |
| HDAC8 | 34/89 | 34/71 | 2.09 | 0.150 | 0 | 0.91 | 0.019 | PASS |
| HSD11B1 | 29/46 | 24/37 | 1.54 | 0.197 | 0 | 0.37 | 0.004 | PASS |
| KDR | 52/88 | 48/72 | 1.50 | 0.096 | 0 | 0.55 | 0.066 | PASS |
| OPRK1 | 39/88 | 39/72 | 1.85 | 0.043 | 0 | 0.53 | 0.086 | PASS |
| ADORA2A | 34/88 | 34/72 | 2.12 | -0.045 | 0 | 0.59 | 0.050 | PASS |
| ADORA1 | 32/83 | 33/67 | 2.03 | -0.075 | 0 | 0.85 | 0.188 | FAIL |
| HDAC4 | 42/89 | 42/71 | 1.69 | 0.110 | 0 | 0.59 | 0.086 | PASS |
| PIK3CD | 30/88 | 31/72 | 2.32 | 0.124 | 0 | 0.67 | 0.185 | FAIL |
| F10 | 45/88 | 45/72 | 1.60 | 0.157 | 0 | 0.74 | 0.294 | FAIL |
| PTGDR2 | 36/16 | 8/13 | 1.63 | -0.141 | 0 | 0.28 | 0.207 | FAIL |
| OPRD1 | 34/88 | 34/72 | 2.12 | 0.143 | 0 | 0.69 | 0.077 | PASS |
| SYK | 45/67 | 36/55 | 1.53 | 0.112 | 0 | 0.73 | 0.313 | FAIL |
| ACHE | 44/88 | 44/72 | 1.64 | 0.186 | 0 | 0.85 | 0.099 | PASS |
| CNR2 | 35/68 | 35/55 | 1.57 | 0.116 | 0 | 0.44 | 0.150 | FAIL |
| PDE10A | 51/27 | 14/22 | 1.57 | 0.316 | 0 | 0.38 | 0.062 | FAIL |
| HTR2C | 41/34 | 18/27 | 1.50 | 0.199 | 0 | 0.73 | 0.076 | FAIL |
| MAOB | 52/89 | 47/71 | 1.51 | 0.068 | 0 | 0.64 | 0.004 | PASS |
| CDK2 | 51/88 | 48/72 | 1.50 | 0.190 | 0 | 0.48 | 0.095 | PASS |
| PIK3CG | 39/88 | 40/72 | 1.80 | 0.121 | 0 | 0.81 | 0.251 | FAIL |
| PARP1 | 44/88 | 45/72 | 1.60 | 0.147 | 0 | 0.59 | 0.025 | PASS |
| GRM5 | 35/32 | 16/25 | 1.56 | 0.057 | 0 | 0.52 | 0.176 | FAIL |
| PIM2 | 29/15 | 8/12 | 1.50 | 0.074 | 0 | 0.55 | 0.031 | FAIL |
| AR | 42/81 | 43/66 | 1.53 | 0.118 | 0 | 0.48 | 0.192 | FAIL |
| CYP19A1 | 48/88 | 48/72 | 1.50 | 0.063 | 0 | 0.70 | 0.001 | PASS |
| MET | 18/76 | 18/62 | 3.44 | 0.081 | 0 | 0.39 | 0.385 | FAIL |
| PPARG | 33/80 | 34/66 | 1.94 | 0.054 | 0 | 0.65 | 0.221 | FAIL |
| GSK3B | 49/88 | 48/72 | 1.50 | 0.045 | 0 | 0.53 | 0.205 | FAIL |
| MMP13 | 23/89 | 24/71 | 2.96 | 0.211 | 0 | 0.38 | 0.051 | PASS |
| S1PR1 | 43/46 | 24/37 | 1.54 | 0.294 | 0 | 0.33 | 0.342 | FAIL |
| DRD4 | 56/26 | 14/22 | 1.57 | 0.052 | 0 | 0.32 | 0.013 | FAIL |
| CCR2 | 46/55 | 24/36 | 1.50 | 0.043 | 0 | 0.45 | 0.395 | FAIL |

**29 of 60 targets pass.**

Failures, with the reason recorded rather than the threshold relaxed:

- `egfr` — drug-likeness alone separates the classes (bias 0.215)
- `erbb2` — drug-likeness alone separates the classes (bias 0.343)
- `abl1` — drug-likeness alone separates the classes (bias 0.254)
- `hmgcr` — only 7 test actives, need 15; only 11 test weak binders, need 30; drug-likeness alone separates the classes (bias 0.208)
- `hivpr` — drug-likeness alone separates the classes (bias 0.163)
- `sars_mpro` — drug-likeness alone separates the classes (bias 0.170)
- `pde5a` — drug-likeness alone separates the classes (bias 0.154)
- `hdac1` — drug-likeness alone separates the classes (bias 0.255)
- `esr1` — drug-likeness alone separates the classes (bias 0.191)
- `ca2` — drug-likeness alone separates the classes (bias 0.294)
- `bace1` — drug-likeness alone separates the classes (bias 0.277)
- `ca12` — drug-likeness alone separates the classes (bias 0.167)
- `drd3` — drug-likeness alone separates the classes (bias 0.175)
- `adora1` — drug-likeness alone separates the classes (bias 0.188)
- `pik3cd` — drug-likeness alone separates the classes (bias 0.185)
- `f10` — drug-likeness alone separates the classes (bias 0.294)
- `ptgdr2` — only 8 test actives, need 15; only 13 test weak binders, need 30; drug-likeness alone separates the classes (bias 0.207)
- `syk` — drug-likeness alone separates the classes (bias 0.313)
- `cnr2` — drug-likeness alone separates the classes (bias 0.150)
- `pde10a` — only 14 test actives, need 15; only 22 test weak binders, need 30; AVE bias 0.316 exceeds 0.25
- `htr2c` — only 27 test weak binders, need 30
- `pik3cg` — drug-likeness alone separates the classes (bias 0.251)
- `grm5` — only 25 test weak binders, need 30; drug-likeness alone separates the classes (bias 0.176)
- `pim2` — only 8 test actives, need 15; only 12 test weak binders, need 30
- `ar` — drug-likeness alone separates the classes (bias 0.192)
- `met` — drug-likeness alone separates the classes (bias 0.385)
- `pparg` — drug-likeness alone separates the classes (bias 0.221)
- `gsk3b` — drug-likeness alone separates the classes (bias 0.205)
- `s1pr1` — drug-likeness alone separates the classes (bias 0.342); AVE bias 0.294 exceeds 0.25
- `drd4` — only 14 test actives, need 15; only 22 test weak binders, need 30
- `ccr2` — drug-likeness alone separates the classes (bias 0.395)

## What is deliberately absent

No Tanimoto ceiling between negatives and actives, and no property matching. The maximum negative-to-active similarity is reported per target above so the difficulty is visible rather than engineered away. Drug-likeness bias is still enforced, so a panel separable by a Lipinski filter alone would be flagged.

## Reproducing

```
node benchmark/docking/scripts/build_task18_weak_binder_benchmark.mjs
```
