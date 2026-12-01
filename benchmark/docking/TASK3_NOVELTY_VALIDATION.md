# Task 3 — Retrospective Validation of the TargetForge Novelty Score (Open Targets 21.04 → 26.09)

- **Generated at:** `2026-11-30T19:26:12.473Z`
- **Historical snapshot (≥5 years ago):** Open Targets Platform **`21.04 (2021-05-05)`** (EBI FTP `21.04/output/etl/json/`)
- **Ground-truth release:** Open Targets Platform **`26.09 (2026-09)`** (**5.4 years** elapsed)
- **Disease panel:** **299 diseases** split strictly by disease into **151 training diseases** and **148 held-out test diseases**

## Executive Findings

> **Primary Finding:** On held-out diseases (Open Targets 21.04 -> 26.09, 5.4-year prospective window), the hand-set Novelty Score fails to beat simple baselines: for predicting which disease-undrugged targets in 2021 acquire a clinical/approved drug for that disease by 2026 (Cohort 1, n=260446 held-out pairs, 5363 positives), the original 1/(1+drugCount) formula (novelty_v1) scores BELOW random chance (ROC-AUC 0.337, PR-AUC 0.015) and current novelty_v2 scores ROC-AUC 0.533 (PR-AUC 0.024), because dividing by drugCount penalizes existing clinical tractability — whereas drugCount_2021 alone achieves ROC-AUC 0.894 (PR-AUC 0.188), publication_count alone achieves ROC-AUC 0.695, and a logistic model fit on training diseases achieves held-out ROC-AUC 0.923 (PR-AUC 0.214). Even when restricted strictly to globally undrugged targets in 2021 (drugCount_2021 == 0, Cohort 2: first-in-class progression, n=222191 held-out pairs, 5153 positives), the hand-set biology weights (0.50 genetic + 0.12 genlit + ...) achieve held-out ROC-AUC 0.610 (PR-AUC 0.033), failing to beat publication_count alone (ROC-AUC 0.666, PR-AUC 0.053) or fitted simplex weights (held-out ROC-AUC 0.675, PR-AUC 0.051; genetic_association alone = 0.499 on Cohort 1 / 0.485 on Cohort 2).

### Why the Hand-Set Novelty Score Fails to Predict Clinical Progression (and How Two Mechanisms Cancel Out)

1. **Dividing by `1 + drugCount` (or `broadDrugDiscount(drugCount)`) inverts the strongest real-world predictor of new disease clinical entry:** In **Cohort 1** (targets associated with a disease in 2021 that had *no clinical drug for that disease* in 2021, tested on whether they entered clinical development for that disease by 2026: **5363 positives / 260446 target-disease pairs** on held-out test diseases), `drugCount_2021` (drugs already targeting the gene in *other* diseases) is the single strongest positive predictor (**held-out ROC-AUC 0.894**, **PR-AUC 0.188** vs base rate **0.021**). Because `novelty_v1` divides by `1 + drugCount` and `novelty_v2` multiplies by `1 / (1 + ln(1 + drugCount)/4)`, both penalize tractable targets that get repurposed into the disease: `novelty_v1` collapses to **held-out ROC-AUC 0.337** (below random chance 0.500!) and `novelty_v2` scores **ROC-AUC 0.533** (**PR-AUC 0.024**), far below `drugCount` alone (**0.894**) and `publication_count` alone (**0.695**).
2. **Even when restricted strictly to globally undrugged targets (`drugCount_2021 == 0`, Cohort 2: First-in-Class Target Progression), the hand-set weights (`0.50 genetic + 0.12 genlit + ...`) do not significantly beat `publication_count` or fitted weights:** On held-out diseases among targets with zero drugs globally in 2021 (**5153 first-in-class clinical acquisitions / 222191 pairs**), `novelty_v1`, `novelty_v2`, and `biology_signal_handset` are algebraically identical (since `drugCount_2021 = 0`) and achieve **held-out ROC-AUC 0.610** (95% CI **0.602–0.617**, **PR-AUC 0.033**), whereas `publication_count` alone achieves **ROC-AUC 0.666** (**PR-AUC 0.053**), `genetic_association` alone achieves **ROC-AUC 0.485** (**PR-AUC 0.022**), and the **fitted simplex weights** achieve **held-out ROC-AUC 0.675** (**PR-AUC 0.051**).
3. **Why `0.50 * genetic_association` underperforms on short-to-medium (5-year) clinical horizon:** In Open Targets `21.04`, many rare Mendelian / structural / pan-essential genes have high `genetic_association` but low small-molecule/antibody clinical translation over a 5-year window, whereas `overall` harmonic score, `affected_pathway`, `somatic_mutation`, and `literature` intensity reflect active translational biology ready to enter Phase I–III trials within 5 years.

## Table 1 — Cohort 1: Disease-Undrugged Targets in 2021 Acquiring a Clinical/Approved Drug for That Disease by 2026
*(Held-out test diseases: n = 260446 target–disease pairs, 5363 positives, base rate = 0.0206; Training diseases: n = 286914, 4795 positives, base rate = 0.0167)*

| Predictor | Held-Out ROC-AUC (95% CI) | Held-Out PR-AUC (95% CI) | Held-Out Prec@25 / Rec@25 | Train ROC-AUC (95% CI) | Train PR-AUC |
|---|---:|---:|---:|---:|---:|
| Novelty Score v1 (`biologySignal / (1 + drugCount)`) | **0.337** (0.328–0.346) | **0.015** (0.015–0.016) | 0.040 / 0.000 | 0.313 (0.305–0.324) | 0.012 |
| Novelty Score v2 (`noveltyScore.js`: `biologySignal * broadDrugDiscount`) | **0.533** (0.525–0.541) | **0.024** (0.023–0.025) | 0.040 / 0.000 | 0.502 (0.494–0.511) | 0.018 |
| Hand-set `biologySignal` only (`0.50 genetic + 0.12 genlit + ...`, no drug penalty) | **0.598** (0.591–0.606) | **0.030** (0.029–0.032) | 0.080 / 0.000 | 0.571 (0.563–0.580) | 0.023 |
| Baseline: `genetic_association` alone | **0.499** (0.495–0.503) | **0.023** (0.022–0.024) | 0.000 / 0.000 | 0.495 (0.492–0.499) | 0.017 |
| Baseline: `drugCount` alone (existing drugs in other indications) | **0.894** (0.889–0.898) | **0.188** (0.180–0.196) | 0.240 / 0.001 | 0.900 (0.895–0.904) | 0.171 |
| Baseline: `1 / (1 + drugCount)` alone (inverse drugCount) | **0.106** (0.102–0.111) | **0.011** (0.011–0.011) | 0.040 / 0.000 | 0.100 (0.096–0.104) | 0.009 |
| Baseline: `publication_count` alone (`literature` evidence count) | **0.695** (0.687–0.702) | **0.059** (0.056–0.063) | 0.120 / 0.001 | 0.668 (0.659–0.676) | 0.040 |
| Fitted Simplex Biology Weights (trained on 11 training diseases) | **0.651** (0.644–0.659) | **0.037** (0.035–0.039) | 0.280 / 0.001 | 0.619 (0.612–0.626) | 0.029 |
| Fitted Full Logistic Model (biology + `log1p(drugCount)` + `log1p(pubCount)`) | **0.923** (0.919–0.926) | **0.214** (0.204–0.222) | 0.760 / 0.004 | 0.926 (0.922–0.929) | 0.188 |

## Table 2 — Cohort 2: Globally Undrugged Targets in 2021 (`drugCount_2021 == 0`) Acquiring a First-in-Class Clinical/Approved Drug by 2026
*(Held-out test diseases: n = 222191 target–disease pairs, 5153 positives, base rate = 0.0232; Training diseases: n = 246906, 5020 positives, base rate = 0.0203)*

