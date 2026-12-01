# Task 7 — Is the Somatic-Mutation Finding a Cancer Effect?

Generated: 2026-12-01T01:49:50.806Z

Cohort 2, Open Targets 21.04 (2021-05-05) → 26.09 (2026-09). Panel: 111 cancers and 189 non-cancers (labelling committed at `benchmark/docking/data/disease_cancer_labels.json`). Models fitted on the full 151-disease training set, never per stratum.

## Headline finding

**Oncology-specific.** On the 59 held-out cancers the biology features beat publication count by +0.044 (disease-clustered 95% CI +0.024 to +0.068). On the 89 held-out non-cancers the same comparison gives +0.003 (−0.005 to +0.010), which includes zero.

So the advantage is a cancer effect. Outside cancer, publication count alone ranks as well as the eight biology features added to it, on 2895 positives across 89 non-cancer diseases - enough to detect the +0.044 seen in cancers had it been there. This is not the earlier "untested outside oncology": it is tested, and negative.

Every ROC-AUC figure in Task 4 should be read as driven by its cancer stratum.

For reference, somatic_mutation residualises to 0.715 on the held-out cancers and 0.666 on the held-out non-cancers. That the residual still ranks outside cancer is not evidence that the biology features add anything there.

## Table 1 — Held-out stratum sizes

Counts first, because they decide what can be said at all.

| Stratum | Diseases in split | With cohort-2 data | Pairs | Positives | Base rate |
|---|---:|---:|---:|---:|---:|
| all | 148 | 148 | 222191 | 5153 | 0.023 |
| cancer | 59 | 59 | 111248 | 2258 | 0.020 |
| non_cancer | 89 | 89 | 110943 | 2895 | 0.026 |

### Held-out diseases, individually

