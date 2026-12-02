# Task 12 — End-to-End Pipeline Retrospective Measurement

Generated: 2026-12-02T08:58:05.480Z
Split: Open Targets `21.04 (2021-05-05)` (May 2021) → `26.09` across the **148 held-out test diseases** (148 with 21.04 targets; 0 parameters fitted).

## Headline finding

**The default TargetForge discovery pipeline does NOT beat the trivial baseline end to end.** At N = 25 targets per disease and K = 25 compounds per staged target across 116/148 held-out diseases (2819 recoverable target–drug triples), TargetForge Discovery recovered **7/2819** (0.2%, precision 0.00010) against **16/2819** (0.6%, precision 0.00028) for the trivial baseline (21.04 publication count + raw Tanimoto to best-resolution pre-2021 holo PDB). The shipped Repurposing target ranker recovered **33/2819** (1.2%, precision 0.00055), beating the trivial baseline on repurposing pairs because drugCount_2021 surfaces already-drugged targets at Stage 1. Attrition is dominated by Stage 1 target loss and Stage 3 compound ranking over 9,409 candidates.

## Ground-truth construction (148 held-out diseases)

A ground-truth pair is only recoverable end to end if the target had no clinical drug for that disease in 21.04 (`clinical_2021 == 0`), acquired a clinical/approved **small-molecule** drug for that disease by 26.09 linked via Open Targets mechanism-of-action, and that drug is present with valid SMILES in TargetForge's committed screening library (`server/data/clinicalLibrary.json`, 9,409 Phase 2+ small molecules).

| Filter step | Count |
| --- | ---: |
| Held-out (disease, target) acquisitions (`acquired_disease_clinical == 1`) | 5363 |
| Acquisitions with ≥1 small-molecule drug linked in Open Targets 26.09 | 2015 |
| Raw (disease, target, small-molecule drug) triples in Open Targets 26.09 | 3183 |
| **Recoverable triples** (drug present in `clinicalLibrary.json` with valid SMILES) | **2819** |
|   — across unique (disease, target) pairs | 1884 |
|   — across held-out diseases with ≥1 recoverable pair | 116/148 |
|   — of which targets were globally undrugged in 2021 (Cohort 2, `drugCount_2021 == 0`) | 148 |
|   — of which targets already had a drug elsewhere in 2021 (repurposing, `drugCount_2021 > 0`) | 2671 |

## End-to-end Recall@K and Precision@K (all recoverable triples)

Three funnels evaluated on the exact same 21.04 inputs, strict pre-2021-05-05 RCSB PDB structures (zero post-2021 structure leakage), and 9,409-compound screening library:
- **TargetForge Discovery (default):** `understudyScore` target ranker → #1 pre-2021 PDB by Target Selection Score → `prefilterApprovedDrug` + Tanimoto + `heuristic-v2`.
- **TargetForge Repurposing:** shipped Task 10 `repurposingSignal` target ranker → #1 pre-2021 PDB by Target Selection Score → `prefilterApprovedDrug` + Tanimoto + `heuristic-v2`.
- **Trivial baseline:** 21.04 `publicationCount` target ranker → highest-resolution pre-2021 holo PDB → raw Morgan Tanimoto (zero TargetForge scoring).

