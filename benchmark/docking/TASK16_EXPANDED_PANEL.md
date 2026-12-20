# Task 2 — Property-Matched Decoy Benchmark, Bemis–Murcko Scaffold Split & AVE Bias Report

- **Generated at:** `2026-12-20T16:25:48.031Z`
- **Before (Task 1):** `task1_chembl_weak_binder_benchmark` — ChEMBL weak binders (`pChEMBL < 5.0`), MD5 molecule-ID split (**3/15** targets passing decoy sanity checks)
- **After (Task 2):** `task2_scaffold_property_matched_benchmark` — DUD-E/DEKOIS 6-property-matched decoys (MW, cLogP, RotB, HBD, HBA, formal charge) with ECFP4 Tanimoto ceiling `<= 0.35` to all target actives, Bemis–Murcko scaffold splitting (**58/60** targets passing all decoy sanity checks)

## Key Findings (Before vs After Fixing the Benchmark)

1. **Decoy sanity pass rate increased from 3/15 to 58/60 targets:** Matching MW, cLogP, rotatable bonds, HBD, HBA, and formal charge per active eliminates the 1D physicochemical mismatch present in ChEMBL weak binders (where `druglikeness_only` deviated strongly from 0.50 on 8/11 targets and 4/15 targets lacked sufficient test actives). On the rebuilt benchmark, `(b) Drug-likeness only` sits at **mean ROC-AUC 0.481** (near random 0.500, as required for property-matched decoys).
2. **Eliminating molecule-ID analog leakage via Bemis–Murcko scaffold splitting reduces AVE bias and removes leaked scaffolds:** Removing shared scaffolds between train and test reduces mean per-target AVE bias from **0.146** (with up to 18 leaked scaffolds per target) to **0.072** (with **0** leaked scaffolds across all 15 targets).
3. **`heuristic-v2` STILL fails to beat `(c) Tanimoto to the staged co-crystal ligand` on the fixed benchmark:** On the rebuilt scaffold-split benchmark (58/60 sanity-passing targets), `(c) Tanimoto to the staged co-crystal ligand` achieves **mean ROC-AUC 0.614** (**EF@1% 2.21**, **EF@5% 2.07**, **BEDROC(20) 0.474**), whereas `(d) heuristic-v2` scores **mean ROC-AUC 0.498** (**EF@1% 1.57**, **EF@5% 1.39**, **BEDROC(20) 0.311**) — and rule-table-only `heuristic-v2 (d-0)` scores **0.481** (identical to `(b) drug-likeness only` at **0.481** and random chance).

## Table 1 — Before vs After Four-Ranker Comparison (Task 1 Legacy vs Task 2 Rebuilt Benchmark)

| Benchmark & Subset | Ranker | Mean ROC-AUC (Mean 95% CI) | Mean EF@1% | Mean EF@5% | Mean BEDROC(α=20) | Beats (b)? | Beats (c)? |
|---|---|---:|---:|---:|---:|:---:|:---:|
| BEFORE: Legacy ChEMBL Weak Binders — Sanity-Passing (3/15) | (a) Random (seeded uniform) | 0.439 (0.284–0.603) | 2.56 | 1.59 | 0.348 | No | No |
| BEFORE: Legacy ChEMBL Weak Binders — Sanity-Passing (3/15) | (b) Drug-likeness only (no target term) | 0.464 (0.314–0.625) | 0.85 | 0.85 | 0.233 | No | No |
| BEFORE: Legacy ChEMBL Weak Binders — Sanity-Passing (3/15) | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.777 (0.611–0.913) | 3.78 | 3.78 | 0.854 | Yes | No |
| BEFORE: Legacy ChEMBL Weak Binders — Sanity-Passing (3/15) | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.583 (0.430–0.740) | 2.82 | 2.82 | 0.631 | Yes | No |
| BEFORE: Legacy ChEMBL Weak Binders — Sanity-Passing (3/15) | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.464 (0.314–0.625) | 0.85 | 0.85 | 0.233 | No | No |
| BEFORE: Legacy ChEMBL Weak Binders — All Targets (15/15) | (a) Random (seeded uniform) | 0.502 (0.336–0.670) | 1.37 | 1.42 | 0.341 | Yes | No |
| BEFORE: Legacy ChEMBL Weak Binders — All Targets (15/15) | (b) Drug-likeness only (no target term) | 0.407 (0.275–0.544) | 0.74 | 0.72 | 0.221 | No | No |
| BEFORE: Legacy ChEMBL Weak Binders — All Targets (15/15) | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.684 (0.542–0.817) | 2.37 | 2.18 | 0.613 | Yes | No |
| BEFORE: Legacy ChEMBL Weak Binders — All Targets (15/15) | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.513 (0.374–0.649) | 1.58 | 1.66 | 0.437 | Yes | No |
| BEFORE: Legacy ChEMBL Weak Binders — All Targets (15/15) | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.407 (0.275–0.544) | 0.74 | 0.72 | 0.221 | No | No |
| AFTER: Property-Matched + Scaffold Split — Sanity-Passing (58/60) | (a) Random (seeded uniform) | 0.530 (0.369–0.689) | 0.55 | 0.76 | 0.246 | Yes | No |
| AFTER: Property-Matched + Scaffold Split — Sanity-Passing (58/60) | (b) Drug-likeness only (no target term) | 0.481 (0.326–0.637) | 0.87 | 0.93 | 0.231 | No | No |
| AFTER: Property-Matched + Scaffold Split — Sanity-Passing (58/60) | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.614 (0.462–0.758) | 2.21 | 2.07 | 0.474 | Yes | No |
| AFTER: Property-Matched + Scaffold Split — Sanity-Passing (58/60) | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.498 (0.341–0.656) | 1.57 | 1.39 | 0.311 | Yes | No |
| AFTER: Property-Matched + Scaffold Split — Sanity-Passing (58/60) | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.481 (0.326–0.637) | 0.87 | 0.93 | 0.231 | No | No |
| AFTER: Property-Matched + Scaffold Split — All Targets (60/60) | (a) Random (seeded uniform) | 0.531 (0.369–0.690) | 0.53 | 0.76 | 0.247 | Yes | No |
| AFTER: Property-Matched + Scaffold Split — All Targets (60/60) | (b) Drug-likeness only (no target term) | 0.480 (0.326–0.637) | 0.87 | 0.93 | 0.232 | No | No |
| AFTER: Property-Matched + Scaffold Split — All Targets (60/60) | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.611 (0.458–0.756) | 2.27 | 2.09 | 0.475 | Yes | No |
| AFTER: Property-Matched + Scaffold Split — All Targets (60/60) | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.497 (0.340–0.655) | 1.55 | 1.38 | 0.309 | Yes | No |
| AFTER: Property-Matched + Scaffold Split — All Targets (60/60) | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.480 (0.326–0.637) | 0.87 | 0.93 | 0.232 | No | No |

## Table 2 — Per-Target AVE Analog-Bias & Decoy Sanity Audit (Before vs After)