| Disease | Stratum | Pairs | Positives |
|---|---|---:|---:|
| acute myeloid leukemia | cancer | 5587 | 87 |
| amyotrophic lateral sclerosis | non_cancer | 3073 | 39 |
| urinary bladder neoplasm | cancer | 820 | 30 |
| bronchioloalveolar carcinoma | cancer | 272 | 13 |
| carcinoma | cancer | 4322 | 40 |
| chronic obstructive pulmonary disease | non_cancer | 3099 | 60 |
| cutaneous melanoma | cancer | 2549 | 56 |
| glioblastoma | cancer | 7661 | 84 |
| mesothelioma | cancer | 1039 | 48 |
| small cell lung carcinoma | cancer | 3121 | 56 |
| plasma cell myeloma | cancer | 3853 | 62 |
| hydronephrosis | non_cancer | 321 | 21 |
| Creutzfeldt Jacob disease | non_cancer | 301 | 13 |
| bone fracture | non_cancer | 395 | 4 |
| atrial flutter | non_cancer | 210 | 1 |
| Immunoblastic Lymphadenopathy | cancer | 242 | 14 |
| lipoma | cancer | 300 | 10 |
| hepatocellular adenoma | cancer | 462 | 21 |
| focal epilepsy | non_cancer | 253 | 6 |
| idiopathic generalized epilepsy | non_cancer | 297 | 7 |
| pleomorphic liposarcoma | cancer | 274 | 7 |
| goiter | non_cancer | 246 | 6 |
| cocaine dependence | non_cancer | 192 | 11 |
| Rotavirus infection | non_cancer | 286 | 13 |
| invasive lobular breast carcinoma | cancer | 381 | 13 |
| primary myelofibrosis | cancer | 218 | 14 |
| eating disorder | non_cancer | 243 | 3 |
| osteonecrosis | non_cancer | 298 | 11 |
| ischemic cardiomyopathy | non_cancer | 308 | 26 |
| vitamin B12 deficiency | non_cancer | 286 | 2 |
| ossification of the posterior longitudinal ligament of the spine | non_cancer | 335 | 9 |
| brain infarction | non_cancer | 259 | 24 |
| sleep apnea syndrome | non_cancer | 332 | 18 |
| endocrine gland neoplasm | cancer | 315 | 10 |
| chronic gastritis | non_cancer | 303 | 20 |
| pulmonary sarcoidosis | non_cancer | 195 | 14 |
| ganglioneuroma | cancer | 347 | 31 |
| pulmonary embolism | non_cancer | 398 | 25 |
| nicotine dependence | non_cancer | 404 | 12 |
| vascular dementia | non_cancer | 395 | 23 |
| uterine corpus leiomyoma | cancer | 438 | 14 |
| adrenal cortex adenoma | cancer | 384 | 24 |
| duodenal ulcer | non_cancer | 313 | 13 |
| schizoaffective disorder | non_cancer | 209 | 6 |
| erectile dysfunction | non_cancer | 305 | 15 |
| nephrolithiasis | non_cancer | 379 | 19 |
| myasthenia gravis | non_cancer | 438 | 29 |
| autoimmune hepatitis | non_cancer | 550 | 44 |
| germ cell tumor | cancer | 664 | 31 |
| pituitary cancer | cancer | 916 | 16 |
| prostatitis | non_cancer | 517 | 21 |
| post-traumatic stress disorder | non_cancer | 756 | 21 |
| focal segmental glomerulosclerosis | non_cancer | 826 | 36 |
| congenital disorder of glycosylation type II | non_cancer | 524 | 10 |
| intervertebral disk degenerative disorder | non_cancer | 463 | 36 |
| pancreatic insulin-producing neuroendocrine tumor | cancer | 874 | 22 |
| MALT lymphoma | cancer | 475 | 25 |
| Graves disease | non_cancer | 646 | 49 |
| obsessive-compulsive disorder | non_cancer | 531 | 17 |
| open-angle glaucoma | non_cancer | 591 | 10 |
| myositis disease | non_cancer | 634 | 23 |
| spina bifida | non_cancer | 921 | 17 |
| peripheral arterial disease | non_cancer | 634 | 44 |
| schwannoma | cancer | 456 | 35 |
| urinary tract infection | non_cancer | 670 | 28 |
| pemphigus vulgaris | non_cancer | 517 | 20 |
| cellulitis | non_cancer | 579 | 6 |
| anaplastic large cell lymphoma | cancer | 630 | 46 |
| lupus nephritis | non_cancer | 713 | 62 |
| chondrosarcoma | cancer | 768 | 46 |
| laryngeal neoplasm | cancer | 805 | 30 |
| chronic hepatitis B virus infection | non_cancer | 621 | 48 |
| chronic hepatitis C virus infection | non_cancer | 664 | 54 |
| gout | non_cancer | 763 | 24 |
| myeloproliferative disorder | cancer | 844 | 37 |
| B-cell acute lymphoblastic leukemia | cancer | 519 | 29 |
| Hashimoto thyroiditis | non_cancer | 598 | 42 |
| hepatitis C virus infection | non_cancer | 438 | 32 |
| lymphoid leukemia | cancer | 434 | 18 |
| microphthalmia | non_cancer | 528 | 11 |
| basal cell carcinoma | cancer | 1283 | 43 |
| adolescent idiopathic scoliosis | non_cancer | 1490 | 24 |
| cytomegalovirus infection | non_cancer | 1116 | 73 |
| neoplasm of mature B-cells | cancer | 1462 | 59 |
| visceral leishmaniasis | non_cancer | 1150 | 48 |
| Ewing sarcoma | cancer | 1280 | 43 |
| Kaposi's sarcoma | cancer | 922 | 43 |
| renal carcinoma | cancer | 1777 | 39 |
| hypertrophic cardiomyopathy | non_cancer | 1177 | 29 |
| Pick disease | non_cancer | 1783 | 29 |
| ankylosing spondylitis | non_cancer | 975 | 38 |
| carcinoma of esophagus | cancer | 1187 | 41 |
| ovarian serous adenocarcinoma | cancer | 1310 | 44 |
| HIV-1 infection | non_cancer | 1582 | 56 |
| bipolar disorder | non_cancer | 1776 | 31 |
| bacterial infectious disease with sepsis | non_cancer | 1584 | 51 |
| skin disorder | non_cancer | 1187 | 29 |
| myopathy | non_cancer | 976 | 17 |
| fetal growth restriction | non_cancer | 1289 | 64 |
| systemic sclerosis | non_cancer | 1679 | 72 |
| tongue neoplasm | cancer | 1621 | 49 |
| diabetic retinopathy | non_cancer | 1037 | 56 |
| cutaneous lupus erythematosus | non_cancer | 1442 | 30 |
| Azoospermia | non_cancer | 1028 | 21 |
| embryonal carcinoma | cancer | 1023 | 37 |
| adrenal gland pheochromocytoma | cancer | 1114 | 14 |
| aortic stenosis | non_cancer | 1852 | 48 |
| Behcet disease | non_cancer | 1537 | 54 |
| acute lung injury | non_cancer | 1122 | 61 |
| gestational diabetes | non_cancer | 1075 | 43 |
| benign neoplasm | cancer | 1028 | 17 |
| T-cell acute lymphoblastic leukemia | cancer | 915 | 46 |
| non-alcoholic fatty liver | non_cancer | 1130 | 53 |
| oligodendroglioma | cancer | 1899 | 34 |
| lymphoma | cancer | 3336 | 63 |
| adenocarcinoma | cancer | 3149 | 41 |
| clear cell renal carcinoma | cancer | 3788 | 54 |
| brain neoplasm | cancer | 1822 | 35 |
| myalgic encephalomeyelitis/chronic fatigue syndrome | non_cancer | 1900 | 59 |
| prostate carcinoma | cancer | 3298 | 45 |
| adenoma | cancer | 2350 | 39 |
| colorectal cancer | cancer | 8256 | 59 |
| breast neoplasm | cancer | 3508 | 31 |
| cardiovascular disorder | non_cancer | 3479 | 43 |
| type 2 diabetes mellitus | non_cancer | 3920 | 22 |
| pancreatic ductal adenocarcinoma | cancer | 3436 | 61 |
| squamous cell lung carcinoma | cancer | 2584 | 55 |
| renal cell carcinoma | cancer | 3309 | 50 |
| myocardial infarction | non_cancer | 2421 | 71 |
| renal cell adenocarcinoma | cancer | 2777 | 35 |
| type 1 diabetes mellitus | non_cancer | 3481 | 60 |
| hypertensive disorder | non_cancer | 3497 | 32 |
| inflammatory bowel disease | non_cancer | 3509 | 64 |
| pancreatic neoplasm | cancer | 4430 | 62 |
| experimental autoimmune encephalomyelitis | non_cancer | 1988 | 97 |
| major depressive disorder | non_cancer | 2867 | 41 |
| lung carcinoma | cancer | 3627 | 64 |
| heart failure | non_cancer | 2433 | 50 |
| obesity disorder | non_cancer | 5003 | 45 |
| colitis | non_cancer | 2356 | 67 |
| hereditary disease | non_cancer | 2492 | 42 |
| medulloblastoma | cancer | 2386 | 37 |
| prostate adenocarcinoma | cancer | 2401 | 49 |
| psoriasis | non_cancer | 5412 | 64 |
| liver disorder | non_cancer | 2086 | 23 |
| metabolic disease | non_cancer | 2299 | 22 |
| multiple sclerosis symptom measurement | non_cancer | 3453 | 41 |
| neurodegenerative disease | non_cancer | 2603 | 20 |