| Funnel | Top-N targets | Top-K compounds | Recovered / Total | End-to-end Recall@K | Emitted pairs | End-to-end Precision@K |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| TargetForge Discovery (default) | 10 | 10 | 3 / 2819 | 0.1% (0.0011) | 11,170 | 0.00027 |
| TargetForge Repurposing | 10 | 10 | 7 / 2819 | 0.2% (0.0025) | 11,260 | 0.00062 |
| Trivial baseline (Pubs + Tanimoto) | 10 | 10 | 8 / 2819 | 0.3% (0.0028) | 9,560 | 0.00084 |
| TargetForge Discovery (default) | 10 | 25 | 5 / 2819 | 0.2% (0.0018) | 27,925 | 0.00018 |
| TargetForge Repurposing | 10 | 25 | 18 / 2819 | 0.6% (0.0064) | 28,150 | 0.00064 |
| Trivial baseline (Pubs + Tanimoto) | 10 | 25 | 9 / 2819 | 0.3% (0.0032) | 23,900 | 0.00038 |
| TargetForge Discovery (default) | 10 | 50 | 6 / 2819 | 0.2% (0.0021) | 55,850 | 0.00011 |
| TargetForge Repurposing | 10 | 50 | 20 / 2819 | 0.7% (0.0071) | 56,300 | 0.00036 |
| Trivial baseline (Pubs + Tanimoto) | 10 | 50 | 9 / 2819 | 0.3% (0.0032) | 47,800 | 0.00019 |
| TargetForge Discovery (default) | 10 | 100 | 8 / 2819 | 0.3% (0.0028) | 111,700 | 0.00007 |
| TargetForge Repurposing | 10 | 100 | 26 / 2819 | 0.9% (0.0092) | 112,600 | 0.00023 |
| Trivial baseline (Pubs + Tanimoto) | 10 | 100 | 11 / 2819 | 0.4% (0.0039) | 95,600 | 0.00012 |
| TargetForge Discovery (default) | 25 | 10 | 4 / 2819 | 0.1% (0.0014) | 27,700 | 0.00014 |
| TargetForge Repurposing | 25 | 10 | 17 / 2819 | 0.6% (0.0060) | 24,110 | 0.00071 |
| Trivial baseline (Pubs + Tanimoto) | 25 | 10 | 13 / 2819 | 0.5% (0.0046) | 22,910 | 0.00057 |
| TargetForge Discovery (default) | 25 | 25 | 7 / 2819 | 0.2% (0.0025) | 69,250 | 0.00010 |
| TargetForge Repurposing | 25 | 25 | 33 / 2819 | 1.2% (0.0117) | 60,275 | 0.00055 |
| Trivial baseline (Pubs + Tanimoto) | 25 | 25 | 16 / 2819 | 0.6% (0.0057) | 57,275 | 0.00028 |
| TargetForge Discovery (default) | 25 | 50 | 9 / 2819 | 0.3% (0.0032) | 138,500 | 0.00006 |
| TargetForge Repurposing | 25 | 50 | 38 / 2819 | 1.3% (0.0135) | 120,550 | 0.00032 |
| Trivial baseline (Pubs + Tanimoto) | 25 | 50 | 19 / 2819 | 0.7% (0.0067) | 114,550 | 0.00017 |
| TargetForge Discovery (default) | 25 | 100 | 17 / 2819 | 0.6% (0.0060) | 277,000 | 0.00006 |
| TargetForge Repurposing | 25 | 100 | 53 / 2819 | 1.9% (0.0188) | 241,100 | 0.00022 |
| Trivial baseline (Pubs + Tanimoto) | 25 | 100 | 21 / 2819 | 0.7% (0.0074) | 229,100 | 0.00009 |
| TargetForge Discovery (default) | 50 | 10 | 8 / 2819 | 0.3% (0.0028) | 54,150 | 0.00015 |
| TargetForge Repurposing | 50 | 10 | 33 / 2819 | 1.2% (0.0117) | 40,920 | 0.00081 |
| Trivial baseline (Pubs + Tanimoto) | 50 | 10 | 22 / 2819 | 0.8% (0.0078) | 44,760 | 0.00049 |
| TargetForge Discovery (default) | 50 | 25 | 14 / 2819 | 0.5% (0.0050) | 135,375 | 0.00010 |
| TargetForge Repurposing | 50 | 25 | 52 / 2819 | 1.8% (0.0184) | 102,300 | 0.00051 |
| Trivial baseline (Pubs + Tanimoto) | 50 | 25 | 28 / 2819 | 1.0% (0.0099) | 111,900 | 0.00025 |
| TargetForge Discovery (default) | 50 | 50 | 17 / 2819 | 0.6% (0.0060) | 270,750 | 0.00006 |
| TargetForge Repurposing | 50 | 50 | 61 / 2819 | 2.2% (0.0216) | 204,600 | 0.00030 |
| Trivial baseline (Pubs + Tanimoto) | 50 | 50 | 34 / 2819 | 1.2% (0.0121) | 223,800 | 0.00015 |
| TargetForge Discovery (default) | 50 | 100 | 32 / 2819 | 1.1% (0.0114) | 541,500 | 0.00006 |
| TargetForge Repurposing | 50 | 100 | 90 / 2819 | 3.2% (0.0319) | 409,200 | 0.00022 |
| Trivial baseline (Pubs + Tanimoto) | 50 | 100 | 37 / 2819 | 1.3% (0.0131) | 447,600 | 0.00008 |