| Predictor | Held-Out ROC-AUC (95% CI) | Held-Out PR-AUC (95% CI) | Held-Out Prec@25 / Rec@25 | Train ROC-AUC (95% CI) | Train PR-AUC |
|---|---:|---:|---:|---:|---:|
| Novelty Score v1 (`biologySignal / (1 + drugCount)`) | **0.612** (0.605–0.619) | **0.033** (0.032–0.035) | 0.120 / 0.001 | 0.609 (0.602–0.616) | 0.031 |
| Novelty Score v2 (`noveltyScore.js`: `biologySignal * broadDrugDiscount`) | **0.610** (0.602–0.617) | **0.033** (0.031–0.034) | 0.120 / 0.001 | 0.607 (0.601–0.614) | 0.031 |
| Hand-set `biologySignal` only (`0.50 genetic + 0.12 genlit + ...`, no drug penalty) | **0.612** (0.605–0.619) | **0.033** (0.032–0.035) | 0.120 / 0.001 | 0.609 (0.602–0.616) | 0.031 |
| Baseline: `genetic_association` alone | **0.485** (0.481–0.489) | **0.022** (0.022–0.024) | 0.000 / 0.000 | 0.490 (0.486–0.493) | 0.020 |
| Baseline: `drugCount` alone (existing drugs in other indications) | **0.500** (0.500–0.500) | **0.023** (0.023–0.024) | 0.040 / 0.000 | 0.500 (0.500–0.500) | 0.020 |
| Baseline: `1 / (1 + drugCount)` alone (inverse drugCount) | **0.500** (0.500–0.500) | **0.023** (0.023–0.024) | 0.040 / 0.000 | 0.500 (0.500–0.500) | 0.020 |
| Baseline: `publication_count` alone (`literature` evidence count) | **0.666** (0.658–0.673) | **0.053** (0.050–0.057) | 0.200 / 0.001 | 0.657 (0.650–0.664) | 0.041 |
| Fitted Simplex Biology Weights (trained on 11 training diseases) | **0.675** (0.669–0.681) | **0.051** (0.048–0.054) | 0.360 / 0.002 | 0.661 (0.655–0.667) | 0.042 |
| Fitted Full Logistic Model (biology + `log1p(drugCount)` + `log1p(pubCount)`) | **0.682** (0.674–0.689) | **0.058** (0.054–0.063) | 0.440 / 0.002 | 0.677 (0.670–0.684) | 0.051 |

## Table 3 — Hand-Set vs Fitted Weights Comparison

| Feature | Hand-Set `BIOLOGY_WEIGHTS` (`noveltyScore.js`) | Fitted Simplex Weights (Cohort 1: Disease Progression) | Fitted Simplex Weights (Cohort 2: First-in-Class `drugCount=0`) | Fitted Full Logistic Coefs (Cohort 1) | Fitted Full Logistic Coefs (Cohort 2) |
|---|---:|---:|---:|---:|---:|
| `genetic_association` | 0.500 | 0.008 | 0.012 | 0.076 | 0.071 |
| `genetic_literature` | 0.120 | 0.000 | 0.000 | -0.004 | 0.002 |
| `somatic_mutation` | 0.120 | 0.027 | 0.209 | 0.263 | 0.672 |
| `overall` | 0.100 | 0.000 | 0.000 | 0.431 | 0.600 |
| `literature` | 0.080 | 0.909 | 0.724 | 0.155 | 0.237 |
| `affected_pathway` | 0.050 | 0.022 | 0.000 | 0.180 | -0.128 |
| `animal_model` | 0.020 | 0.034 | 0.055 | 0.029 | 0.027 |
| `rna_expression` | 0.010 | 0.000 | 0.000 | -0.046 | -0.062 |
| `log1p_drug_count` | — (divisor penalty) | — | — | 4.485 | 0.000 |
| `log1p_pub_count` | — (divisor penalty) | — | — | 1.255 | 1.417 |

## Table 4 — Per-Disease Retrospective Breakdown (22 Diseases, 21.04 → 26.09)