## Table 2 — Nested models per stratum

| Stratum | Model | ROC-AUC | PR-AUC | precision@25 | recall@25 |
|---|---|---:|---:|---:|---:|
| all | `M0` | 0.666 | 0.053 | 0.200 | 0.001 |
| all | `M1` | 0.682 | 0.058 | 0.440 | 0.002 |
| all | `M2` | 0.621 | 0.037 | 0.040 | 0.000 |
| cancer | `M0` | 0.663 | 0.061 | 0.320 | 0.004 |
| cancer | `M1` | 0.709 | 0.069 | 0.480 | 0.005 |
| cancer | `M2` | 0.638 | 0.040 | 0.040 | 0.000 |
| non_cancer | `M0` | 0.666 | 0.052 | 0.080 | 0.001 |
| non_cancer | `M1` | 0.669 | 0.052 | 0.160 | 0.001 |
| non_cancer | `M2` | 0.617 | 0.035 | 0.080 | 0.001 |

## Table 3 — Paired deltas per stratum

| Stratum | Comparison | Metric | Delta | 95% CI (pairs) | 95% CI (diseases) |
|---|---|---|---:|---:|---:|
| all | M1 vs M0 | ROC-AUC | +0.016 | +0.010 to +0.022 | +0.006 to +0.027 |
| all | M1 vs M0 | PR-AUC | +0.005 | +0.002 to +0.008 | +0.001 to +0.009 |
| all | M2 vs M0 | ROC-AUC | −0.045 | −0.054 to −0.036 | −0.066 to −0.026 |
| all | M2 vs M0 | PR-AUC | −0.016 | −0.020 to −0.014 | −0.022 to −0.011 |
| cancer | M1 vs M0 | ROC-AUC | +0.045 | +0.032 to +0.058 | +0.024 to +0.068 |
| cancer | M1 vs M0 | PR-AUC | +0.008 | +0.002 to +0.014 | +0.001 to +0.015 |
| cancer | M2 vs M0 | ROC-AUC | −0.026 | −0.043 to −0.008 | −0.057 to +0.005 (incl. 0) |
| cancer | M2 vs M0 | PR-AUC | −0.022 | −0.029 to −0.015 | −0.030 to −0.014 |
| non_cancer | M1 vs M0 | ROC-AUC | +0.003 | −0.001 to +0.008 (incl. 0) | −0.005 to +0.010 (incl. 0) |
| non_cancer | M1 vs M0 | PR-AUC | +0.000 | −0.001 to +0.002 (incl. 0) | −0.003 to +0.003 (incl. 0) |
| non_cancer | M2 vs M0 | ROC-AUC | −0.049 | −0.059 to −0.038 | −0.074 to −0.026 |
| non_cancer | M2 vs M0 | PR-AUC | −0.016 | −0.019 to −0.013 | −0.023 to −0.011 |