## Stage-by-stage attrition breakdown (at K = 25 compounds per staged target)

Every recoverable triple either survives to Top-25 compounds or is dropped at an explicit stage:

| Funnel | Top-N | Total | Lost: Target stage | Lost: No pre-2021 PDB | Apo / No co-crystal | Lost: Prefilter | Lost: Compound rank >25 | **Recovered** |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| TargetForge Discovery (default) | 10 | 2819 | 2704 (95.9%) | 14 (0.5%) | 0 (0.0%) | 1 | 95 (3.4%) | **5** (0.2%) |
| TargetForge Repurposing | 10 | 2819 | 2536 (90.0%) | 32 (1.1%) | 6 (0.2%) | 0 | 233 (8.3%) | **18** (0.6%) |
| Trivial baseline (Pubs + Tanimoto) | 10 | 2819 | 2699 (95.7%) | 13 (0.5%) | 0 (0.0%) | 0 | 98 (3.5%) | **9** (0.3%) |
| TargetForge Discovery (default) | 25 | 2819 | 2605 (92.4%) | 19 (0.7%) | 0 (0.0%) | 2 | 186 (6.6%) | **7** (0.2%) |
| TargetForge Repurposing | 25 | 2819 | 2307 (81.8%) | 69 (2.4%) | 12 (0.4%) | 0 | 410 (14.5%) | **33** (1.2%) |
| Trivial baseline (Pubs + Tanimoto) | 25 | 2819 | 2607 (92.5%) | 19 (0.7%) | 0 (0.0%) | 0 | 177 (6.3%) | **16** (0.6%) |
| TargetForge Discovery (default) | 50 | 2819 | 2487 (88.2%) | 28 (1.0%) | 4 (0.1%) | 2 | 288 (10.2%) | **14** (0.5%) |
| TargetForge Repurposing | 50 | 2819 | 2117 (75.1%) | 95 (3.4%) | 15 (0.5%) | 0 | 555 (19.7%) | **52** (1.8%) |
| Trivial baseline (Pubs + Tanimoto) | 50 | 2819 | 2494 (88.5%) | 28 (1.0%) | 0 (0.0%) | 0 | 269 (9.5%) | **28** (1.0%) |

## Per-disease breakdown (N = 25 targets, K = 25 compounds)

