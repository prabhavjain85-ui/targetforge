# Task 22 — Fragment Retrospective

Generated 2026-12-23T11:22:13.549Z by `benchmark/docking/scripts/task22_fragment_retrospective.mjs`.

## The gap this closes

Does the shipped pipeline rank fragments that were later crystallised with a target above fragments it has no evidence for? This is the fragment-specific validation the library shipped without.

8 targets with at least 3 library fragments crystallised after 2021-01-01, 107 positives in total, ranked against a library of 8,323.

## Against tier A only — the figure that isolates fragment recovery

| ranker | ROC-AUC | median | EF@1% | Δ vs random | p |
|---|---:|---:|---:|---|---:|
| similarity to co-crystal ligand | **0.5175** | 0.5308 | 1.1 | -0.0290 [-0.1939, +0.1314] | 0.7407 |
| group fusion similarity | **0.6055** | 0.6451 | 16.4 | +0.0590 [-0.1289, +0.2435] | 0.5448 |
| heuristic score | **0.5223** | 0.5506 | 1.1 | -0.0242 [-0.1730, +0.0904] | 0.7955 |
| score per heavy atom (shipped ranking) | **0.5217** | 0.5168 | 2.8 | -0.0248 [-0.1645, +0.1183] | 0.7112 |
| random (control) | **0.5465** | 0.5453 | 2.1 | — | — |

## Against the whole library — confounded, reported for completeness

| ranker | ROC-AUC | median | EF@1% | Δ vs random | p |
|---|---:|---:|---:|---|---:|
| similarity to co-crystal ligand | **0.5146** | 0.4640 | 1.1 | -0.0319 [-0.2004, +0.1336] | 0.7246 |
| group fusion similarity | **0.6151** | 0.5788 | 16.4 | +0.0686 [-0.1180, +0.2495] | 0.4762 |
| heuristic score | **0.4790** | 0.5089 | 0.9 | -0.0675 [-0.2150, +0.0463] | 0.3413 |
| score per heavy atom (shipped ranking) | **0.6087** | 0.6227 | 5.4 | +0.0622 [-0.0686, +0.1937] | 0.3320 |
| random (control) | **0.5465** | 0.5450 | 2.1 | — | — |

## How positives were defined

**Positives:** library fragments observed bound to the target in PDB entries released on or after 2021-01-01

**Negatives:** reported twice: against the whole library, and against tier A only. Positives are all tier A by construction, so the whole-library figure rewards any signal that merely separates PDB-derived from ChEMBL-derived chemistry. The tier-A-only figure is the one that isolates fragment recovery.

**Hold-out:** by date, not by a split of our choosing. The staged structures are pre-2021 by construction, so a target's own co-crystal reference can never be one of its positives.

**What a positive is not:** Observed bound is not progressed to a lead. This measures ranking of fragments someone later crystallised, not whether those fragments became anything.

**Reference caveat:** Group fusion references include pack actives from ChEMBL, which carry no deposition date, so they are not date-filtered. The co-crystal reference is.

## Per target

| target | post-cutoff entries | positives | fusion (tier A) | shipped ranking (tier A) |
|---|---:|---:|---:|---:|
| ADORA2A | 135 | 38 | 0.5340 | 0.5168 |
| CDK2 | 109 | 30 | 0.4547 | 0.8007 |
| PDE10A | 263 | 11 | 0.7391 | 0.3396 |
| CA2 | 322 | 7 | 0.7535 | 0.7423 |
| EGFR | 180 | 6 | 0.9932 | 0.3590 |
| HDAC2 | 36 | 5 | 0.4644 | 0.4599 |
| HTR2A | 44 | 5 | 0.6451 | 0.2144 |
| ACHE | 31 | 5 | 0.2603 | 0.7408 |

## 52 targets skipped

- 50 — N library fragments observed post-N-N-N across N entries, need N
- 2 — no reviewed human UniProt accession (viral or non-human target)

## Reproducing

```
node benchmark/docking/scripts/task22_fragment_retrospective.mjs
```