## Table 4 — Residualised features per stratum

Each biology feature regressed on `log1p(publication_count)`, regression fitted on the full training set, held-out AUC of the residual reported per stratum. The question this table exists to answer is whether `somatic_mutation`'s residualised 0.683 from Task 4 survives outside oncology.

| Feature | R² vs attention | Residual AUC (all) | Residual AUC (cancer) | Residual AUC (non-cancer) |
|---|---:|---:|---:|---:|
| `genetic_association` | 0.000 | 0.626 | 0.649 | 0.598 |
| `genetic_literature` | 0.002 | 0.336 | 0.339 | 0.335 |
| `somatic_mutation` | 0.001 | 0.683 | 0.715 | 0.666 |
| `overall` | 0.000 | 0.608 | 0.624 | 0.607 |
| `literature` | 0.407 | 0.473 | 0.465 | 0.482 |
| `affected_pathway` | 0.013 | 0.648 | 0.632 | 0.666 |
| `animal_model` | 0.002 | 0.659 | 0.661 | 0.654 |
| `rna_expression` | 0.044 | 0.602 | 0.579 | 0.627 |

The non-cancer column comes from 89 disease(s) and 2895 positives. It is a point estimate with no interval, and it is reported for completeness, not as a comparison.

## Leakage controls

- Predictors come only from the Open Targets 21.04 snapshot; outcomes only from 26.09.
- The cancer/non-cancer labelling uses only the disease name, which is fixed in the 21.04 snapshot, so it introduces no post-2021 information.
- All three models and every residualisation regression are fitted on the full 151-disease training set. No stratum is fitted on its own held-out data.
- The split is by disease, so a target appearing in two diseases cannot straddle train and test.
- No disease-level interval is computed for a stratum with fewer than 4 held-out diseases.

## Reproducing

```
node benchmark/docking/scripts/cancer_stratification.mjs
```