| Target (Gene) | Before: Leaked Scaffolds | After: Leaked Scaffolds | Before: AVE Bias (AA−AI / II−IA) | After: AVE Bias (AA−AI / II−IA) | After: Max Decoy–Active Tanimoto | After: ΔMW (Da) / ΔcLogP | Before Sanity | After Sanity |
|---|---:|---:|---:|---:|---:|---:|:---:|:---:|
| egfr (EGFR) | 16 | 0 | 0.650 (0.351 / 0.299) | 0.085 (0.028 / 0.057) | 0.329 | -1 / +0.14 | PASS | PASS |
| erbb2 (ERBB2) | 16 | 0 | 0.600 (0.226 / 0.375) | 0.096 (0.061 / 0.035) | 0.288 | +1.2 / +0.07 | FAIL | PASS |
| abl1 (ABL1) | 15 | 0 | 0.467 (0.101 / 0.366) | 0.027 (-0.012 / 0.039) | 0.302 | -1.2 / +0.2 | FAIL | PASS |
| braf (BRAF) | 15 | 0 | 0.735 (0.247 / 0.489) | 0.038 (-0.001 / 0.039) | 0.323 | -4.7 / +0.14 | FAIL | PASS |
| jak2 (JAK2) | 10 | 0 | 0.628 (0.395 / 0.233) | -0.004 (-0.030 / 0.027) | 0.347 | -8.8 / +0.08 | PASS | PASS |
| adrb2 (ADRB2) | 10 | 0 | 0.565 (0.230 / 0.335) | 0.237 (0.179 / 0.058) | 0.288 | +5.5 / +0.11 | FAIL | PASS |
| ptgs2 (PTGS2) | 14 | 0 | 0.299 (0.052 / 0.247) | 0.091 (0.032 / 0.059) | 0.259 | -4.3 / -0.02 | FAIL | PASS |
| hmgcr (HMGCR) | 11 | 0 | 0.743 (0.343 / 0.400) | 0.058 (0.026 / 0.032) | 0.350 | +8.9 / -0.47 | FAIL | PASS |
| dpp4 (DPP4) | 18 | 0 | 0.311 (0.012 / 0.299) | 0.144 (0.105 / 0.039) | 0.272 | +22.6 / -0.28 | FAIL | PASS |
| hivpr (HIV1PR) | 15 | 0 | 0.608 (0.266 / 0.343) | 0.311 (0.251 / 0.060) | 0.257 | +12 / -0.17 | FAIL | FAIL |
| sars_mpro (MPRO) | 10 | 0 | 0.401 (0.014 / 0.387) | 0.019 (-0.021 / 0.040) | 0.225 | -9.5 / -0.02 | FAIL | PASS |
| pde5a (PDE5A) | 15 | 0 | 0.774 (0.428 / 0.346) | 0.136 (0.090 / 0.046) | 0.235 | +4 / -0.12 | FAIL | PASS |
| hdac1 (HDAC1) | 13 | 0 | 0.586 (0.262 / 0.324) | 0.129 (0.086 / 0.043) | 0.323 | -5.9 / +0.04 | PASS | PASS |
| esr1 (ESR1) | 11 | 0 | 0.723 (0.477 / 0.246) | 0.068 (0.019 / 0.049) | 0.306 | -7.4 / +0.25 | FAIL | PASS |
| thrombin (F2) | 14 | 0 | 0.657 (0.311 / 0.346) | 0.046 (0.006 / 0.040) | 0.260 | +3.6 / -0.29 | FAIL | PASS |
| jak1 (JAK1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.050 (0.012 / 0.038) | 0.309 | -2.1 / -0.01 | FAIL | PASS |
| ca2 (CA2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.127 (0.076 / 0.051) | 0.310 | -0.5 / -0.26 | FAIL | PASS |
| drd2 (DRD2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.019 (-0.016 / 0.035) | 0.326 | -1.2 / -0.13 | FAIL | PASS |
| hdac6 (HDAC6) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.061 (0.013 / 0.049) | 0.333 | +60.6 / -0.12 | FAIL | PASS |
| ca9 (CA9) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.096 (0.029 / 0.067) | 0.228 | -0.4 / -0.15 | FAIL | PASS |
| slc6a4 (SLC6A4) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.023 (-0.028 / 0.051) | 0.318 | -8.1 / -0.02 | FAIL | PASS |
| bace1 (BACE1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.125 (0.071 / 0.054) | 0.274 | +10.5 / -0.43 | FAIL | PASS |
| jak3 (JAK3) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.006 (-0.028 / 0.033) | 0.281 | -1.7 / +0.09 | FAIL | PASS |
| ca1 (CA1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.216 (0.145 / 0.072) | 0.284 | +5.9 / -1.14 | FAIL | PASS |
| hdac2 (HDAC2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.027 (-0.008 / 0.035) | 0.284 | +8.9 / -0.12 | FAIL | PASS |
| ca12 (CA12) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.108 (0.042 / 0.065) | 0.322 | +6 / -0.45 | FAIL | PASS |
| drd3 (DRD3) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.026 (-0.018 / 0.044) | 0.311 | -7.7 / -0.05 | FAIL | PASS |
| htr2a (HTR2A) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.014 (-0.018 / 0.031) | 0.284 | -2.7 / -0.02 | FAIL | PASS |
| hdac3 (HDAC3) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.055 (0.028 / 0.028) | 0.278 | +41.3 / -0.02 | FAIL | PASS |
| hdac8 (HDAC8) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.055 (0.020 / 0.035) | 0.342 | +33 / +0.36 | FAIL | PASS |
| hsd11b1 (HSD11B1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.030 (-0.004 / 0.035) | 0.297 | +0 / +0.12 | FAIL | PASS |
| kdr (KDR) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.042 (-0.006 / 0.048) | 0.286 | -4 / +0.24 | FAIL | PASS |
| oprk1 (OPRK1) | 0 | 0 | 0.000 (0.000 / 0.000) | -0.001 (-0.049 / 0.048) | 0.300 | +103.3 / -1.05 | FAIL | PASS |
| adora2a (ADORA2A) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.008 (-0.024 / 0.032) | 0.300 | -1.4 / -0.24 | FAIL | PASS |
| adora1 (ADORA1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.110 (0.051 / 0.058) | 0.328 | +3.6 / -0.23 | FAIL | PASS |
| hdac4 (HDAC4) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.038 (0.001 / 0.038) | 0.302 | +45.6 / -0.35 | FAIL | PASS |
| pik3cd (PIK3CD) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.014 (-0.020 / 0.034) | 0.309 | +1.6 / +0.08 | FAIL | PASS |
| f10 (F10) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.070 (0.035 / 0.035) | 0.315 | +3.2 / -0.17 | FAIL | PASS |
| ptgdr2 (PTGDR2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.129 (0.093 / 0.036) | 0.329 | +0.3 / +0.05 | FAIL | PASS |
| oprd1 (OPRD1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.035 (-0.007 / 0.042) | 0.329 | +51.7 / -0.7 | FAIL | PASS |
| syk (SYK) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.036 (0.001 / 0.035) | 0.264 | +233 / -1.81 | FAIL | PASS |
| ache (ACHE) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.017 (-0.020 / 0.037) | 0.268 | -1.6 / +0.09 | FAIL | PASS |
| cnr2 (CNR2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.049 (0.005 / 0.044) | 0.340 | +5.2 / +0.13 | FAIL | PASS |
| pde10a (PDE10A) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.115 (0.068 / 0.046) | 0.253 | +0.7 / +0.15 | FAIL | PASS |
| htr2c (HTR2C) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.017 (-0.018 / 0.034) | 0.347 | +2.2 / +0.04 | FAIL | PASS |
| maob (MAOB) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.014 (-0.023 / 0.037) | 0.316 | -4.6 / -0.03 | FAIL | PASS |
| cdk2 (CDK2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.048 (0.002 / 0.046) | 0.279 | -3.7 / -0.03 | FAIL | PASS |
| pik3cg (PIK3CG) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.027 (-0.017 / 0.044) | 0.277 | -0.2 / +0.07 | FAIL | PASS |
| parp1 (PARP1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.089 (0.054 / 0.035) | 0.342 | +3.2 / -0.09 | FAIL | PASS |
| grm5 (GRM5) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.124 (0.075 / 0.050) | 0.333 | -8.4 / +0 | FAIL | PASS |
| pim2 (PIM2) | 0 | 0 | 0.000 (0.000 / 0.000) | -0.006 (-0.052 / 0.046) | 0.281 | -2.2 / -0.03 | FAIL | PASS |
| ar (AR) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.065 (0.000 / 0.065) | 0.303 | +6.4 / +0.46 | FAIL | PASS |
| cyp19a1 (CYP19A1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.018 (-0.040 / 0.058) | 0.302 | -2.3 / +0.12 | FAIL | PASS |
| met (MET) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.152 (0.112 / 0.040) | 0.344 | +7.4 / +0.04 | FAIL | PASS |
| pparg (PPARG) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.260 (0.227 / 0.033) | 0.282 | -1 / +0.08 | FAIL | FAIL |
| gsk3b (GSK3B) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.039 (-0.012 / 0.051) | 0.300 | -6.4 / +0.09 | FAIL | PASS |
| mmp13 (MMP13) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.140 (0.106 / 0.034) | 0.260 | +7.3 / -0.13 | FAIL | PASS |
| s1pr1 (S1PR1) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.102 (0.059 / 0.042) | 0.277 | -30 / +0.26 | FAIL | PASS |
| drd4 (DRD4) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.029 (-0.002 / 0.031) | 0.345 | +4.4 / +0.02 | FAIL | PASS |
| ccr2 (CCR2) | 0 | 0 | 0.000 (0.000 / 0.000) | 0.033 (0.002 / 0.031) | 0.345 | +7.9 / +0.06 | FAIL | PASS |

## Table 3 — Per-Target Four-Ranker Breakdown on Rebuilt Task 2 Benchmark

| Target (Gene / PDB) | Sanity | AVE Bias | Test Act / Dec | Ranker | ROC-AUC (95% CI) | EF@1% | EF@5% | BEDROC(α=20) |
|---|:---:|---:|---:|---|---:|---:|---:|---:|
| egfr (EGFR / 1M17) | PASS | 0.085 | 17 / 51 | (a) Random (seeded uniform) | 0.448 (0.301–0.611) | 0.00 | 1.33 | 0.273 |
| egfr (EGFR / 1M17) | PASS | 0.085 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.460 (0.300–0.610) | 0.77 | 0.77 | 0.194 |
| egfr (EGFR / 1M17) | PASS | 0.085 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.710 (0.527–0.892) | 4.00 | 4.00 | 0.916 |
| egfr (EGFR / 1M17) | PASS | 0.085 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.623 (0.439–0.805) | 4.00 | 4.00 | 0.850 |
| egfr (EGFR / 1M17) | PASS | 0.085 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.460 (0.300–0.610) | 0.77 | 0.77 | 0.194 |
| erbb2 (ERBB2 / 3PP0) | PASS | 0.096 | 16 / 48 | (a) Random (seeded uniform) | 0.490 (0.320–0.657) | 0.00 | 1.33 | 0.295 |
| erbb2 (ERBB2 / 3PP0) | PASS | 0.096 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.485 (0.311–0.654) | 0.80 | 0.80 | 0.204 |
| erbb2 (ERBB2 / 3PP0) | PASS | 0.096 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.778 (0.628–0.910) | 4.00 | 4.00 | 0.853 |
| erbb2 (ERBB2 / 3PP0) | PASS | 0.096 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.488 (0.318–0.654) | 0.80 | 0.80 | 0.204 |
| erbb2 (ERBB2 / 3PP0) | PASS | 0.096 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.485 (0.311–0.654) | 0.80 | 0.80 | 0.204 |
| abl1 (ABL1 / 1IEP) | PASS | 0.027 | 17 / 51 | (a) Random (seeded uniform) | 0.512 (0.350–0.679) | 4.00 | 1.33 | 0.365 |
| abl1 (ABL1 / 1IEP) | PASS | 0.027 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.495 (0.344–0.659) | 1.00 | 1.00 | 0.247 |
| abl1 (ABL1 / 1IEP) | PASS | 0.027 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.453 (0.291–0.624) | 0.00 | 1.33 | 0.281 |
| abl1 (ABL1 / 1IEP) | PASS | 0.027 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.495 (0.344–0.659) | 1.00 | 1.00 | 0.247 |
| abl1 (ABL1 / 1IEP) | PASS | 0.027 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.495 (0.344–0.659) | 1.00 | 1.00 | 0.247 |
| braf (BRAF / 4XV2) | PASS | 0.038 | 16 / 48 | (a) Random (seeded uniform) | 0.549 (0.382–0.723) | 0.00 | 0.00 | 0.281 |
| braf (BRAF / 4XV2) | PASS | 0.038 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.494 (0.339–0.668) | 1.33 | 1.33 | 0.317 |
| braf (BRAF / 4XV2) | PASS | 0.038 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.805 (0.674–0.915) | 4.00 | 4.00 | 0.862 |
| braf (BRAF / 4XV2) | PASS | 0.038 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.494 (0.339–0.668) | 1.33 | 1.33 | 0.317 |
| braf (BRAF / 4XV2) | PASS | 0.038 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.494 (0.339–0.668) | 1.33 | 1.33 | 0.317 |
| jak2 (JAK2 / 4JI9) | PASS | -0.004 | 16 / 48 | (a) Random (seeded uniform) | 0.668 (0.500–0.822) | 4.00 | 4.00 | 0.719 |
| jak2 (JAK2 / 4JI9) | PASS | -0.004 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.440 (0.286–0.576) | 0.71 | 0.71 | 0.180 |
| jak2 (JAK2 / 4JI9) | PASS | -0.004 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.508 (0.326–0.661) | 0.00 | 1.33 | 0.218 |
| jak2 (JAK2 / 4JI9) | PASS | -0.004 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.440 (0.286–0.576) | 0.71 | 0.71 | 0.180 |
| jak2 (JAK2 / 4JI9) | PASS | -0.004 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.440 (0.286–0.576) | 0.71 | 0.71 | 0.180 |
| adrb2 (ADRB2 / 3SN6) | PASS | 0.237 | 17 / 51 | (a) Random (seeded uniform) | 0.414 (0.272–0.575) | 0.00 | 1.33 | 0.220 |
| adrb2 (ADRB2 / 3SN6) | PASS | 0.237 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.477 (0.314–0.638) | 0.89 | 0.89 | 0.227 |
| adrb2 (ADRB2 / 3SN6) | PASS | 0.237 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.606 (0.419–0.779) | 0.00 | 1.33 | 0.386 |
| adrb2 (ADRB2 / 3SN6) | PASS | 0.237 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.471 (0.312–0.630) | 0.00 | 0.30 | 0.131 |
| adrb2 (ADRB2 / 3SN6) | PASS | 0.237 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.477 (0.314–0.638) | 0.89 | 0.89 | 0.227 |
| ptgs2 (PTGS2 / 1CX2) | PASS | 0.091 | 16 / 48 | (a) Random (seeded uniform) | 0.643 (0.486–0.800) | 0.00 | 0.00 | 0.241 |
| ptgs2 (PTGS2 / 1CX2) | PASS | 0.091 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.490 (0.343–0.637) | 0.98 | 0.98 | 0.246 |
| ptgs2 (PTGS2 / 1CX2) | PASS | 0.091 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.740 (0.573–0.891) | 4.00 | 4.00 | 0.874 |
| ptgs2 (PTGS2 / 1CX2) | PASS | 0.091 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.551 (0.373–0.714) | 4.00 | 4.00 | 0.685 |
| ptgs2 (PTGS2 / 1CX2) | PASS | 0.091 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.490 (0.343–0.637) | 0.98 | 0.98 | 0.246 |
| hmgcr (HMGCR / 1HWK) | PASS | 0.058 | 16 / 48 | (a) Random (seeded uniform) | 0.508 (0.323–0.679) | 0.00 | 1.33 | 0.204 |
| hmgcr (HMGCR / 1HWK) | PASS | 0.058 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.493 (0.341–0.647) | 1.00 | 1.00 | 0.249 |
| hmgcr (HMGCR / 1HWK) | PASS | 0.058 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.678 (0.483–0.843) | 4.00 | 4.00 | 0.874 |
| hmgcr (HMGCR / 1HWK) | PASS | 0.058 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.544 (0.370–0.718) | 4.00 | 3.00 | 0.600 |
| hmgcr (HMGCR / 1HWK) | PASS | 0.058 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.493 (0.341–0.647) | 1.00 | 1.00 | 0.249 |
| dpp4 (DPP4 / 4A5S) | PASS | 0.144 | 16 / 48 | (a) Random (seeded uniform) | 0.383 (0.231–0.541) | 0.00 | 1.33 | 0.212 |
| dpp4 (DPP4 / 4A5S) | PASS | 0.144 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.490 (0.331–0.661) | 1.07 | 1.07 | 0.267 |
| dpp4 (DPP4 / 4A5S) | PASS | 0.144 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.723 (0.590–0.842) | 0.00 | 0.00 | 0.211 |
| dpp4 (DPP4 / 4A5S) | PASS | 0.144 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.490 (0.331–0.661) | 1.07 | 1.07 | 0.267 |
| dpp4 (DPP4 / 4A5S) | PASS | 0.144 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.490 (0.331–0.661) | 1.07 | 1.07 | 0.267 |
| hivpr (HIV1PR / 1HVR) | FAIL | 0.311 | 16 / 48 | (a) Random (seeded uniform) | 0.496 (0.316–0.685) | 0.00 | 1.33 | 0.289 |
| hivpr (HIV1PR / 1HVR) | FAIL | 0.311 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.475 (0.303–0.642) | 1.00 | 1.00 | 0.226 |
| hivpr (HIV1PR / 1HVR) | FAIL | 0.311 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.527 (0.351–0.707) | 4.00 | 4.00 | 0.638 |
| hivpr (HIV1PR / 1HVR) | FAIL | 0.311 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.478 (0.306–0.645) | 1.00 | 1.00 | 0.226 |
| hivpr (HIV1PR / 1HVR) | FAIL | 0.311 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.475 (0.303–0.642) | 1.00 | 1.00 | 0.226 |
| sars_mpro (MPRO / 7BQY) | PASS | 0.019 | 16 / 48 | (a) Random (seeded uniform) | 0.576 (0.407–0.759) | 4.00 | 2.67 | 0.568 |
| sars_mpro (MPRO / 7BQY) | PASS | 0.019 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.452 (0.286–0.617) | 0.89 | 0.89 | 0.224 |
| sars_mpro (MPRO / 7BQY) | PASS | 0.019 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.232 (0.091–0.394) | 0.00 | 0.00 | 0.012 |
| sars_mpro (MPRO / 7BQY) | PASS | 0.019 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.452 (0.286–0.617) | 0.89 | 0.89 | 0.224 |
| sars_mpro (MPRO / 7BQY) | PASS | 0.019 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.452 (0.286–0.617) | 0.89 | 0.89 | 0.224 |
| pde5a (PDE5A / 1UDT) | PASS | 0.136 | 17 / 51 | (a) Random (seeded uniform) | 0.469 (0.323–0.614) | 0.00 | 0.00 | 0.114 |
| pde5a (PDE5A / 1UDT) | PASS | 0.136 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.504 (0.355–0.665) | 0.92 | 0.92 | 0.233 |
| pde5a (PDE5A / 1UDT) | PASS | 0.136 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.495 (0.311–0.679) | 4.00 | 4.00 | 0.673 |
| pde5a (PDE5A / 1UDT) | PASS | 0.136 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.573 (0.405–0.726) | 4.00 | 4.00 | 0.631 |
| pde5a (PDE5A / 1UDT) | PASS | 0.136 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.504 (0.355–0.665) | 0.92 | 0.92 | 0.233 |
| hdac1 (HDAC1 / 4LXZ) | PASS | 0.129 | 17 / 51 | (a) Random (seeded uniform) | 0.423 (0.261–0.581) | 0.00 | 0.00 | 0.234 |
| hdac1 (HDAC1 / 4LXZ) | PASS | 0.129 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.502 (0.346–0.662) | 1.08 | 1.08 | 0.271 |
| hdac1 (HDAC1 / 4LXZ) | PASS | 0.129 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.886 (0.751–0.985) | 4.00 | 4.00 | 0.968 |
| hdac1 (HDAC1 / 4LXZ) | PASS | 0.129 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.637 (0.464–0.808) | 4.00 | 4.00 | 0.771 |
| hdac1 (HDAC1 / 4LXZ) | PASS | 0.129 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.502 (0.346–0.662) | 1.08 | 1.08 | 0.271 |
| esr1 (ESR1 / 3ERT) | PASS | 0.068 | 17 / 51 | (a) Random (seeded uniform) | 0.648 (0.491–0.788) | 4.00 | 2.67 | 0.548 |
| esr1 (ESR1 / 3ERT) | PASS | 0.068 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.472 (0.318–0.633) | 0.87 | 0.87 | 0.219 |
| esr1 (ESR1 / 3ERT) | PASS | 0.068 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.892 (0.782–0.971) | 4.00 | 4.00 | 0.914 |
| esr1 (ESR1 / 3ERT) | PASS | 0.068 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.543 (0.369–0.709) | 4.00 | 2.96 | 0.569 |
| esr1 (ESR1 / 3ERT) | PASS | 0.068 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.472 (0.318–0.633) | 0.87 | 0.87 | 0.219 |
| thrombin (F2 / 1PPB) | PASS | 0.046 | 18 / 54 | (a) Random (seeded uniform) | 0.555 (0.407–0.707) | 0.00 | 2.00 | 0.340 |
| thrombin (F2 / 1PPB) | PASS | 0.046 | 18 / 54 | (b) Drug-likeness only (no target term) | 0.502 (0.334–0.659) | 1.00 | 1.00 | 0.252 |
| thrombin (F2 / 1PPB) | PASS | 0.046 | 18 / 54 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.758 (0.619–0.882) | 4.00 | 2.00 | 0.599 |
| thrombin (F2 / 1PPB) | PASS | 0.046 | 18 / 54 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.520 (0.349–0.672) | 4.00 | 1.75 | 0.435 |
| thrombin (F2 / 1PPB) | PASS | 0.046 | 18 / 54 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.502 (0.334–0.659) | 1.00 | 1.00 | 0.252 |
| jak1 (JAK1 / 6N7A) | PASS | 0.050 | 17 / 51 | (a) Random (seeded uniform) | 0.496 (0.318–0.662) | 0.00 | 0.00 | 0.175 |
| jak1 (JAK1 / 6N7A) | PASS | 0.050 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.458 (0.306–0.618) | 0.62 | 0.62 | 0.158 |
| jak1 (JAK1 / 6N7A) | PASS | 0.050 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.548 (0.400–0.698) | 0.00 | 0.00 | 0.148 |
| jak1 (JAK1 / 6N7A) | PASS | 0.050 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.458 (0.306–0.618) | 0.62 | 0.62 | 0.158 |
| jak1 (JAK1 / 6N7A) | PASS | 0.050 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.458 (0.306–0.618) | 0.62 | 0.62 | 0.158 |
| ca2 (CA2 / 3K34) | PASS | 0.127 | 16 / 48 | (a) Random (seeded uniform) | 0.523 (0.365–0.690) | 0.00 | 1.33 | 0.284 |
| ca2 (CA2 / 3K34) | PASS | 0.127 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.462 (0.317–0.624) | 0.95 | 0.95 | 0.238 |
| ca2 (CA2 / 3K34) | PASS | 0.127 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.943 (0.882–0.992) | 4.00 | 4.00 | 0.949 |
| ca2 (CA2 / 3K34) | PASS | 0.127 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.462 (0.317–0.624) | 0.95 | 0.95 | 0.238 |
| ca2 (CA2 / 3K34) | PASS | 0.127 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.462 (0.317–0.624) | 0.95 | 0.95 | 0.238 |
| drd2 (DRD2 / 6CM4) | PASS | 0.019 | 16 / 48 | (a) Random (seeded uniform) | 0.465 (0.319–0.606) | 0.00 | 0.00 | 0.015 |
| drd2 (DRD2 / 6CM4) | PASS | 0.019 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.490 (0.326–0.653) | 1.05 | 1.05 | 0.265 |
| drd2 (DRD2 / 6CM4) | PASS | 0.019 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.570 (0.414–0.719) | 4.00 | 1.33 | 0.335 |
| drd2 (DRD2 / 6CM4) | PASS | 0.019 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.490 (0.326–0.653) | 1.05 | 1.05 | 0.265 |
| drd2 (DRD2 / 6CM4) | PASS | 0.019 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.490 (0.326–0.653) | 1.05 | 1.05 | 0.265 |
| hdac6 (HDAC6 / 5WPB) | PASS | 0.061 | 17 / 51 | (a) Random (seeded uniform) | 0.501 (0.340–0.653) | 0.00 | 1.33 | 0.160 |
| hdac6 (HDAC6 / 5WPB) | PASS | 0.061 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.475 (0.317–0.644) | 0.00 | 0.44 | 0.178 |
| hdac6 (HDAC6 / 5WPB) | PASS | 0.061 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.356 (0.196–0.540) | 0.00 | 0.67 | 0.215 |
| hdac6 (HDAC6 / 5WPB) | PASS | 0.061 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.475 (0.317–0.644) | 0.00 | 0.44 | 0.178 |
| hdac6 (HDAC6 / 5WPB) | PASS | 0.061 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.475 (0.317–0.644) | 0.00 | 0.44 | 0.178 |
| ca9 (CA9 / 6G9U) | PASS | 0.096 | 17 / 51 | (a) Random (seeded uniform) | 0.509 (0.338–0.681) | 4.00 | 1.33 | 0.325 |
| ca9 (CA9 / 6G9U) | PASS | 0.096 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.446 (0.312–0.595) | 0.82 | 0.82 | 0.207 |
| ca9 (CA9 / 6G9U) | PASS | 0.096 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.743 (0.603–0.869) | 4.00 | 2.67 | 0.675 |
| ca9 (CA9 / 6G9U) | PASS | 0.096 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.446 (0.312–0.595) | 0.82 | 0.82 | 0.207 |
| ca9 (CA9 / 6G9U) | PASS | 0.096 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.446 (0.312–0.595) | 0.82 | 0.82 | 0.207 |
| slc6a4 (SLC6A4 / 5I6X) | PASS | 0.023 | 16 / 48 | (a) Random (seeded uniform) | 0.565 (0.395–0.731) | 4.00 | 1.33 | 0.466 |
| slc6a4 (SLC6A4 / 5I6X) | PASS | 0.023 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.471 (0.323–0.629) | 0.91 | 0.91 | 0.229 |
| slc6a4 (SLC6A4 / 5I6X) | PASS | 0.023 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.434 (0.262–0.601) | 0.00 | 0.00 | 0.096 |
| slc6a4 (SLC6A4 / 5I6X) | PASS | 0.023 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.471 (0.323–0.629) | 0.91 | 0.91 | 0.229 |
| slc6a4 (SLC6A4 / 5I6X) | PASS | 0.023 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.471 (0.323–0.629) | 0.91 | 0.91 | 0.229 |
| bace1 (BACE1 / 6UWP) | PASS | 0.125 | 17 / 51 | (a) Random (seeded uniform) | 0.483 (0.311–0.648) | 0.00 | 0.00 | 0.153 |
| bace1 (BACE1 / 6UWP) | PASS | 0.125 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.450 (0.281–0.617) | 0.00 | 0.89 | 0.217 |
| bace1 (BACE1 / 6UWP) | PASS | 0.125 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.308 (0.179–0.430) | 0.00 | 0.00 | 0.001 |
| bace1 (BACE1 / 6UWP) | PASS | 0.125 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.450 (0.281–0.617) | 0.00 | 0.89 | 0.217 |
| bace1 (BACE1 / 6UWP) | PASS | 0.125 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.450 (0.281–0.617) | 0.00 | 0.89 | 0.217 |
| jak3 (JAK3 / 5LWM) | PASS | 0.006 | 17 / 51 | (a) Random (seeded uniform) | 0.535 (0.389–0.690) | 0.00 | 0.00 | 0.075 |
| jak3 (JAK3 / 5LWM) | PASS | 0.006 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.468 (0.320–0.621) | 0.90 | 0.90 | 0.227 |
| jak3 (JAK3 / 5LWM) | PASS | 0.006 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.588 (0.437–0.744) | 4.00 | 2.67 | 0.429 |
| jak3 (JAK3 / 5LWM) | PASS | 0.006 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.482 (0.332–0.644) | 4.00 | 1.87 | 0.407 |
| jak3 (JAK3 / 5LWM) | PASS | 0.006 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.468 (0.320–0.621) | 0.90 | 0.90 | 0.227 |
| ca1 (CA1 / 6I0J) | PASS | 0.216 | 17 / 51 | (a) Random (seeded uniform) | 0.484 (0.332–0.640) | 0.00 | 0.00 | 0.185 |
| ca1 (CA1 / 6I0J) | PASS | 0.216 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.483 (0.331–0.631) | 0.80 | 0.80 | 0.202 |
| ca1 (CA1 / 6I0J) | PASS | 0.216 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.969 (0.917–1.000) | 4.00 | 4.00 | 0.893 |
| ca1 (CA1 / 6I0J) | PASS | 0.216 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.483 (0.331–0.631) | 0.80 | 0.80 | 0.202 |
| ca1 (CA1 / 6I0J) | PASS | 0.216 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.483 (0.331–0.631) | 0.80 | 0.80 | 0.202 |
| hdac2 (HDAC2 / 7KBG) | PASS | 0.027 | 17 / 51 | (a) Random (seeded uniform) | 0.588 (0.414–0.742) | 4.00 | 1.33 | 0.498 |
| hdac2 (HDAC2 / 7KBG) | PASS | 0.027 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.511 (0.358–0.667) | 1.17 | 1.17 | 0.293 |
| hdac2 (HDAC2 / 7KBG) | PASS | 0.027 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.415 (0.263–0.572) | 0.00 | 0.00 | 0.131 |
| hdac2 (HDAC2 / 7KBG) | PASS | 0.027 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.511 (0.358–0.667) | 1.17 | 1.17 | 0.293 |
| hdac2 (HDAC2 / 7KBG) | PASS | 0.027 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.511 (0.358–0.667) | 1.17 | 1.17 | 0.293 |
| ca12 (CA12 / 5MSA) | PASS | 0.108 | 16 / 48 | (a) Random (seeded uniform) | 0.458 (0.279–0.637) | 0.00 | 0.00 | 0.168 |
| ca12 (CA12 / 5MSA) | PASS | 0.108 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.492 (0.323–0.638) | 0.94 | 0.94 | 0.237 |
| ca12 (CA12 / 5MSA) | PASS | 0.108 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.911 (0.792–0.989) | 4.00 | 4.00 | 0.944 |
| ca12 (CA12 / 5MSA) | PASS | 0.108 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.492 (0.323–0.638) | 0.94 | 0.94 | 0.237 |
| ca12 (CA12 / 5MSA) | PASS | 0.108 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.492 (0.323–0.638) | 0.94 | 0.94 | 0.237 |
| drd3 (DRD3 / 3PBL) | PASS | 0.026 | 16 / 48 | (a) Random (seeded uniform) | 0.556 (0.391–0.703) | 0.00 | 0.00 | 0.115 |
| drd3 (DRD3 / 3PBL) | PASS | 0.026 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.481 (0.327–0.641) | 0.93 | 0.93 | 0.235 |
| drd3 (DRD3 / 3PBL) | PASS | 0.026 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.622 (0.467–0.764) | 0.00 | 1.33 | 0.278 |
| drd3 (DRD3 / 3PBL) | PASS | 0.026 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.471 (0.325–0.626) | 0.00 | 0.62 | 0.172 |
| drd3 (DRD3 / 3PBL) | PASS | 0.026 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.481 (0.327–0.641) | 0.93 | 0.93 | 0.235 |
| htr2a (HTR2A / 6A94) | PASS | 0.014 | 17 / 51 | (a) Random (seeded uniform) | 0.543 (0.387–0.701) | 0.00 | 0.00 | 0.237 |
| htr2a (HTR2A / 6A94) | PASS | 0.014 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.523 (0.379–0.664) | 1.03 | 1.03 | 0.259 |
| htr2a (HTR2A / 6A94) | PASS | 0.014 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.443 (0.296–0.592) | 0.00 | 0.00 | 0.085 |
| htr2a (HTR2A / 6A94) | PASS | 0.014 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.518 (0.372–0.661) | 1.03 | 1.03 | 0.259 |
| htr2a (HTR2A / 6A94) | PASS | 0.014 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.523 (0.379–0.664) | 1.03 | 1.03 | 0.259 |
| hdac3 (HDAC3 / 4A69) | PASS | 0.055 | 17 / 51 | (a) Random (seeded uniform) | 0.582 (0.417–0.738) | 0.00 | 0.00 | 0.132 |
| hdac3 (HDAC3 / 4A69) | PASS | 0.055 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.508 (0.350–0.659) | 1.03 | 1.03 | 0.259 |
| hdac3 (HDAC3 / 4A69) | PASS | 0.055 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.496 (0.337–0.649) | 0.00 | 0.00 | 0.153 |
| hdac3 (HDAC3 / 4A69) | PASS | 0.055 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.508 (0.350–0.659) | 1.03 | 1.03 | 0.259 |
| hdac3 (HDAC3 / 4A69) | PASS | 0.055 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.508 (0.350–0.659) | 1.03 | 1.03 | 0.259 |
| hdac8 (HDAC8 / 7JVU) | PASS | 0.055 | 16 / 48 | (a) Random (seeded uniform) | 0.596 (0.429–0.773) | 0.00 | 0.00 | 0.215 |
| hdac8 (HDAC8 / 7JVU) | PASS | 0.055 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.482 (0.322–0.656) | 1.00 | 1.00 | 0.250 |
| hdac8 (HDAC8 / 7JVU) | PASS | 0.055 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.879 (0.744–0.976) | 4.00 | 4.00 | 0.891 |
| hdac8 (HDAC8 / 7JVU) | PASS | 0.055 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.532 (0.371–0.701) | 4.00 | 2.80 | 0.524 |
| hdac8 (HDAC8 / 7JVU) | PASS | 0.055 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.482 (0.322–0.656) | 1.00 | 1.00 | 0.250 |
| hsd11b1 (HSD11B1 / 1XU9) | PASS | 0.030 | 18 / 54 | (a) Random (seeded uniform) | 0.552 (0.397–0.701) | 0.00 | 0.00 | 0.144 |
| hsd11b1 (HSD11B1 / 1XU9) | PASS | 0.030 | 18 / 54 | (b) Drug-likeness only (no target term) | 0.500 (0.344–0.645) | 1.00 | 1.00 | 0.252 |
| hsd11b1 (HSD11B1 / 1XU9) | PASS | 0.030 | 18 / 54 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.468 (0.315–0.639) | 0.00 | 1.00 | 0.205 |
| hsd11b1 (HSD11B1 / 1XU9) | PASS | 0.030 | 18 / 54 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.500 (0.344–0.645) | 1.00 | 1.00 | 0.252 |
| hsd11b1 (HSD11B1 / 1XU9) | PASS | 0.030 | 18 / 54 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.500 (0.344–0.645) | 1.00 | 1.00 | 0.252 |
| kdr (KDR / 2XIR) | PASS | 0.042 | 17 / 51 | (a) Random (seeded uniform) | 0.629 (0.487–0.770) | 0.00 | 0.00 | 0.148 |
| kdr (KDR / 2XIR) | PASS | 0.042 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.454 (0.307–0.613) | 0.70 | 0.70 | 0.175 |
| kdr (KDR / 2XIR) | PASS | 0.042 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.616 (0.452–0.777) | 4.00 | 2.67 | 0.522 |
| kdr (KDR / 2XIR) | PASS | 0.042 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.454 (0.307–0.613) | 0.70 | 0.70 | 0.175 |
| kdr (KDR / 2XIR) | PASS | 0.042 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.454 (0.307–0.613) | 0.70 | 0.70 | 0.175 |
| oprk1 (OPRK1 / 4DJH) | PASS | -0.001 | 16 / 48 | (a) Random (seeded uniform) | 0.439 (0.279–0.589) | 0.00 | 0.00 | 0.109 |
| oprk1 (OPRK1 / 4DJH) | PASS | -0.001 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.490 (0.327–0.650) | 0.86 | 0.86 | 0.216 |
| oprk1 (OPRK1 / 4DJH) | PASS | -0.001 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.783 (0.652–0.903) | 0.00 | 2.00 | 0.516 |
| oprk1 (OPRK1 / 4DJH) | PASS | -0.001 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.490 (0.327–0.650) | 0.86 | 0.86 | 0.216 |
| oprk1 (OPRK1 / 4DJH) | PASS | -0.001 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.490 (0.327–0.650) | 0.86 | 0.86 | 0.216 |
| adora2a (ADORA2A / 5NM4) | PASS | 0.008 | 16 / 48 | (a) Random (seeded uniform) | 0.458 (0.285–0.635) | 0.00 | 0.00 | 0.158 |
| adora2a (ADORA2A / 5NM4) | PASS | 0.008 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.483 (0.329–0.639) | 0.93 | 0.93 | 0.235 |
| adora2a (ADORA2A / 5NM4) | PASS | 0.008 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.359 (0.199–0.534) | 0.00 | 0.00 | 0.100 |
| adora2a (ADORA2A / 5NM4) | PASS | 0.008 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.483 (0.329–0.639) | 0.93 | 0.93 | 0.235 |
| adora2a (ADORA2A / 5NM4) | PASS | 0.008 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.483 (0.329–0.639) | 0.93 | 0.93 | 0.235 |
| adora1 (ADORA1 / 5UEN) | PASS | 0.110 | 16 / 48 | (a) Random (seeded uniform) | 0.505 (0.339–0.675) | 0.00 | 0.00 | 0.176 |
| adora1 (ADORA1 / 5UEN) | PASS | 0.110 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.498 (0.333–0.665) | 1.00 | 1.00 | 0.252 |
| adora1 (ADORA1 / 5UEN) | PASS | 0.110 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.738 (0.596–0.879) | 4.00 | 4.00 | 0.710 |
| adora1 (ADORA1 / 5UEN) | PASS | 0.110 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.544 (0.376–0.709) | 4.00 | 2.00 | 0.454 |
| adora1 (ADORA1 / 5UEN) | PASS | 0.110 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.498 (0.333–0.665) | 1.00 | 1.00 | 0.252 |
| hdac4 (HDAC4 / 2VQM) | PASS | 0.038 | 16 / 48 | (a) Random (seeded uniform) | 0.504 (0.342–0.668) | 0.00 | 1.33 | 0.282 |
| hdac4 (HDAC4 / 2VQM) | PASS | 0.038 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.481 (0.340–0.629) | 0.94 | 0.94 | 0.237 |
| hdac4 (HDAC4 / 2VQM) | PASS | 0.038 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.622 (0.447–0.797) | 4.00 | 2.67 | 0.537 |
| hdac4 (HDAC4 / 2VQM) | PASS | 0.038 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.503 (0.360–0.651) | 1.03 | 1.03 | 0.259 |
| hdac4 (HDAC4 / 2VQM) | PASS | 0.038 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.481 (0.340–0.629) | 0.94 | 0.94 | 0.237 |
| pik3cd (PIK3CD / 6PYR) | PASS | 0.014 | 16 / 48 | (a) Random (seeded uniform) | 0.538 (0.382–0.687) | 0.00 | 0.00 | 0.160 |
| pik3cd (PIK3CD / 6PYR) | PASS | 0.014 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.449 (0.306–0.608) | 0.73 | 0.73 | 0.183 |
| pik3cd (PIK3CD / 6PYR) | PASS | 0.014 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.460 (0.310–0.631) | 4.00 | 1.33 | 0.284 |
| pik3cd (PIK3CD / 6PYR) | PASS | 0.014 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.449 (0.306–0.608) | 0.73 | 0.73 | 0.183 |
| pik3cd (PIK3CD / 6PYR) | PASS | 0.014 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.449 (0.306–0.608) | 0.73 | 0.73 | 0.183 |
| f10 (F10 / 2JKH) | PASS | 0.070 | 16 / 48 | (a) Random (seeded uniform) | 0.492 (0.331–0.656) | 0.00 | 0.00 | 0.194 |
| f10 (F10 / 2JKH) | PASS | 0.070 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.495 (0.331–0.661) | 0.80 | 0.80 | 0.218 |
| f10 (F10 / 2JKH) | PASS | 0.070 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.837 (0.679–0.952) | 4.00 | 4.00 | 0.954 |
| f10 (F10 / 2JKH) | PASS | 0.070 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.495 (0.331–0.661) | 0.80 | 0.80 | 0.218 |
| f10 (F10 / 2JKH) | PASS | 0.070 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.495 (0.331–0.661) | 0.80 | 0.80 | 0.218 |
| ptgdr2 (PTGDR2 / 6D27) | PASS | 0.129 | 18 / 54 | (a) Random (seeded uniform) | 0.532 (0.390–0.678) | 0.00 | 0.00 | 0.142 |
| ptgdr2 (PTGDR2 / 6D27) | PASS | 0.129 | 18 / 54 | (b) Drug-likeness only (no target term) | 0.483 (0.329–0.634) | 1.08 | 1.08 | 0.271 |
| ptgdr2 (PTGDR2 / 6D27) | PASS | 0.129 | 18 / 54 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.809 (0.695–0.905) | 4.00 | 4.00 | 0.805 |
| ptgdr2 (PTGDR2 / 6D27) | PASS | 0.129 | 18 / 54 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.651 (0.487–0.810) | 4.00 | 3.32 | 0.710 |
| ptgdr2 (PTGDR2 / 6D27) | PASS | 0.129 | 18 / 54 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.483 (0.329–0.634) | 1.08 | 1.08 | 0.271 |
| oprd1 (OPRD1 / 4N6H) | PASS | 0.035 | 17 / 51 | (a) Random (seeded uniform) | 0.458 (0.319–0.602) | 0.00 | 0.00 | 0.012 |
| oprd1 (OPRD1 / 4N6H) | PASS | 0.035 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.509 (0.354–0.669) | 1.00 | 1.00 | 0.252 |
| oprd1 (OPRD1 / 4N6H) | PASS | 0.035 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.626 (0.474–0.777) | 0.00 | 0.00 | 0.207 |
| oprd1 (OPRD1 / 4N6H) | PASS | 0.035 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.509 (0.354–0.669) | 1.00 | 1.00 | 0.252 |
| oprd1 (OPRD1 / 4N6H) | PASS | 0.035 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.509 (0.354–0.669) | 1.00 | 1.00 | 0.252 |
| syk (SYK / 4YJR) | PASS | 0.036 | 16 / 48 | (a) Random (seeded uniform) | 0.564 (0.403–0.729) | 0.00 | 0.00 | 0.151 |
| syk (SYK / 4YJR) | PASS | 0.036 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.492 (0.330–0.658) | 0.80 | 0.80 | 0.206 |
| syk (SYK / 4YJR) | PASS | 0.036 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.646 (0.471–0.819) | 4.00 | 2.67 | 0.556 |
| syk (SYK / 4YJR) | PASS | 0.036 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.501 (0.344–0.661) | 0.80 | 0.80 | 0.206 |
| syk (SYK / 4YJR) | PASS | 0.036 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.492 (0.330–0.658) | 0.80 | 0.80 | 0.206 |
| ache (ACHE / 4M0E) | PASS | 0.017 | 17 / 51 | (a) Random (seeded uniform) | 0.593 (0.442–0.750) | 0.00 | 1.33 | 0.294 |
| ache (ACHE / 4M0E) | PASS | 0.017 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.527 (0.392–0.667) | 1.09 | 1.09 | 0.275 |
| ache (ACHE / 4M0E) | PASS | 0.017 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.398 (0.248–0.563) | 0.00 | 0.00 | 0.144 |
| ache (ACHE / 4M0E) | PASS | 0.017 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.527 (0.392–0.667) | 1.09 | 1.09 | 0.275 |
| ache (ACHE / 4M0E) | PASS | 0.017 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.527 (0.392–0.667) | 1.09 | 1.09 | 0.275 |
| cnr2 (CNR2 / 5ZTY) | PASS | 0.049 | 16 / 48 | (a) Random (seeded uniform) | 0.641 (0.498–0.771) | 0.00 | 0.00 | 0.138 |
| cnr2 (CNR2 / 5ZTY) | PASS | 0.049 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.484 (0.329–0.644) | 1.00 | 1.00 | 0.251 |
| cnr2 (CNR2 / 5ZTY) | PASS | 0.049 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.590 (0.415–0.764) | 4.00 | 2.67 | 0.590 |
| cnr2 (CNR2 / 5ZTY) | PASS | 0.049 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.520 (0.355–0.685) | 1.00 | 1.00 | 0.258 |
| cnr2 (CNR2 / 5ZTY) | PASS | 0.049 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.484 (0.329–0.644) | 1.00 | 1.00 | 0.251 |
| pde10a (PDE10A / 2OUU) | PASS | 0.115 | 16 / 48 | (a) Random (seeded uniform) | 0.572 (0.402–0.738) | 0.00 | 1.33 | 0.324 |
| pde10a (PDE10A / 2OUU) | PASS | 0.115 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.475 (0.307–0.643) | 1.00 | 1.00 | 0.252 |
| pde10a (PDE10A / 2OUU) | PASS | 0.115 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.554 (0.383–0.707) | 4.00 | 1.33 | 0.323 |
| pde10a (PDE10A / 2OUU) | PASS | 0.115 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.475 (0.307–0.643) | 1.00 | 1.00 | 0.252 |
| pde10a (PDE10A / 2OUU) | PASS | 0.115 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.475 (0.307–0.643) | 1.00 | 1.00 | 0.252 |
| htr2c (HTR2C / 6BQH) | PASS | 0.017 | 16 / 48 | (a) Random (seeded uniform) | 0.547 (0.373–0.722) | 0.00 | 0.00 | 0.238 |
| htr2c (HTR2C / 6BQH) | PASS | 0.017 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.493 (0.352–0.630) | 0.98 | 0.98 | 0.246 |
| htr2c (HTR2C / 6BQH) | PASS | 0.017 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.483 (0.316–0.653) | 0.00 | 0.00 | 0.143 |
| htr2c (HTR2C / 6BQH) | PASS | 0.017 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.493 (0.352–0.630) | 0.98 | 0.98 | 0.246 |
| htr2c (HTR2C / 6BQH) | PASS | 0.017 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.493 (0.352–0.630) | 0.98 | 0.98 | 0.246 |
| maob (MAOB / 2V5Z) | PASS | 0.014 | 16 / 48 | (a) Random (seeded uniform) | 0.605 (0.426–0.757) | 0.00 | 1.33 | 0.398 |
| maob (MAOB / 2V5Z) | PASS | 0.014 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.483 (0.334–0.640) | 1.03 | 1.03 | 0.260 |
| maob (MAOB / 2V5Z) | PASS | 0.014 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.568 (0.415–0.713) | 0.00 | 1.33 | 0.223 |
| maob (MAOB / 2V5Z) | PASS | 0.014 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.483 (0.334–0.640) | 1.03 | 1.03 | 0.260 |
| maob (MAOB / 2V5Z) | PASS | 0.014 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.483 (0.334–0.640) | 1.03 | 1.03 | 0.260 |
| cdk2 (CDK2 / 6Q4G) | PASS | 0.048 | 16 / 48 | (a) Random (seeded uniform) | 0.569 (0.421–0.711) | 0.00 | 0.00 | 0.185 |
| cdk2 (CDK2 / 6Q4G) | PASS | 0.048 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.448 (0.293–0.607) | 0.87 | 0.87 | 0.219 |
| cdk2 (CDK2 / 6Q4G) | PASS | 0.048 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.502 (0.328–0.679) | 0.00 | 1.33 | 0.294 |
| cdk2 (CDK2 / 6Q4G) | PASS | 0.048 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.445 (0.293–0.605) | 0.00 | 0.61 | 0.167 |
| cdk2 (CDK2 / 6Q4G) | PASS | 0.048 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.448 (0.293–0.607) | 0.87 | 0.87 | 0.219 |
| pik3cg (PIK3CG / 6AUD) | PASS | 0.027 | 16 / 48 | (a) Random (seeded uniform) | 0.479 (0.295–0.656) | 0.00 | 1.33 | 0.311 |
| pik3cg (PIK3CG / 6AUD) | PASS | 0.027 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.426 (0.270–0.595) | 0.53 | 0.53 | 0.136 |
| pik3cg (PIK3CG / 6AUD) | PASS | 0.027 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.616 (0.430–0.787) | 4.00 | 4.00 | 0.749 |
| pik3cg (PIK3CG / 6AUD) | PASS | 0.027 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.426 (0.270–0.595) | 0.53 | 0.53 | 0.136 |
| pik3cg (PIK3CG / 6AUD) | PASS | 0.027 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.426 (0.270–0.595) | 0.53 | 0.53 | 0.136 |
| parp1 (PARP1 / 6NRH) | PASS | 0.089 | 17 / 51 | (a) Random (seeded uniform) | 0.419 (0.269–0.579) | 0.00 | 0.00 | 0.036 |
| parp1 (PARP1 / 6NRH) | PASS | 0.089 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.515 (0.362–0.650) | 1.07 | 1.07 | 0.270 |
| parp1 (PARP1 / 6NRH) | PASS | 0.089 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.861 (0.754–0.946) | 4.00 | 4.00 | 0.900 |
| parp1 (PARP1 / 6NRH) | PASS | 0.089 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.528 (0.374–0.660) | 1.07 | 1.07 | 0.270 |
| parp1 (PARP1 / 6NRH) | PASS | 0.089 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.515 (0.362–0.650) | 1.07 | 1.07 | 0.270 |
| grm5 (GRM5 / 4OO9) | PASS | 0.124 | 16 / 48 | (a) Random (seeded uniform) | 0.572 (0.409–0.737) | 0.00 | 0.00 | 0.198 |
| grm5 (GRM5 / 4OO9) | PASS | 0.124 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.488 (0.350–0.611) | 0.98 | 0.98 | 0.247 |
| grm5 (GRM5 / 4OO9) | PASS | 0.124 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.540 (0.383–0.689) | 0.00 | 1.33 | 0.189 |
| grm5 (GRM5 / 4OO9) | PASS | 0.124 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.488 (0.350–0.611) | 0.98 | 0.98 | 0.247 |
| grm5 (GRM5 / 4OO9) | PASS | 0.124 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.488 (0.350–0.611) | 0.98 | 0.98 | 0.247 |
| pim2 (PIM2 / 4X7Q) | PASS | -0.006 | 16 / 48 | (a) Random (seeded uniform) | 0.491 (0.320–0.667) | 0.00 | 1.33 | 0.285 |
| pim2 (PIM2 / 4X7Q) | PASS | -0.006 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.499 (0.344–0.643) | 1.03 | 1.03 | 0.259 |
| pim2 (PIM2 / 4X7Q) | PASS | -0.006 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.486 (0.319–0.653) | 0.00 | 1.33 | 0.342 |
| pim2 (PIM2 / 4X7Q) | PASS | -0.006 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.499 (0.344–0.643) | 1.03 | 1.03 | 0.259 |
| pim2 (PIM2 / 4X7Q) | PASS | -0.006 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.499 (0.344–0.643) | 1.03 | 1.03 | 0.259 |
| ar (AR / 4OHA) | PASS | 0.065 | 16 / 48 | (a) Random (seeded uniform) | 0.612 (0.427–0.784) | 0.00 | 2.67 | 0.526 |
| ar (AR / 4OHA) | PASS | 0.065 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.454 (0.289–0.620) | 1.00 | 1.00 | 0.225 |
| ar (AR / 4OHA) | PASS | 0.065 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.492 (0.327–0.660) | 4.00 | 1.33 | 0.342 |
| ar (AR / 4OHA) | PASS | 0.065 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.456 (0.290–0.622) | 4.00 | 1.33 | 0.316 |
| ar (AR / 4OHA) | PASS | 0.065 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.454 (0.289–0.620) | 1.00 | 1.00 | 0.225 |
| cyp19a1 (CYP19A1 / 3S79) | PASS | 0.018 | 17 / 51 | (a) Random (seeded uniform) | 0.570 (0.429–0.699) | 0.00 | 0.00 | 0.174 |
| cyp19a1 (CYP19A1 / 3S79) | PASS | 0.018 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.477 (0.331–0.622) | 0.93 | 0.93 | 0.235 |
| cyp19a1 (CYP19A1 / 3S79) | PASS | 0.018 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.532 (0.347–0.714) | 4.00 | 4.00 | 0.615 |
| cyp19a1 (CYP19A1 / 3S79) | PASS | 0.018 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.511 (0.351–0.668) | 4.00 | 4.00 | 0.614 |
| cyp19a1 (CYP19A1 / 3S79) | PASS | 0.018 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.477 (0.331–0.622) | 0.93 | 0.93 | 0.235 |
| met (MET / 4R1V) | PASS | 0.152 | 16 / 48 | (a) Random (seeded uniform) | 0.460 (0.259–0.660) | 4.00 | 2.67 | 0.463 |
| met (MET / 4R1V) | PASS | 0.152 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.497 (0.347–0.652) | 0.00 | 0.67 | 0.190 |
| met (MET / 4R1V) | PASS | 0.152 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.691 (0.549–0.820) | 0.00 | 1.33 | 0.227 |
| met (MET / 4R1V) | PASS | 0.152 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.497 (0.347–0.652) | 0.00 | 0.67 | 0.190 |
| met (MET / 4R1V) | PASS | 0.152 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.497 (0.347–0.652) | 0.00 | 0.67 | 0.190 |
| pparg (PPARG / 6MS7) | FAIL | 0.260 | 16 / 48 | (a) Random (seeded uniform) | 0.592 (0.437–0.741) | 0.00 | 0.00 | 0.237 |
| pparg (PPARG / 6MS7) | FAIL | 0.260 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.476 (0.306–0.649) | 1.00 | 1.00 | 0.250 |
| pparg (PPARG / 6MS7) | FAIL | 0.260 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.510 (0.350–0.671) | 4.00 | 1.33 | 0.384 |
| pparg (PPARG / 6MS7) | FAIL | 0.260 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.476 (0.306–0.649) | 1.00 | 1.00 | 0.250 |
| pparg (PPARG / 6MS7) | FAIL | 0.260 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.476 (0.306–0.649) | 1.00 | 1.00 | 0.250 |
| gsk3b (GSK3B / 2JDO) | PASS | 0.039 | 17 / 51 | (a) Random (seeded uniform) | 0.655 (0.513–0.791) | 0.00 | 1.33 | 0.376 |
| gsk3b (GSK3B / 2JDO) | PASS | 0.039 | 17 / 51 | (b) Drug-likeness only (no target term) | 0.407 (0.266–0.556) | 0.61 | 0.61 | 0.153 |
| gsk3b (GSK3B / 2JDO) | PASS | 0.039 | 17 / 51 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.529 (0.359–0.703) | 4.00 | 2.67 | 0.448 |
| gsk3b (GSK3B / 2JDO) | PASS | 0.039 | 17 / 51 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.407 (0.266–0.556) | 0.61 | 0.61 | 0.153 |
| gsk3b (GSK3B / 2JDO) | PASS | 0.039 | 17 / 51 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.407 (0.266–0.556) | 0.61 | 0.61 | 0.153 |
| mmp13 (MMP13 / 5B5O) | PASS | 0.140 | 18 / 54 | (a) Random (seeded uniform) | 0.438 (0.276–0.592) | 0.00 | 0.00 | 0.081 |
| mmp13 (MMP13 / 5B5O) | PASS | 0.140 | 18 / 54 | (b) Drug-likeness only (no target term) | 0.473 (0.327–0.619) | 0.83 | 0.83 | 0.210 |
| mmp13 (MMP13 / 5B5O) | PASS | 0.140 | 18 / 54 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.487 (0.338–0.619) | 0.00 | 0.00 | 0.159 |
| mmp13 (MMP13 / 5B5O) | PASS | 0.140 | 18 / 54 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.473 (0.327–0.619) | 0.83 | 0.83 | 0.210 |
| mmp13 (MMP13 / 5B5O) | PASS | 0.140 | 18 / 54 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.473 (0.327–0.619) | 0.83 | 0.83 | 0.210 |
| s1pr1 (S1PR1 / 3V2Y) | PASS | 0.102 | 16 / 48 | (a) Random (seeded uniform) | 0.624 (0.451–0.783) | 0.00 | 1.33 | 0.343 |
| s1pr1 (S1PR1 / 3V2Y) | PASS | 0.102 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.469 (0.312–0.617) | 0.00 | 1.33 | 0.175 |
| s1pr1 (S1PR1 / 3V2Y) | PASS | 0.102 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.679 (0.481–0.863) | 4.00 | 4.00 | 0.869 |
| s1pr1 (S1PR1 / 3V2Y) | PASS | 0.102 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.525 (0.361–0.685) | 4.00 | 2.67 | 0.561 |
| s1pr1 (S1PR1 / 3V2Y) | PASS | 0.102 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.469 (0.312–0.617) | 0.00 | 1.33 | 0.175 |
| drd4 (DRD4 / 5WIU) | PASS | 0.029 | 18 / 54 | (a) Random (seeded uniform) | 0.627 (0.473–0.757) | 0.00 | 2.00 | 0.397 |
| drd4 (DRD4 / 5WIU) | PASS | 0.029 | 18 / 54 | (b) Drug-likeness only (no target term) | 0.482 (0.328–0.649) | 1.04 | 1.04 | 0.262 |
| drd4 (DRD4 / 5WIU) | PASS | 0.029 | 18 / 54 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.617 (0.478–0.745) | 4.00 | 1.00 | 0.316 |
| drd4 (DRD4 / 5WIU) | PASS | 0.029 | 18 / 54 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.482 (0.328–0.649) | 1.04 | 1.04 | 0.262 |
| drd4 (DRD4 / 5WIU) | PASS | 0.029 | 18 / 54 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.482 (0.328–0.649) | 1.04 | 1.04 | 0.262 |
| ccr2 (CCR2 / 6GPX) | PASS | 0.033 | 16 / 48 | (a) Random (seeded uniform) | 0.438 (0.276–0.609) | 0.00 | 0.00 | 0.028 |
| ccr2 (CCR2 / 6GPX) | PASS | 0.033 | 16 / 48 | (b) Drug-likeness only (no target term) | 0.490 (0.325–0.669) | 1.14 | 1.14 | 0.273 |
| ccr2 (CCR2 / 6GPX) | PASS | 0.033 | 16 / 48 | (c) Tanimoto to staged co-crystal ligand (`structuralSimilarity.js`) | 0.520 (0.350–0.691) | 0.00 | 1.33 | 0.339 |
| ccr2 (CCR2 / 6GPX) | PASS | 0.033 | 16 / 48 | (d) `heuristic-v2` (`scoreCandidates.js` + staged co-crystal) | 0.490 (0.325–0.669) | 1.14 | 1.14 | 0.273 |
| ccr2 (CCR2 / 6GPX) | PASS | 0.033 | 16 / 48 | (d-0) `heuristic-v2` (rule table only, no co-crystal sim) | 0.490 (0.325–0.669) | 1.14 | 1.14 | 0.273 |