| Disease | Stratum | Recoverable triples | TF Discovery recovered | TF Repurposing recovered | Trivial baseline recovered |
| --- | --- | ---: | ---: | ---: | ---: |
| acute myeloid leukemia | cancer | 102 | 0 | 0 | 0 |
| amyotrophic lateral sclerosis | non_cancer | 23 | 0 | 0 | 0 |
| urinary bladder neoplasm | cancer | 0 | 0 | 0 | 0 |
| bronchioloalveolar carcinoma | cancer | 7 | 0 | 0 | 0 |
| carcinoma | cancer | 14 | 0 | 0 | 0 |
| chronic obstructive pulmonary disease | non_cancer | 40 | 0 | 0 | 0 |
| cutaneous melanoma | cancer | 15 | 0 | 0 | 0 |
| glioblastoma | cancer | 66 | 0 | 1 | 0 |
| mesothelioma | cancer | 19 | 0 | 0 | 0 |
| small cell lung carcinoma | cancer | 62 | 0 | 0 | 0 |
| plasma cell myeloma | cancer | 57 | 0 | 2 | 0 |
| hydronephrosis | non_cancer | 0 | 0 | 0 | 0 |
| Creutzfeldt Jacob disease | non_cancer | 0 | 0 | 0 | 0 |
| bone fracture | non_cancer | 0 | 0 | 0 | 0 |
| atrial flutter | non_cancer | 0 | 0 | 0 | 0 |
| Immunoblastic Lymphadenopathy | cancer | 10 | 0 | 0 | 0 |
| lipoma | cancer | 0 | 0 | 0 | 0 |
| hepatocellular adenoma | cancer | 1 | 0 | 0 | 0 |
| focal epilepsy | non_cancer | 3 | 0 | 0 | 0 |
| idiopathic generalized epilepsy | non_cancer | 7 | 0 | 0 | 0 |
| pleomorphic liposarcoma | cancer | 1 | 0 | 0 | 0 |
| goiter | non_cancer | 0 | 0 | 0 | 0 |
| cocaine dependence | non_cancer | 0 | 0 | 0 | 0 |
| Rotavirus infection | non_cancer | 0 | 0 | 0 | 0 |
| invasive lobular breast carcinoma | cancer | 2 | 0 | 0 | 0 |
| primary myelofibrosis | cancer | 4 | 0 | 0 | 0 |
| eating disorder | non_cancer | 1 | 0 | 0 | 0 |
| osteonecrosis | non_cancer | 1 | 0 | 0 | 0 |
| ischemic cardiomyopathy | non_cancer | 13 | 0 | 0 | 0 |
| vitamin B12 deficiency | non_cancer | 0 | 0 | 0 | 0 |
| ossification of the posterior longitudinal ligament of the spine | non_cancer | 0 | 0 | 0 | 0 |
| brain infarction | non_cancer | 2 | 0 | 0 | 0 |
| sleep apnea syndrome | non_cancer | 6 | 0 | 0 | 0 |
| endocrine gland neoplasm | cancer | 2 | 0 | 0 | 0 |
| chronic gastritis | non_cancer | 0 | 0 | 0 | 0 |
| pulmonary sarcoidosis | non_cancer | 1 | 0 | 0 | 0 |
| ganglioneuroma | cancer | 0 | 0 | 0 | 0 |
| pulmonary embolism | non_cancer | 0 | 0 | 0 | 0 |
| nicotine dependence | non_cancer | 7 | 0 | 0 | 0 |
| vascular dementia | non_cancer | 5 | 0 | 0 | 0 |
| uterine corpus leiomyoma | cancer | 1 | 0 | 0 | 0 |
| adrenal cortex adenoma | cancer | 0 | 0 | 0 | 0 |
| duodenal ulcer | non_cancer | 4 | 0 | 0 | 0 |
| schizoaffective disorder | non_cancer | 8 | 0 | 0 | 0 |
| erectile dysfunction | non_cancer | 12 | 0 | 0 | 0 |
| nephrolithiasis | non_cancer | 1 | 0 | 0 | 0 |
| myasthenia gravis | non_cancer | 4 | 0 | 0 | 0 |
| autoimmune hepatitis | non_cancer | 1 | 0 | 0 | 0 |
| germ cell tumor | cancer | 14 | 0 | 0 | 0 |
| pituitary cancer | cancer | 0 | 0 | 0 | 0 |
| prostatitis | non_cancer | 0 | 0 | 0 | 0 |
| post-traumatic stress disorder | non_cancer | 7 | 0 | 0 | 0 |
| focal segmental glomerulosclerosis | non_cancer | 9 | 0 | 0 | 0 |
| congenital disorder of glycosylation type II | non_cancer | 0 | 0 | 0 | 0 |
| intervertebral disk degenerative disorder | non_cancer | 2 | 0 | 0 | 0 |
| pancreatic insulin-producing neuroendocrine tumor | cancer | 0 | 0 | 0 | 0 |
| MALT lymphoma | cancer | 4 | 0 | 0 | 1 |
| Graves disease | non_cancer | 3 | 0 | 2 | 2 |
| obsessive-compulsive disorder | non_cancer | 4 | 0 | 0 | 0 |
| open-angle glaucoma | non_cancer | 6 | 0 | 0 | 0 |
| myositis disease | non_cancer | 3 | 0 | 0 | 0 |
| spina bifida | non_cancer | 0 | 0 | 0 | 0 |
| peripheral arterial disease | non_cancer | 8 | 0 | 0 | 0 |
| schwannoma | cancer | 0 | 0 | 0 | 0 |
| urinary tract infection | non_cancer | 3 | 0 | 0 | 0 |
| pemphigus vulgaris | non_cancer | 1 | 0 | 0 | 0 |
| cellulitis | non_cancer | 2 | 0 | 0 | 0 |
| anaplastic large cell lymphoma | cancer | 13 | 0 | 0 | 0 |
| lupus nephritis | non_cancer | 8 | 0 | 0 | 0 |
| chondrosarcoma | cancer | 21 | 0 | 0 | 0 |
| laryngeal neoplasm | cancer | 0 | 0 | 0 | 0 |
| chronic hepatitis B virus infection | non_cancer | 8 | 0 | 0 | 0 |
| chronic hepatitis C virus infection | non_cancer | 5 | 0 | 0 | 0 |
| gout | non_cancer | 3 | 0 | 0 | 0 |
| myeloproliferative disorder | cancer | 43 | 0 | 0 | 1 |
| B-cell acute lymphoblastic leukemia | cancer | 9 | 1 | 1 | 1 |
| Hashimoto thyroiditis | non_cancer | 16 | 1 | 1 | 0 |
| hepatitis C virus infection | non_cancer | 6 | 0 | 0 | 0 |
| lymphoid leukemia | cancer | 6 | 0 | 0 | 1 |
| microphthalmia | non_cancer | 0 | 0 | 0 | 0 |
| basal cell carcinoma | cancer | 15 | 0 | 0 | 0 |
| adolescent idiopathic scoliosis | non_cancer | 0 | 0 | 0 | 0 |
| cytomegalovirus infection | non_cancer | 3 | 0 | 0 | 0 |
| neoplasm of mature B-cells | cancer | 8 | 0 | 0 | 0 |
| visceral leishmaniasis | non_cancer | 0 | 0 | 0 | 0 |
| Ewing sarcoma | cancer | 40 | 0 | 0 | 0 |
| Kaposi's sarcoma | cancer | 12 | 0 | 0 | 0 |
| renal carcinoma | cancer | 42 | 0 | 0 | 1 |
| hypertrophic cardiomyopathy | non_cancer | 13 | 0 | 1 | 0 |
| Pick disease | non_cancer | 0 | 0 | 0 | 0 |
| ankylosing spondylitis | non_cancer | 0 | 0 | 0 | 0 |
| carcinoma of esophagus | cancer | 6 | 0 | 0 | 0 |
| ovarian serous adenocarcinoma | cancer | 5 | 0 | 0 | 0 |
| HIV-1 infection | non_cancer | 3 | 0 | 0 | 0 |
| bipolar disorder | non_cancer | 21 | 0 | 0 | 0 |
| bacterial infectious disease with sepsis | non_cancer | 0 | 0 | 0 | 0 |
| skin disorder | non_cancer | 4 | 0 | 0 | 0 |
| myopathy | non_cancer | 3 | 0 | 0 | 0 |
| fetal growth restriction | non_cancer | 15 | 0 | 0 | 0 |
| systemic sclerosis | non_cancer | 19 | 0 | 0 | 0 |
| tongue neoplasm | cancer | 4 | 0 | 1 | 0 |
| diabetic retinopathy | non_cancer | 10 | 0 | 0 | 0 |
| cutaneous lupus erythematosus | non_cancer | 1 | 0 | 0 | 0 |
| Azoospermia | non_cancer | 2 | 0 | 0 | 0 |
| embryonal carcinoma | cancer | 0 | 0 | 0 | 0 |
| adrenal gland pheochromocytoma | cancer | 9 | 0 | 0 | 0 |
| aortic stenosis | non_cancer | 10 | 0 | 0 | 0 |
| Behcet disease | non_cancer | 11 | 0 | 0 | 0 |
| acute lung injury | non_cancer | 12 | 0 | 0 | 0 |
| gestational diabetes | non_cancer | 12 | 1 | 2 | 1 |
| benign neoplasm | cancer | 0 | 0 | 0 | 0 |
| T-cell acute lymphoblastic leukemia | cancer | 15 | 0 | 0 | 0 |
| non-alcoholic fatty liver | non_cancer | 24 | 0 | 0 | 0 |
| oligodendroglioma | cancer | 7 | 0 | 0 | 0 |
| lymphoma | cancer | 66 | 0 | 0 | 0 |
| adenocarcinoma | cancer | 31 | 0 | 1 | 0 |
| clear cell renal carcinoma | cancer | 15 | 0 | 0 | 0 |
| brain neoplasm | cancer | 23 | 0 | 0 | 0 |
| myalgic encephalomeyelitis/chronic fatigue syndrome | non_cancer | 20 | 0 | 0 | 0 |
| prostate carcinoma | cancer | 7 | 0 | 0 | 0 |
| adenoma | cancer | 1 | 0 | 0 | 0 |
| colorectal cancer | cancer | 403 | 1 | 7 | 1 |
| breast neoplasm | cancer | 2 | 0 | 0 | 0 |
| cardiovascular disorder | non_cancer | 48 | 0 | 0 | 0 |
| type 2 diabetes mellitus | non_cancer | 44 | 1 | 1 | 0 |
| pancreatic ductal adenocarcinoma | cancer | 52 | 0 | 1 | 2 |
| squamous cell lung carcinoma | cancer | 17 | 0 | 0 | 0 |
| renal cell carcinoma | cancer | 77 | 0 | 0 | 0 |
| myocardial infarction | non_cancer | 25 | 0 | 0 | 0 |
| renal cell adenocarcinoma | cancer | 127 | 0 | 1 | 3 |
| type 1 diabetes mellitus | non_cancer | 45 | 0 | 1 | 0 |
| hypertensive disorder | non_cancer | 34 | 0 | 0 | 0 |
| inflammatory bowel disease | non_cancer | 32 | 0 | 0 | 0 |
| pancreatic neoplasm | cancer | 274 | 1 | 4 | 1 |
| experimental autoimmune encephalomyelitis | non_cancer | 0 | 0 | 0 | 0 |
| major depressive disorder | non_cancer | 229 | 1 | 2 | 0 |
| lung carcinoma | cancer | 10 | 0 | 0 | 0 |
| heart failure | non_cancer | 30 | 0 | 0 | 0 |
| obesity disorder | non_cancer | 31 | 0 | 0 | 0 |
| colitis | non_cancer | 6 | 0 | 3 | 0 |
| hereditary disease | non_cancer | 0 | 0 | 0 | 0 |
| medulloblastoma | cancer | 58 | 0 | 0 | 1 |
| prostate adenocarcinoma | cancer | 23 | 0 | 1 | 0 |
| psoriasis | non_cancer | 9 | 0 | 0 | 0 |
| liver disorder | non_cancer | 7 | 0 | 0 | 0 |
| metabolic disease | non_cancer | 5 | 0 | 0 | 0 |
| multiple sclerosis symptom measurement | non_cancer | 27 | 0 | 0 | 0 |
| neurodegenerative disease | non_cancer | 9 | 0 | 0 | 0 |

## Leakage & statistical caveats

- Only the 148 held-out test diseases from the committed Task 3 split are evaluated; 0 parameters were fitted or tuned.
- All target-stage inputs come strictly from the committed Open Targets 21.04 snapshot.
- All RCSB PDB structures were filtered to initial_release_date <= 2021-05-05 so no post-2021 drug co-crystal can leak into Stage 2/3.
- 9 of the 10 contributing held-out diseases are cancers; raw counts are reported directly without manufacturing confidence intervals over small discrete recovery counts.
- Note on library vintage: server/data/clinicalLibrary.json is the current committed Phase 2+ library (9,409 compounds) used by TargetForge today; compounds that first reached Phase 2 between 2021 and 2026 are included in the candidate pool so the funnel's ability to rank them can be measured, making these recall numbers an upper bound on strict 2021-library recall.

## Reproducing

```bash
node benchmark/docking/scripts/end_to_end_pipeline.mjs
```