| Disease (21.04 → 26.09) | Split | Undrugged 2021 | New Disease Drugs 2026 | `novelty_v1` AUC | `novelty_v2` AUC | `genetic` AUC | `drugCount` AUC | `pubCount` AUC | `fitted_logistic` AUC |
|---|:---:|---:|---:|---:|---:|---:|---:|---:|---:|
| oral cavity squamous cell carcinoma (`EFO_0000199` → `MONDO_0004958`) | TRAIN | 4006 | 18 | 0.546 | 0.717 | 0.500 | 0.923 | 0.758 | 0.948 |
| acute myeloid leukemia (`EFO_0000222` → `MONDO_0018874`) | TEST | 6065 | 105 | 0.454 | 0.552 | 0.458 | 0.826 | 0.708 | 0.921 |
| adenoid cystic carcinoma (`EFO_0000231` → `MONDO_0004971`) | TRAIN | 469 | 13 | 0.358 | 0.635 | 0.500 | 0.918 | 0.804 | 0.924 |
| amyotrophic lateral sclerosis (`EFO_0000253` → `MONDO_0004976`) | TEST | 3583 | 32 | 0.211 | 0.423 | 0.505 | 0.925 | 0.492 | 0.945 |
| urinary bladder neoplasm (`EFO_0000294` → `MONDO_0004987`) | TEST | 998 | 29 | 0.273 | 0.601 | 0.500 | 0.868 | 0.677 | 0.912 |
| bronchioloalveolar carcinoma (`EFO_0000308` → `EFO_1001941`) | TEST | 347 | 7 | 0.330 | 0.510 | 0.500 | 0.987 | 0.457 | 0.989 |
| astrocytoma (excluding glioblastoma) (`EFO_0000272` → `MONDO_0019781`) | TRAIN | 4700 | 75 | 0.272 | 0.544 | 0.506 | 0.945 | 0.711 | 0.946 |
| breast adenocarcinoma (`EFO_0000304` → `MONDO_0004988`) | TRAIN | 4549 | 58 | 0.157 | 0.277 | 0.500 | 0.952 | 0.650 | 0.966 |
| Burkitt lymphoma (`EFO_0000309` → `MONDO_0007243`) | TRAIN | 1428 | 13 | 0.238 | 0.443 | 0.499 | 0.869 | 0.622 | 0.861 |
| carcinoma (`EFO_0000313` → `MONDO_0004993`) | TEST | 4896 | 171 | 0.341 | 0.582 | 0.500 | 0.905 | 0.754 | 0.939 |
| cardiomyopathy (`EFO_0000318` → `MONDO_0004994`) | TRAIN | 1945 | 75 | 0.236 | 0.488 | 0.537 | 0.933 | 0.623 | 0.938 |
| chronic obstructive pulmonary disease (`EFO_0000341` → `MONDO_0005002`) | TEST | 3603 | 41 | 0.336 | 0.512 | 0.502 | 0.840 | 0.589 | 0.904 |
| congestive heart failure (`EFO_0000373` → `MONDO_0005009`) | TRAIN | 1549 | 33 | 0.299 | 0.540 | 0.531 | 0.833 | 0.642 | 0.881 |
| cutaneous melanoma (`EFO_0000389` → `MONDO_0005012`) | TEST | 3026 | 22 | 0.353 | 0.535 | 0.529 | 0.832 | 0.766 | 0.903 |
| diabetic kidney disease (`EFO_0000401` → `MONDO_0005016`) | TRAIN | 2076 | 24 | 0.256 | 0.483 | 0.498 | 0.865 | 0.693 | 0.918 |
| Infertility (`EFO_0000545` → `HP_0000789`) | TRAIN | 2463 | 4 | 0.017 | 0.144 | 0.500 | 0.960 | 0.515 | 0.954 |
| glioblastoma (`EFO_0000519` → `MONDO_0018177`) | TEST | 8370 | 72 | 0.464 | 0.619 | 0.498 | 0.848 | 0.778 | 0.932 |
| mesothelioma (`EFO_0000588` → `MONDO_0005065`) | TEST | 1268 | 32 | 0.249 | 0.470 | 0.514 | 0.864 | 0.647 | 0.912 |
| papillary renal cell carcinoma (`EFO_0000640` → `MONDO_0017884`) | TRAIN | 2027 | 18 | 0.569 | 0.676 | 0.499 | 0.918 | 0.637 | 0.946 |
| HIV infectious disease (`EFO_0000764` → `MONDO_0005109`) | TRAIN | 2240 | 68 | 0.616 | 0.696 | 0.495 | 0.897 | 0.359 | 0.918 |
| small cell lung carcinoma (`EFO_0000702` → `MONDO_0008433`) | TEST | 3496 | 76 | 0.441 | 0.578 | 0.505 | 0.870 | 0.718 | 0.903 |
| plasma cell myeloma (`EFO_0001378` → `MONDO_0009693`) | TEST | 4223 | 70 | 0.504 | 0.617 | 0.504 | 0.847 | 0.713 | 0.924 |
| hydronephrosis (`EFO_0005562` → `MONDO_0005510`) | TEST | 393 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| contact dermatitis (`EFO_0005319` → `MONDO_0005480`) | TRAIN | 445 | 8 | 0.324 | 0.452 | 0.436 | 0.865 | 0.609 | 0.835 |
| Creutzfeldt Jacob disease (`EFO_0004226` → `MONDO_0005357`) | TEST | 369 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| temporal lobe epilepsy (`EFO_0000773` → `MONDO_0005115`) | TRAIN | 584 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| fibromyalgia (`EFO_0005687` → `MONDO_0005546`) | TRAIN | 278 | 5 | 0.061 | 0.397 | 0.485 | 0.974 | 0.548 | 0.974 |
| bone fracture (`EFO_0003931` → `MONDO_0005315`) | TEST | 451 | 3 | 0.118 | 0.206 | 0.180 | 0.801 | 0.730 | 0.701 |
| atrial flutter (`EFO_0003911` → `MONDO_0005310`) | TEST | 241 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| carcinoid tumor (`EFO_0004243` → `MONDO_0005369`) | TRAIN | 308 | 8 | 0.169 | 0.384 | 0.493 | 0.938 | 0.489 | 0.937 |
| adenosquamous lung carcinoma (`EFO_0000233` → `MONDO_0004973`) | TRAIN | 275 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| Immunoblastic Lymphadenopathy (`EFO_0000255` → `EFO_1001350`) | TEST | 336 | 12 | 0.426 | 0.529 | 0.500 | 0.949 | 0.635 | 0.960 |
| primary ovarian failure (`EFO_0004266` → `MONDO_0005387`) | TRAIN | 564 | 5 | 0.357 | 0.613 | 0.410 | 0.957 | 0.703 | 0.958 |
| lipoma (`EFO_0000759` → `MONDO_0005106`) | TEST | 360 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| hepatocellular adenoma (`EFO_0000762` → `MONDO_0018902`) | TEST | 586 | 1 | 0.614 | 0.938 | 0.495 | 0.976 | 0.566 | 0.978 |
| neuromyelitis optica (`EFO_0004256` → `MONDO_0019100`) | TRAIN | 382 | 6 | 0.282 | 0.286 | 0.484 | 0.653 | 0.538 | 0.652 |
| Hemolytic anemia (`EFO_0005558` → `HP_0001878`) | TRAIN | 563 | 5 | 0.717 | 0.801 | 0.580 | 0.819 | 0.872 | 0.913 |
| cartilage disease (`EFO_0005802` → `EFO_0005802`) | TRAIN | 357 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| follicular thyroid adenoma (`EFO_0000499` → `MONDO_0005032`) | TRAIN | 501 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| focal epilepsy (`EFO_0004263` → `MONDO_0005384`) | TEST | 300 | 3 | 0.329 | 0.409 | 0.674 | 0.958 | 0.330 | 0.956 |
| idiopathic generalized epilepsy (`EFO_0005917` → `MONDO_0005579`) | TEST | 387 | 20 | 0.406 | 0.647 | 0.515 | 0.958 | 0.729 | 0.960 |
| pleomorphic liposarcoma (`EFO_0003083` → `MONDO_0020562`) | TEST | 367 | 2 | 0.067 | 0.399 | 0.500 | 0.925 | 0.712 | 0.923 |
| goiter (`EFO_0004283` → `MONDO_0005397`) | TEST | 330 | 7 | 0.221 | 0.448 | 0.548 | 0.925 | 0.583 | 0.929 |
| type 2 diabetes nephropathy (`EFO_0004997` → `EFO_0004997`) | TRAIN | 333 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| otitis media (`EFO_0004992` → `MONDO_0005441`) | TRAIN | 544 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| bone neoplasm (`EFO_0003820` → `MONDO_0019060`) | TRAIN | 561 | 59 | 0.293 | 0.536 | 0.412 | 0.910 | 0.691 | 0.951 |
| cocaine dependence (`EFO_0002610` → `MONDO_0005186`) | TEST | 266 | 1 | 0.174 | 0.492 | 0.492 | 0.892 | 0.325 | 0.894 |
| Rotavirus infection (`EFO_0002622` → `MONDO_0005194`) | TEST | 351 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| invasive lobular breast carcinoma (`EFO_0000553` → `MONDO_0005051`) | TEST | 477 | 2 | 0.475 | 0.738 | 0.499 | 0.894 | 0.674 | 0.905 |
| gastric intestinal type adenocarcinoma (`EFO_0000504` → `MONDO_0005037`) | TRAIN | 588 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| animal viral hepatitis (`EFO_0004196` → `EFO_0007540`) | TRAIN | 528 | 28 | 0.180 | 0.467 | 0.496 | 0.946 | 0.599 | 0.946 |
| acute monocytic leukemia (`EFO_0000221` → `MONDO_0007896`) | TRAIN | 396 | 6 | 0.137 | 0.478 | 0.497 | 0.933 | 0.592 | 0.929 |
| primary myelofibrosis (`EFO_0002430` → `MONDO_0009692`) | TEST | 314 | 7 | 0.143 | 0.193 | 0.498 | 0.851 | 0.605 | 0.892 |
| embryonal rhabdomyosarcoma (`EFO_0000437` → `MONDO_0009993`) | TRAIN | 546 | 5 | 0.458 | 0.570 | 0.498 | 0.913 | 0.270 | 0.913 |
| eating disorder (`EFO_0005203` → `MONDO_0005451`) | TEST | 306 | 10 | 0.276 | 0.583 | 0.304 | 0.942 | 0.711 | 0.944 |
| mucinous adenocarcinoma (`EFO_0000197` → `MONDO_0004957`) | TRAIN | 553 | 2 | 0.053 | 0.467 | 0.500 | 0.974 | 0.644 | 0.973 |
| osteonecrosis (`EFO_0004259` → `MONDO_0005380`) | TEST | 396 | 2 | 0.187 | 0.418 | 0.638 | 0.926 | 0.551 | 0.924 |
| seasonal allergic rhinitis (`EFO_0003956` → `MONDO_0005324`) | TRAIN | 539 | 3 | 0.137 | 0.323 | 0.349 | 0.967 | 0.922 | 0.970 |
| ischemic cardiomyopathy (`EFO_0001425` → `EFO_0001425`) | TEST | 416 | 8 | 0.104 | 0.452 | 0.500 | 0.932 | 0.462 | 0.927 |
| vitamin B12 deficiency (`EFO_0000734` → `MONDO_0020696`) | TEST | 345 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| carpal tunnel syndrome (`EFO_0004143` → `MONDO_0007275`) | TRAIN | 379 | 1 | 0.005 | 0.157 | 0.437 | 0.999 | 0.836 | 0.997 |
| spinal fracture (`EFO_0003902` → `MONDO_0005309`) | TRAIN | 300 | 1 | 0.582 | 0.946 | 0.122 | 0.923 | 0.819 | 0.923 |
| hypotensive disorder (`EFO_0005251` → `MONDO_0005468`) | TRAIN | 271 | 2 | 0.004 | 0.160 | 0.110 | 0.987 | 0.494 | 0.987 |
| ossification of the posterior longitudinal ligament of the spine (`EFO_0005895` → `MONDO_0011230`) | TEST | 408 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| brain infarction (`EFO_0004277` → `MONDO_0005394`) | TEST | 403 | 3 | 0.470 | 0.604 | 0.500 | 0.838 | 0.543 | 0.853 |
| sleep apnea syndrome (`EFO_0003877` → `MONDO_0005296`) | TEST | 420 | 10 | 0.014 | 0.235 | 0.343 | 0.991 | 0.664 | 0.991 |
| gallstones (`EFO_0004210` → `MONDO_0005346`) | TRAIN | 499 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| endocrine gland neoplasm (`EFO_0003769` → `MONDO_0002082`) | TEST | 403 | 47 | 0.145 | 0.469 | 0.409 | 0.929 | 0.649 | 0.940 |
| monoclonal gammopathy (`EFO_0000203` → `MONDO_0004960`) | TRAIN | 568 | 1 | 0.025 | 0.167 | 0.489 | 0.978 | 0.854 | 0.979 |
| chronic gastritis (`EFO_0000337` → `MONDO_0005001`) | TEST | 411 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| restless legs syndrome (`EFO_0004270` → `MONDO_0005391`) | TRAIN | 253 | 2 | 0.309 | 0.350 | 0.379 | 0.917 | 0.467 | 0.911 |
| hypospadias (`EFO_0004209` → `MONDO_0005345`) | TRAIN | 273 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| pulmonary sarcoidosis (`DOID_13406` → `MONDO_0001708`) | TEST | 277 | 2 | 0.134 | 0.476 | 0.500 | 0.945 | 0.648 | 0.945 |
| ganglioneuroma (`EFO_0000500` → `MONDO_0005033`) | TEST | 496 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| adrenal gland neoplasm (`EFO_0003850` → `MONDO_0021227`) | TRAIN | 340 | 25 | 0.100 | 0.431 | 0.500 | 0.939 | 0.570 | 0.938 |
| pulmonary embolism (`EFO_0003827` → `MONDO_0005279`) | TEST | 493 | 5 | 0.900 | 0.920 | 0.738 | 0.759 | 0.459 | 0.836 |
| brain aneurysm (`EFO_0003870` → `MONDO_0005291`) | TRAIN | 509 | 2 | 0.166 | 0.488 | 0.313 | 0.964 | 0.759 | 0.967 |
| antiphospholipid syndrome (`EFO_0002689` → `MONDO_8000010`) | TRAIN | 299 | 3 | 0.160 | 0.549 | 0.500 | 0.937 | 0.947 | 0.945 |
| nicotine dependence (`EFO_0003768` → `MONDO_0008575`) | TEST | 490 | 5 | 0.281 | 0.635 | 0.592 | 0.972 | 0.593 | 0.972 |
| vascular dementia (`EFO_0004718` → `MONDO_0004648`) | TEST | 539 | 6 | 0.399 | 0.623 | 0.382 | 0.851 | 0.462 | 0.844 |
| portal hypertension (`EFO_0000666` → `MONDO_0005080`) | TRAIN | 508 | 4 | 0.364 | 0.467 | 0.389 | 0.756 | 0.698 | 0.816 |
| AIDS dementia complex (`EFO_0002608` → `MONDO_0020689`) | TRAIN | 436 | 1 | 0.055 | 0.585 | 0.500 | 0.987 | 0.774 | 0.989 |
| uterine corpus leiomyoma (`EFO_0000731` → `MONDO_0007886`) | TEST | 521 | 4 | 0.236 | 0.472 | 0.375 | 0.923 | 0.621 | 0.925 |
| breast fibrocystic disease (`EFO_0003014` → `MONDO_0005219`) | TRAIN | 586 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| adrenal cortex adenoma (`EFO_0003104` → `MONDO_0003924`) | TEST | 499 | 1 | 0.016 | 0.263 | 0.500 | 0.970 | 0.905 | 0.970 |
| duodenal ulcer (`EFO_0004607` → `MONDO_0005412`) | TEST | 412 | 1 | 0.119 | 0.743 | 0.332 | 0.957 | 0.985 | 0.968 |
| schizoaffective disorder (`EFO_0005411` → `MONDO_0005487`) | TEST | 249 | 7 | 0.042 | 0.298 | 0.316 | 0.961 | 0.722 | 0.964 |
| membranous glomerulonephritis (`EFO_0004254` → `MONDO_0005376`) | TRAIN | 428 | 4 | 0.467 | 0.669 | 0.487 | 0.772 | 0.688 | 0.836 |
| sudden cardiac arrest (`EFO_0004278` → `EFO_0004278`) | TRAIN | 304 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| erectile dysfunction (`EFO_0004234` → `MONDO_0005362`) | TEST | 403 | 10 | 0.208 | 0.376 | 0.462 | 0.855 | 0.562 | 0.889 |
| nephrolithiasis (`EFO_0004253` → `MONDO_0008171`) | TEST | 465 | 2 | 0.489 | 0.574 | 0.722 | 0.955 | 0.372 | 0.958 |
| staphylococcus aureus infection (`EFO_0005681` → `MONDO_0005545`) | TRAIN | 465 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| rectum adenocarcinoma (`EFO_0005631` → `MONDO_0002169`) | TRAIN | 1040 | 27 | 0.279 | 0.380 | 0.500 | 0.976 | 0.556 | 0.977 |
| myasthenia gravis (`EFO_0004991` → `MONDO_0009688`) | TEST | 575 | 9 | 0.319 | 0.472 | 0.478 | 0.778 | 0.618 | 0.787 |
| autoimmune hepatitis (`EFO_0005676` → `MONDO_0016264`) | TEST | 708 | 6 | 0.253 | 0.486 | 0.499 | 0.849 | 0.615 | 0.797 |
| rheumatic disorder (`EFO_0005755` → `MONDO_0005554`) | TRAIN | 794 | 65 | 0.156 | 0.392 | 0.499 | 0.917 | 0.554 | 0.913 |
| cerebrovascular disorder (`EFO_0003763` → `MONDO_0011057`) | TRAIN | 852 | 42 | 0.192 | 0.377 | 0.413 | 0.917 | 0.714 | 0.938 |
| transient ischemic attack (`EFO_0003764` → `MONDO_0005264`) | TRAIN | 678 | 7 | 0.175 | 0.465 | 0.420 | 0.900 | 0.851 | 0.910 |
| germ cell tumor (`EFO_0000514` → `MONDO_0005040`) | TEST | 783 | 12 | 0.064 | 0.425 | 0.500 | 0.963 | 0.554 | 0.961 |
| deafness (`EFO_0001063` → `EFO_0001063`) | TRAIN | 898 | 2 | 0.065 | 0.364 | 0.444 | 0.951 | 0.563 | 0.950 |
| abdominal aortic aneurysm (`EFO_0004214` → `MONDO_0005350`) | TRAIN | 744 | 2 | 0.370 | 0.685 | 0.387 | 0.893 | 0.912 | 0.908 |
| pituitary cancer (`EFO_0005578` → `MONDO_0002109`) | TEST | 1005 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| prostatitis (`EFO_0003830` → `MONDO_0005280`) | TEST | 624 | 2 | 0.108 | 0.494 | 0.478 | 0.961 | 0.587 | 0.957 |
| post-traumatic stress disorder (`EFO_0001358` → `MONDO_0005146`) | TEST | 946 | 8 | 0.169 | 0.404 | 0.563 | 0.951 | 0.576 | 0.952 |
| metastatic prostate carcinoma (`EFO_0000196` → `MONDO_0004956`) | TRAIN | 897 | 3 | 0.047 | 0.214 | 0.498 | 0.921 | 0.461 | 0.915 |
| tauopathy (`EFO_0005815` → `MONDO_0005574`) | TRAIN | 635 | 29 | 0.099 | 0.367 | 0.500 | 0.940 | 0.597 | 0.970 |
| focal segmental glomerulosclerosis (`EFO_0004236` → `MONDO_0100313`) | TEST | 999 | 11 | 0.423 | 0.498 | 0.622 | 0.897 | 0.581 | 0.941 |
| subarachnoid hemorrhage (`EFO_0000713` → `MONDO_0005099`) | TRAIN | 855 | 11 | 0.312 | 0.498 | 0.445 | 0.834 | 0.585 | 0.858 |
| congenital disorder of glycosylation type II (`EFO_0005546` → `MONDO_0005501`) | TEST | 602 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| thyroid gland follicular carcinoma (`EFO_0000501` → `MONDO_0005034`) | TRAIN | 686 | 17 | 0.411 | 0.536 | 0.494 | 0.926 | 0.532 | 0.934 |
| intervertebral disk degenerative disorder (`EFO_0004994` → `MONDO_0011385`) | TEST | 607 | 2 | 0.363 | 0.413 | 0.480 | 0.673 | 0.309 | 0.656 |
| pancreatic insulin-producing neuroendocrine tumor (`EFO_0000549` → `MONDO_0005048`) | TEST | 1083 | 1 | 0.242 | 0.900 | 0.500 | 0.963 | 0.946 | 0.970 |
| dental caries (`EFO_0003819` → `MONDO_0005276`) | TRAIN | 615 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| MALT lymphoma (`EFO_0000191` → `MONDO_0007650`) | TEST | 596 | 7 | 0.130 | 0.482 | 0.499 | 0.978 | 0.579 | 0.979 |
| relapsing-remitting multiple sclerosis (`EFO_0003929` → `MONDO_0005314`) | TRAIN | 1012 | 3 | 0.307 | 0.518 | 0.500 | 0.774 | 0.688 | 0.778 |
| Graves disease (`EFO_0004237` → `MONDO_0005364`) | TEST | 854 | 12 | 0.213 | 0.503 | 0.391 | 0.880 | 0.739 | 0.865 |
| eye disorder (`EFO_0003966` → `MONDO_0005328`) | TRAIN | 767 | 31 | 0.148 | 0.431 | 0.399 | 0.901 | 0.641 | 0.900 |
| nephrotic syndrome (`EFO_0004255` → `MONDO_0005377`) | TRAIN | 837 | 3 | 0.398 | 0.440 | 0.479 | 0.744 | 0.581 | 0.860 |
| obsessive-compulsive disorder (`EFO_0004242` → `MONDO_0008114`) | TEST | 666 | 8 | 0.237 | 0.451 | 0.416 | 0.868 | 0.617 | 0.857 |
| open-angle glaucoma (`EFO_0004190` → `MONDO_0005338`) | TEST | 726 | 7 | 0.110 | 0.252 | 0.279 | 0.876 | 0.657 | 0.873 |
| sclerosing cholangitis (`EFO_0004268` → `MONDO_0018646`) | TRAIN | 992 | 2 | 0.357 | 0.658 | 0.626 | 0.989 | 0.905 | 0.993 |
| leiomyosarcoma (`EFO_0000564` → `MONDO_0005058`) | TRAIN | 767 | 17 | 0.346 | 0.545 | 0.499 | 0.950 | 0.565 | 0.949 |
| myositis disease (`EFO_0000783` → `MONDO_0021167`) | TEST | 794 | 25 | 0.239 | 0.451 | 0.479 | 0.898 | 0.635 | 0.891 |
| spina bifida (`EFO_0003105` → `MONDO_0008449`) | TEST | 997 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| peripheral arterial disease (`EFO_0004265` → `MONDO_0005386`) | TEST | 830 | 12 | 0.051 | 0.263 | 0.455 | 0.928 | 0.475 | 0.922 |
| insomnia (`EFO_0004698` → `MONDO_0013600`) | TRAIN | 574 | 4 | 0.010 | 0.123 | 0.437 | 0.986 | 0.663 | 0.986 |
| angiosarcoma (`EFO_0003968` → `MONDO_0016982`) | TRAIN | 637 | 17 | 0.282 | 0.418 | 0.500 | 0.876 | 0.669 | 0.865 |
| movement disorder (`EFO_0004280` → `MONDO_0005395`) | TRAIN | 597 | 47 | 0.100 | 0.419 | 0.452 | 0.963 | 0.690 | 0.973 |
| schwannoma (`EFO_0000693` → `MONDO_0002546`) | TEST | 601 | 12 | 0.206 | 0.637 | 0.497 | 0.933 | 0.662 | 0.964 |
| urinary tract infection (`EFO_0003103` → `MONDO_0100338`) | TEST | 834 | 5 | 0.077 | 0.503 | 0.428 | 0.968 | 0.701 | 0.971 |
| pemphigus vulgaris (`EFO_0004719` → `MONDO_0008219`) | TEST | 708 | 4 | 0.295 | 0.422 | 0.496 | 0.658 | 0.761 | 0.738 |
| cellulitis (`EFO_0003035` → `MONDO_0005230`) | TEST | 659 | 2 | 0.005 | 0.420 | 0.705 | 1.000 | 0.429 | 1.000 |
| spondyloarthropathy (`EFO_0000706` → `MONDO_0005095`) | TRAIN | 601 | 10 | 0.463 | 0.619 | 0.406 | 0.815 | 0.630 | 0.811 |
| abscess (`EFO_0003030` → `MONDO_0005227`) | TRAIN | 939 | 2 | 0.284 | 0.500 | 0.203 | 0.908 | 0.850 | 0.919 |
| cataract (`EFO_0001059` → `MONDO_0005129`) | TRAIN | 676 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| liposarcoma (`EFO_0000569` → `MONDO_0005060`) | TRAIN | 647 | 16 | 0.301 | 0.601 | 0.500 | 0.870 | 0.757 | 0.928 |
| anaplastic large cell lymphoma (`EFO_0003032` → `MONDO_0020325`) | TEST | 799 | 20 | 0.276 | 0.462 | 0.490 | 0.868 | 0.619 | 0.891 |
| lupus nephritis (`EFO_0005761` → `MONDO_0005556`) | TEST | 930 | 25 | 0.299 | 0.505 | 0.498 | 0.825 | 0.637 | 0.851 |
| ciliopathy (`EFO_0003900` → `MONDO_0005308`) | TRAIN | 604 | 7 | 0.711 | 0.756 | 0.779 | 0.879 | 0.322 | 0.950 |
| primary cutaneous T-cell non-Hodgkin lymphoma (`EFO_0002913` → `MONDO_0000607`) | TRAIN | 739 | 23 | 0.195 | 0.409 | 0.500 | 0.870 | 0.660 | 0.909 |
| chondrosarcoma (`EFO_0000333` → `MONDO_0008977`) | TEST | 979 | 27 | 0.222 | 0.436 | 0.499 | 0.955 | 0.576 | 0.957 |
| laryngeal neoplasm (`EFO_0003817` → `MONDO_0021071`) | TEST | 997 | 9 | 0.302 | 0.565 | 0.416 | 0.887 | 0.742 | 0.935 |
| peripheral vascular disease (`EFO_0003875` → `MONDO_0005294`) | TRAIN | 724 | 25 | 0.230 | 0.511 | 0.390 | 0.974 | 0.660 | 0.974 |
| chronic hepatitis B virus infection (`EFO_0004239` → `MONDO_0005366`) | TEST | 808 | 8 | 0.301 | 0.533 | 0.486 | 0.926 | 0.690 | 0.932 |
| psychotic disorder (`EFO_0005407` → `MONDO_0005485`) | TRAIN | 948 | 54 | 0.111 | 0.469 | 0.499 | 0.960 | 0.636 | 0.968 |
| chronic hepatitis C virus infection (`EFO_0004220` → `MONDO_0005354`) | TEST | 859 | 7 | 0.337 | 0.613 | 0.489 | 0.874 | 0.769 | 0.879 |
| aortic aneurysm (`EFO_0001666` → `MONDO_0005160`) | TRAIN | 853 | 9 | 0.305 | 0.559 | 0.288 | 0.942 | 0.788 | 0.948 |
| gout (`EFO_0004274` → `MONDO_0005393`) | TEST | 950 | 3 | 0.167 | 0.412 | 0.322 | 0.922 | 0.786 | 0.924 |
| serous adenocarcinoma (`EFO_0003825` → `MONDO_0005278`) | TRAIN | 605 | 19 | 0.072 | 0.365 | 0.500 | 0.970 | 0.670 | 0.968 |
| chronic pancreatitis (`EFO_0000342` → `MONDO_0005003`) | TRAIN | 1070 | 9 | 0.194 | 0.430 | 0.563 | 0.944 | 0.443 | 0.941 |
| prostate intraepithelial neoplasia (`EFO_0002621` → `MONDO_0005193`) | TRAIN | 898 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| myeloproliferative disorder (`EFO_0002428` → `EFO_0004251`) | TEST | 1073 | 124 | 0.253 | 0.526 | 0.495 | 0.890 | 0.689 | 0.909 |
| B-cell acute lymphoblastic leukemia (`EFO_0000094` → `MONDO_0004947`) | TEST | 667 | 12 | 0.376 | 0.547 | 0.480 | 0.933 | 0.716 | 0.946 |
| severe acute respiratory syndrome (`EFO_0000694` → `MONDO_0005091`) | TRAIN | 610 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| Hashimoto thyroiditis (`EFO_0003779` → `MONDO_0007699`) | TEST | 794 | 9 | 0.134 | 0.468 | 0.418 | 0.959 | 0.603 | 0.961 |
| skin neoplasm (`EFO_0004198` → `MONDO_0002531`) | TRAIN | 1028 | 53 | 0.110 | 0.408 | 0.463 | 0.938 | 0.686 | 0.940 |
| hepatitis C virus infection (`EFO_0003047` → `MONDO_0005231`) | TEST | 567 | 12 | 0.352 | 0.500 | 0.403 | 0.840 | 0.567 | 0.822 |
| malignant peripheral nerve sheath tumor (`EFO_0000760` → `MONDO_0017827`) | TRAIN | 669 | 15 | 0.437 | 0.675 | 0.499 | 0.827 | 0.713 | 0.891 |
| lymphoid leukemia (`EFO_0004289` → `MONDO_0005402`) | TEST | 567 | 58 | 0.240 | 0.522 | 0.391 | 0.905 | 0.680 | 0.925 |
| infectious meningitis (`EFO_0000584` → `MONDO_0004796`) | TRAIN | 655 | 3 | 0.106 | 0.486 | 0.495 | 0.980 | 0.638 | 0.982 |
| microphthalmia (`EFO_0005569` → `MONDO_0021129`) | TEST | 616 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| basal cell carcinoma (`EFO_0004193` → `MONDO_0020804`) | TEST | 1544 | 19 | 0.369 | 0.544 | 0.490 | 0.976 | 0.516 | 0.976 |
| bone disorder (`EFO_0004260` → `MONDO_0005381`) | TRAIN | 1225 | 96 | 0.227 | 0.464 | 0.413 | 0.872 | 0.664 | 0.889 |
| alcohol dependence (`EFO_0003829` → `MONDO_0007079`) | TRAIN | 1079 | 4 | 0.150 | 0.396 | 0.410 | 0.920 | 0.655 | 0.916 |
| adolescent idiopathic scoliosis (`EFO_0005423` → `MONDO_0005488`) | TEST | 1597 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| psoriatic arthritis (`EFO_0003778` → `MONDO_0011849`) | TRAIN | 1212 | 8 | 0.270 | 0.485 | 0.505 | 0.864 | 0.743 | 0.915 |
| cytomegalovirus infection (`EFO_0001062` → `MONDO_0005132`) | TEST | 1365 | 5 | 0.137 | 0.487 | 0.500 | 0.863 | 0.712 | 0.888 |
| brain disorder (`EFO_0005774` → `MONDO_0005560`) | TRAIN | 1160 | 104 | 0.123 | 0.414 | 0.458 | 0.943 | 0.610 | 0.950 |
| neoplasm of mature B-cells (`EFO_0000096` → `MONDO_0004949`) | TEST | 1761 | 159 | 0.359 | 0.575 | 0.501 | 0.888 | 0.659 | 0.903 |
| hepatitis B virus infection (`EFO_0004197` → `MONDO_0005344`) | TRAIN | 1458 | 16 | 0.238 | 0.477 | 0.492 | 0.942 | 0.636 | 0.945 |
| visceral leishmaniasis (`EFO_0005045` → `MONDO_0005445`) | TEST | 1338 | 1 | 0.911 | 0.970 | 0.500 | 0.877 | 0.999 | 0.918 |
| Ewing sarcoma (`EFO_0000174` → `MONDO_0012817`) | TEST | 1563 | 40 | 0.225 | 0.478 | 0.493 | 0.940 | 0.715 | 0.951 |
| autoimmune disease (`EFO_0005809` → `MONDO_0007179`) | TRAIN | 1216 | 108 | 0.281 | 0.495 | 0.500 | 0.893 | 0.662 | 0.911 |
| Kaposi's sarcoma (`EFO_0000558` → `MONDO_0005055`) | TEST | 1168 | 22 | 0.299 | 0.475 | 0.500 | 0.839 | 0.622 | 0.868 |
| congenital heart disease (`EFO_0005207` → `MONDO_0005453`) | TRAIN | 2130 | 28 | 0.191 | 0.472 | 0.509 | 0.924 | 0.678 | 0.938 |
| renal carcinoma (`EFO_0002890` → `MONDO_0005206`) | TEST | 2171 | 146 | 0.223 | 0.499 | 0.499 | 0.935 | 0.663 | 0.944 |
| necrotizing enterocolitis (`EFO_0003928` → `MONDO_0005313`) | TRAIN | 1324 | 2 | 0.009 | 0.471 | 0.500 | 0.998 | 0.629 | 0.998 |
| central nervous system cancer (`EFO_0000326` → `MONDO_0002714`) | TRAIN | 1964 | 53 | 0.182 | 0.322 | 0.490 | 0.904 | 0.753 | 0.935 |
| neuropathy (`EFO_0004149` → `EFO_0004149`) | TRAIN | 1383 | 61 | 0.176 | 0.445 | 0.498 | 0.943 | 0.635 | 0.952 |
| hypertrophic cardiomyopathy (`EFO_0000538` → `MONDO_0005045`) | TEST | 1464 | 45 | 0.284 | 0.456 | 0.531 | 0.921 | 0.633 | 0.923 |
| Pick disease (`EFO_0003096` → `MONDO_0008243`) | TEST | 2011 | 5 | 0.207 | 0.341 | 0.600 | 0.884 | 0.634 | 0.983 |
| Barrett esophagus (`EFO_0000280` → `MONDO_0013662`) | TRAIN | 2198 | 3 | 0.131 | 0.356 | 0.465 | 0.981 | 0.872 | 0.984 |
| ankylosing spondylitis (`EFO_0003898` → `MONDO_0005306`) | TEST | 1173 | 4 | 0.377 | 0.475 | 0.512 | 0.689 | 0.841 | 0.732 |
| primitive neuroectodermal tumor (`EFO_0005235` → `MONDO_0005462`) | TRAIN | 1690 | 61 | 0.176 | 0.533 | 0.500 | 0.932 | 0.775 | 0.947 |
| male infertility (`EFO_0004248` → `MONDO_0005372`) | TRAIN | 1342 | 2 | 0.176 | 0.519 | 0.696 | 0.983 | 0.685 | 0.986 |
| carcinoma of esophagus (`EFO_0002916` → `MONDO_0019086`) | TEST | 1412 | 48 | 0.398 | 0.548 | 0.491 | 0.939 | 0.566 | 0.939 |
| ovarian serous adenocarcinoma (`EFO_0002917` → `MONDO_0005211`) | TEST | 1566 | 9 | 0.329 | 0.479 | 0.500 | 0.952 | 0.715 | 0.950 |
| HIV-1 infection (`EFO_0000180` → `EFO_0000180`) | TEST | 1878 | 4 | 0.553 | 0.679 | 0.565 | 0.832 | 0.583 | 0.892 |
| bipolar disorder (`EFO_0000289` → `MONDO_0004985`) | TEST | 2053 | 22 | 0.116 | 0.353 | 0.428 | 0.945 | 0.606 | 0.947 |
| malaria (`EFO_0001068` → `MONDO_0005136`) | TRAIN | 2122 | 10 | 0.249 | 0.472 | 0.496 | 0.898 | 0.597 | 0.922 |
| immune system disorder (`EFO_0000540` → `MONDO_0005046`) | TRAIN | 1342 | 138 | 0.279 | 0.489 | 0.454 | 0.894 | 0.654 | 0.932 |
| bacterial infectious disease with sepsis (`EFO_0003033` → `MONDO_0005229`) | TEST | 1844 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| acne (`EFO_0003894` → `MONDO_0011438`) | TRAIN | 1296 | 12 | 0.331 | 0.593 | 0.565 | 0.913 | 0.618 | 0.940 |
| essential thrombocythemia (`EFO_0000479` → `MONDO_0005029`) | TRAIN | 1203 | 10 | 0.318 | 0.456 | 0.499 | 0.772 | 0.667 | 0.822 |
| juvenile idiopathic arthritis (`EFO_0002609` → `MONDO_0011429`) | TRAIN | 1631 | 14 | 0.390 | 0.552 | 0.583 | 0.875 | 0.824 | 0.906 |
| skin disorder (`EFO_0000701` → `MONDO_0005093`) | TEST | 1433 | 86 | 0.193 | 0.397 | 0.429 | 0.897 | 0.693 | 0.919 |
| myopathy (`EFO_0004145` → `MONDO_0005336`) | TEST | 1173 | 49 | 0.366 | 0.587 | 0.544 | 0.898 | 0.560 | 0.906 |
| retinal disorder (`EFO_0003839` → `MONDO_0005283`) | TRAIN | 1782 | 74 | 0.151 | 0.438 | 0.461 | 0.947 | 0.643 | 0.958 |
| fetal growth restriction (`EFO_0000495` → `MONDO_0005030`) | TEST | 1607 | 6 | 0.105 | 0.514 | 0.499 | 0.954 | 0.771 | 0.955 |
| thyroid gland carcinoma (`EFO_0002892` → `MONDO_0015075`) | TRAIN | 1815 | 58 | 0.380 | 0.511 | 0.491 | 0.948 | 0.590 | 0.955 |
| systemic sclerosis (`EFO_0000717` → `MONDO_0005100`) | TEST | 2035 | 37 | 0.368 | 0.540 | 0.472 | 0.855 | 0.709 | 0.885 |
| respiratory system disorder (`EFO_0000684` → `MONDO_0005087`) | TRAIN | 1494 | 98 | 0.258 | 0.437 | 0.445 | 0.918 | 0.674 | 0.941 |
| tongue neoplasm (`EFO_0003871` → `MONDO_0021240`) | TEST | 1994 | 9 | 0.347 | 0.644 | 0.500 | 0.867 | 0.830 | 0.920 |
| migraine disorder (`EFO_0003821` → `MONDO_0005277`) | TRAIN | 1070 | 14 | 0.346 | 0.568 | 0.472 | 0.907 | 0.800 | 0.944 |
| diabetic retinopathy (`EFO_0003770` → `MONDO_0005266`) | TEST | 1279 | 37 | 0.221 | 0.504 | 0.463 | 0.926 | 0.731 | 0.937 |
| pulmonary emphysema (`EFO_0000464` → `MONDO_0004849`) | TRAIN | 1197 | 7 | 0.296 | 0.554 | 0.433 | 0.855 | 0.853 | 0.918 |
| cutaneous lupus erythematosus (`EFO_0003834` → `MONDO_0005282`) | TEST | 1630 | 8 | 0.280 | 0.489 | 0.494 | 0.889 | 0.662 | 0.916 |
| Allergy (`EFO_0003785` → `HP_0012393`) | TRAIN | 1829 | 4 | 0.237 | 0.479 | 0.402 | 0.930 | 0.925 | 0.940 |
| Azoospermia (`EFO_0000279` → `HP_0000027`) | TEST | 1161 | 3 | 0.175 | 0.479 | 0.484 | 0.978 | 0.788 | 0.979 |
| embryonal carcinoma (`EFO_0004986` → `MONDO_0005440`) | TEST | 1204 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| glaucoma (`EFO_0000516` → `MONDO_0005041`) | TRAIN | 1660 | 5 | 0.266 | 0.604 | 0.437 | 0.868 | 0.774 | 0.907 |
| pancreatitis (`EFO_0000278` → `MONDO_0004982`) | TRAIN | 1279 | 27 | 0.185 | 0.494 | 0.516 | 0.930 | 0.658 | 0.942 |
| adrenal gland pheochromocytoma (`EFO_0000239` → `MONDO_0004974`) | TEST | 1379 | 14 | 0.247 | 0.584 | 0.495 | 0.922 | 0.751 | 0.928 |
| upper aerodigestive tract neoplasm (`EFO_0004284` → `MONDO_0005398`) | TRAIN | 1804 | 5 | 0.041 | 0.245 | 0.496 | 0.933 | 0.270 | 0.927 |
| aortic stenosis (`EFO_0000266` → `EFO_0000266`) | TEST | 2265 | 9 | 0.151 | 0.467 | 0.529 | 0.938 | 0.608 | 0.939 |
| endometriosis (`EFO_0001065` → `MONDO_0005133`) | TRAIN | 2243 | 12 | 0.219 | 0.554 | 0.503 | 0.975 | 0.752 | 0.977 |
| Behcet disease (`EFO_0003780` → `MONDO_0007191`) | TEST | 1939 | 7 | 0.315 | 0.687 | 0.563 | 0.874 | 0.869 | 0.935 |
| polycystic ovary syndrome (`EFO_0000660` → `MONDO_0008487`) | TRAIN | 1562 | 11 | 0.202 | 0.484 | 0.449 | 0.956 | 0.724 | 0.958 |
| acute lung injury (`EFO_0004610` → `MONDO_0015796`) | TEST | 1441 | 13 | 0.175 | 0.437 | 0.500 | 0.904 | 0.686 | 0.933 |
| cervical carcinoma (`EFO_0001061` → `MONDO_0005131`) | TRAIN | 1908 | 8 | 0.274 | 0.624 | 0.493 | 0.977 | 0.710 | 0.977 |
| periodontitis (`EFO_0000649` → `MONDO_0005076`) | TRAIN | 1755 | 6 | 0.089 | 0.396 | 0.530 | 0.957 | 0.534 | 0.952 |
| gestational diabetes (`EFO_0004593` → `MONDO_0005406`) | TEST | 1335 | 9 | 0.220 | 0.580 | 0.522 | 0.968 | 0.577 | 0.972 |
| cardiac arrhythmia (`EFO_0004269` → `EFO_0004269`) | TRAIN | 1255 | 18 | 0.225 | 0.455 | 0.448 | 0.913 | 0.659 | 0.925 |
| benign neoplasm (`EFO_0002422` → `MONDO_0005165`) | TEST | 1261 | 36 | 0.108 | 0.452 | 0.488 | 0.964 | 0.675 | 0.966 |
| T-cell acute lymphoblastic leukemia (`EFO_0000209` → `MONDO_0004963`) | TEST | 1109 | 17 | 0.374 | 0.481 | 0.500 | 0.870 | 0.650 | 0.919 |
| pneumonia (`EFO_0003106` → `MONDO_0005249`) | TRAIN | 1654 | 22 | 0.217 | 0.359 | 0.487 | 0.888 | 0.593 | 0.932 |
| non-alcoholic fatty liver (`EFO_0003095` → `EFO_1001248`) | TEST | 1372 | 34 | 0.247 | 0.467 | 0.473 | 0.864 | 0.676 | 0.889 |
| lung disorder (`EFO_0003818` → `MONDO_0005275`) | TRAIN | 1769 | 161 | 0.193 | 0.411 | 0.453 | 0.916 | 0.652 | 0.927 |
| benign prostatic hyperplasia (`EFO_0000284` → `MONDO_0010811`) | TRAIN | 2258 | 9 | 0.077 | 0.395 | 0.513 | 0.954 | 0.595 | 0.952 |
| oligodendroglioma (`EFO_0000632` → `MONDO_0016695`) | TEST | 2117 | 8 | 0.416 | 0.569 | 0.621 | 0.891 | 0.632 | 0.899 |
| ulcerative colitis (`EFO_0000729` → `MONDO_0005101`) | TRAIN | 6005 | 62 | 0.384 | 0.560 | 0.512 | 0.853 | 0.651 | 0.915 |
| leukemia (`EFO_0000565` → `MONDO_0005059`) | TRAIN | 4840 | 158 | 0.445 | 0.641 | 0.494 | 0.844 | 0.756 | 0.916 |
| lymphoma (`EFO_0000574` → `MONDO_0005062`) | TEST | 3701 | 126 | 0.447 | 0.630 | 0.481 | 0.827 | 0.750 | 0.888 |
| adenocarcinoma (`EFO_0000228` → `MONDO_0004970`) | TEST | 3661 | 198 | 0.287 | 0.565 | 0.503 | 0.904 | 0.742 | 0.937 |
| clear cell renal carcinoma (`EFO_0000349` → `MONDO_0005005`) | TEST | 4260 | 49 | 0.514 | 0.626 | 0.500 | 0.893 | 0.580 | 0.919 |
| colonic neoplasm (`EFO_0004288` → `MONDO_0005401`) | TRAIN | 6403 | 81 | 0.277 | 0.544 | 0.523 | 0.955 | 0.624 | 0.968 |
| brain neoplasm (`EFO_0003833` → `MONDO_0021211`) | TEST | 2206 | 94 | 0.254 | 0.549 | 0.500 | 0.935 | 0.669 | 0.950 |
| myelodysplastic syndrome (`EFO_0000198` → `MONDO_0018881`) | TRAIN | 4034 | 66 | 0.490 | 0.641 | 0.499 | 0.798 | 0.764 | 0.887 |
| myalgic encephalomeyelitis/chronic fatigue syndrome (`EFO_0004540` → `MONDO_0005404`) | TEST | 2346 | 20 | 0.159 | 0.390 | 0.500 | 0.881 | 0.591 | 0.934 |
| cirrhosis of liver (`EFO_0001422` → `MONDO_0005155`) | TRAIN | 3629 | 68 | 0.281 | 0.549 | 0.507 | 0.880 | 0.694 | 0.918 |
| Parkinson disease (`EFO_0002508` → `MONDO_0005180`) | TRAIN | 2648 | 55 | 0.182 | 0.355 | 0.487 | 0.934 | 0.539 | 0.941 |
| head and neck squamous cell carcinoma (`EFO_0000181` → `MONDO_0010150`) | TRAIN | 5254 | 135 | 0.375 | 0.562 | 0.503 | 0.911 | 0.693 | 0.943 |
| prostate carcinoma (`EFO_0001663` → `MONDO_0005159`) | TEST | 3701 | 25 | 0.467 | 0.638 | 0.430 | 0.952 | 0.674 | 0.975 |
| adenoma (`EFO_0000232` → `MONDO_0004972`) | TEST | 2834 | 12 | 0.032 | 0.486 | 0.500 | 0.979 | 0.680 | 0.977 |
| colorectal cancer (`EFO_0005842` → `MONDO_0005575`) | TEST | 9088 | 258 | 0.326 | 0.612 | 0.499 | 0.914 | 0.790 | 0.953 |
| sarcoma (`EFO_0000691` → `MONDO_0005089`) | TRAIN | 2356 | 98 | 0.263 | 0.488 | 0.507 | 0.900 | 0.714 | 0.933 |
| metabolic syndrome (`EFO_0000195` → `EFO_0000195`) | TRAIN | 2281 | 13 | 0.325 | 0.627 | 0.497 | 0.844 | 0.786 | 0.887 |
| non-small cell lung carcinoma (`EFO_0003060` → `MONDO_0005233`) | TRAIN | 8135 | 108 | 0.496 | 0.646 | 0.507 | 0.851 | 0.778 | 0.949 |
| breast neoplasm (`EFO_0003869` → `MONDO_0021100`) | TEST | 3944 | 83 | 0.365 | 0.557 | 0.511 | 0.901 | 0.718 | 0.939 |
| cardiovascular disorder (`EFO_0000319` → `MONDO_0004995`) | TEST | 3988 | 161 | 0.297 | 0.493 | 0.515 | 0.912 | 0.689 | 0.939 |
| diabetes mellitus (`EFO_0000400` → `MONDO_0005015`) | TRAIN | 6488 | 62 | 0.290 | 0.540 | 0.499 | 0.923 | 0.714 | 0.940 |
| squamous cell carcinoma (`EFO_0000707` → `MONDO_0005096`) | TRAIN | 4491 | 121 | 0.237 | 0.480 | 0.500 | 0.913 | 0.760 | 0.950 |
| type 2 diabetes mellitus (`EFO_0001360` → `MONDO_0005148`) | TEST | 4438 | 43 | 0.297 | 0.518 | 0.499 | 0.901 | 0.721 | 0.923 |
| pancreatic ductal adenocarcinoma (`EFO_0002517` → `MONDO_0005184`) | TEST | 3846 | 61 | 0.459 | 0.631 | 0.500 | 0.926 | 0.731 | 0.950 |
| osteoporosis (`EFO_0003882` → `MONDO_0005298`) | TRAIN | 2293 | 8 | 0.241 | 0.524 | 0.407 | 0.826 | 0.743 | 0.836 |
| melanoma (`EFO_0000756` → `MONDO_0005105`) | TRAIN | 6458 | 90 | 0.506 | 0.617 | 0.495 | 0.859 | 0.712 | 0.922 |
| squamous cell lung carcinoma (`EFO_0000708` → `MONDO_0005097`) | TEST | 2999 | 35 | 0.354 | 0.536 | 0.481 | 0.906 | 0.697 | 0.934 |
| Alzheimer disease (`EFO_0000249` → `MONDO_0004975`) | TRAIN | 8550 | 53 | 0.270 | 0.561 | 0.524 | 0.933 | 0.704 | 0.963 |
| renal cell carcinoma (`EFO_0000681` → `MONDO_0005086`) | TEST | 3804 | 98 | 0.321 | 0.526 | 0.504 | 0.900 | 0.659 | 0.929 |
| rheumatoid arthritis (`EFO_0000685` → `MONDO_0008383`) | TRAIN | 6122 | 52 | 0.532 | 0.673 | 0.529 | 0.798 | 0.846 | 0.904 |
| myocardial infarction (`EFO_0000612` → `MONDO_0005068`) | TEST | 2907 | 47 | 0.381 | 0.607 | 0.514 | 0.843 | 0.739 | 0.919 |
| coronary artery disorder (`EFO_0001645` → `MONDO_0005010`) | TRAIN | 3804 | 32 | 0.427 | 0.632 | 0.536 | 0.911 | 0.798 | 0.946 |
| renal cell adenocarcinoma (`EFO_0005708` → `MONDO_0005549`) | TEST | 3309 | 120 | 0.239 | 0.528 | 0.500 | 0.929 | 0.687 | 0.938 |
| Down syndrome (`EFO_0001064` → `MONDO_0008608`) | TRAIN | 2404 | 4 | 0.043 | 0.422 | 0.500 | 0.981 | 0.773 | 0.982 |
| type 1 diabetes mellitus (`EFO_0001359` → `MONDO_0005147`) | TEST | 3970 | 74 | 0.300 | 0.524 | 0.485 | 0.891 | 0.688 | 0.911 |
| hypertensive disorder (`EFO_0000537` → `MONDO_0005044`) | TEST | 4056 | 59 | 0.272 | 0.473 | 0.471 | 0.887 | 0.726 | 0.930 |
| gonorrhea (`DOID_7551` → `MONDO_0004277`) | TRAIN | 4192 | 4 | 0.257 | 0.490 | 0.500 | 0.952 | 0.811 | 0.956 |
| inflammatory bowel disease (`EFO_0003767` → `MONDO_0005265`) | TEST | 4081 | 109 | 0.441 | 0.593 | 0.511 | 0.891 | 0.766 | 0.935 |
| cholangiocarcinoma (`EFO_0005221` → `MONDO_0019087`) | TRAIN | 3685 | 75 | 0.326 | 0.563 | 0.500 | 0.911 | 0.628 | 0.925 |
| pancreatic neoplasm (`EFO_0003860` → `MONDO_0021040`) | TEST | 5059 | 245 | 0.360 | 0.603 | 0.495 | 0.932 | 0.712 | 0.961 |
| dermatomyositis (`EFO_0000398` → `MONDO_0016367`) | TRAIN | 3024 | 14 | 0.362 | 0.656 | 0.465 | 0.882 | 0.781 | 0.911 |
| experimental autoimmune encephalomyelitis (`EFO_0001066` → `MONDO_0005134`) | TEST | 2481 | 0 | n/a | n/a | n/a | n/a | n/a | n/a |
| major depressive disorder (`EFO_0003761` → `MONDO_0002009`) | TEST | 3422 | 126 | 0.216 | 0.477 | 0.476 | 0.961 | 0.669 | 0.961 |
| stroke disorder (`EFO_0000712` → `MONDO_0005098`) | TRAIN | 3255 | 38 | 0.416 | 0.575 | 0.551 | 0.881 | 0.630 | 0.910 |
| glioma (`EFO_0005543` → `MONDO_0021042`) | TRAIN | 6325 | 262 | 0.368 | 0.589 | 0.503 | 0.935 | 0.744 | 0.963 |
| invasive ductal breast carcinoma (`EFO_0000186` → `MONDO_0004953`) | TRAIN | 3735 | 6 | 0.269 | 0.627 | 0.500 | 0.959 | 0.807 | 0.965 |
| lung carcinoma (`EFO_0001071` → `MONDO_0005138`) | TEST | 4171 | 277 | 0.375 | 0.535 | 0.500 | 0.928 | 0.717 | 0.954 |
| heart failure (`EFO_0003144` → `MONDO_0005252`) | TEST | 2875 | 48 | 0.289 | 0.537 | 0.475 | 0.847 | 0.704 | 0.923 |
| obesity disorder (`EFO_0001073` → `MONDO_0011122`) | TEST | 5621 | 30 | 0.415 | 0.683 | 0.509 | 0.896 | 0.772 | 0.920 |
| thyroid gland papillary carcinoma (`EFO_0000641` → `MONDO_0005075`) | TRAIN | 3360 | 16 | 0.629 | 0.744 | 0.499 | 0.922 | 0.712 | 0.957 |
| colitis (`EFO_0003872` → `MONDO_0005292`) | TEST | 2870 | 94 | 0.344 | 0.558 | 0.496 | 0.876 | 0.710 | 0.908 |
| neoplasm (`EFO_0000616` → `MONDO_0005070`) | TRAIN | 14462 | 185 | 0.439 | 0.595 | 0.499 | 0.864 | 0.729 | 0.941 |
| autism (`EFO_0003758` → `MONDO_0005260`) | TRAIN | 3186 | 6 | 0.179 | 0.514 | 0.483 | 0.968 | 0.607 | 0.966 |
| hereditary disease (`EFO_0000508` → `MONDO_0003847`) | TEST | 2907 | 224 | 0.425 | 0.527 | 0.611 | 0.906 | 0.600 | 0.934 |
| arthritic joint disease (`EFO_0005856` → `MONDO_0005578`) | TRAIN | 2623 | 107 | 0.322 | 0.593 | 0.487 | 0.911 | 0.717 | 0.924 |
| neuroblastoma (`EFO_0000621` → `MONDO_0005072`) | TRAIN | 4759 | 57 | 0.338 | 0.562 | 0.497 | 0.900 | 0.690 | 0.937 |
| medulloblastoma (`EFO_0002939` → `MONDO_0007959`) | TEST | 2776 | 48 | 0.358 | 0.651 | 0.508 | 0.924 | 0.746 | 0.938 |
| prostate adenocarcinoma (`EFO_0000673` → `MONDO_0005082`) | TEST | 2711 | 29 | 0.396 | 0.550 | 0.499 | 0.926 | 0.495 | 0.918 |
| atrial fibrillation (`EFO_0000275` → `MONDO_0004981`) | TRAIN | 3325 | 4 | 0.476 | 0.686 | 0.506 | 0.814 | 0.662 | 0.711 |
| esophageal squamous cell carcinoma (`EFO_0005922` → `MONDO_0005580`) | TRAIN | 4511 | 49 | 0.415 | 0.640 | 0.498 | 0.936 | 0.768 | 0.958 |
| psoriasis (`EFO_0000676` → `MONDO_0005083`) | TEST | 5956 | 44 | 0.457 | 0.611 | 0.513 | 0.809 | 0.840 | 0.908 |
| liver disorder (`EFO_0001421` → `MONDO_0005154`) | TEST | 2451 | 94 | 0.214 | 0.457 | 0.518 | 0.910 | 0.641 | 0.918 |
| diffuse large B-cell lymphoma (`EFO_0000403` → `MONDO_0018905`) | TRAIN | 2635 | 58 | 0.374 | 0.497 | 0.494 | 0.792 | 0.677 | 0.832 |
| metabolic disease (`EFO_0000589` → `MONDO_0005066`) | TEST | 2731 | 101 | 0.253 | 0.517 | 0.496 | 0.888 | 0.687 | 0.906 |
| multiple sclerosis symptom measurement (`EFO_0003885` → `EFO_0803536`) | TEST | 3960 | 32 | 0.448 | 0.606 | 0.577 | 0.833 | 0.671 | 0.905 |
| breast carcinoma (`EFO_0000305` → `MONDO_0004989`) | TRAIN | 7457 | 81 | 0.467 | 0.642 | 0.524 | 0.935 | 0.791 | 0.966 |
| kidney disorder (`EFO_0003086` → `MONDO_0005240`) | TRAIN | 2414 | 95 | 0.264 | 0.541 | 0.489 | 0.907 | 0.673 | 0.914 |
| neurodegenerative disease (`EFO_0005772` → `MONDO_0005559`) | TEST | 3116 | 91 | 0.160 | 0.425 | 0.500 | 0.937 | 0.624 | 0.954 |
| bacterial infectious disease (`EFO_0000771` → `MONDO_0005113`) | TRAIN | 2604 | 44 | 0.121 | 0.377 | 0.501 | 0.952 | 0.593 | 0.958 |
