# Task 21 — The Fragments Library

Snapshot generated 2026-12-23T10:15:05.707Z by `scripts/build-fragment-library.mjs`.

## What shipped

**8,323 fragments** — tier A 4,323 PDB-observed components, tier B 4,000 ChEMBL Rule-of-Three compliant molecules. 20,548 candidates scanned, 12,225 rejected.

Registered as `fragments` in `server/compoundLibraries.js`, loaded once from the committed snapshot with no request-time API call, exactly like the clinical library.

## Selection — Rule of Three, not Rule of Five

| threshold | value |
|---|---:|
| MW | ≤ 300 |
| cLogP | ≤ 3 |
| HBD | ≤ 3 |
| HBA | ≤ 3 |
| Rotatable bonds | ≤ 3 |
| TPSA | ≤ 60 |
| Minimum heavy atoms | ≥ 6 |
| Minimum MW | ≥ 90 |

Lipinski and Veber are not applied as a selection filter. Every fragment passes Ro5 trivially because it is small, so the filter discriminates nothing and reporting a pass would be reporting noise.

**The rejection counts show Ro3 earning its place.** Ro3 thresholds removed 10,389 of the PDB components — the majority of all tier A rejections. A filter that removes most of what it sees is discriminating; Ro5 over the same set would have removed almost nothing, since every fragment-sized molecule passes it.

## Tier A — PDB-observed fragments

Fragment-sized non-polymer components from the RCSB Chemical Component Dictionary, which is built from deposited structures, so each has been modelled bound to a macromolecule.

15,795 fragment-sized non-polymer components enumerated, 15,795 records fetched, **4,323 kept**.

### Rejection breakdown

| rule | removed |
|---|---:|
| `ro3:hba` | 4,230 |
| `ro3:clogp` | 2,039 |
| `ro3:tpsa` | 1,538 |
| `ro3:rotatable` | 1,353 |
| `ro3:hbd` | 1,229 |
| `non_organic_element` | 443 |
| `too_few_heavy_atoms` | 163 |
| `pains` | 122 |
| `below_min_mw` | 91 |
| `additive:precipitant_salt` | 81 |
| `no_carbon` | 51 |
| `additive:cryoprotectant` | 28 |
| `additive:buffer` | 28 |
| `additive:detergent` | 17 |
| `additive:polymer_fragment_or_artefact` | 16 |
| `additive:cofactor_or_metabolite` | 14 |
| `unparseable` | 13 |
| `additive:reducing_agent_modifier` | 8 |
| `additive:amino_acid_or_nucleotide_monomer` | 6 |
| `duplicate_structure` | 2 |

### The additive exclusions, by category

PDB chemical components that are crystallographic additives rather than fragment hits. A non-polymer component bound in a structure is only evidence of fragment binding if it was there to bind: cryoprotectants, buffers, precipitants, solvents and counter-ions appear in thousands of entries because they were in the drop, not because they recognise the protein. Excluding them is the single largest determinant of whether a PDB-derived fragment set means anything.

| category | components removed |
|---|---:|
| precipitant_salt | 81 |
| cryoprotectant | 28 |
| buffer | 28 |
| detergent | 17 |
| polymer_fragment_or_artefact | 16 |
| cofactor_or_metabolite | 14 |
| reducing_agent_modifier | 8 |
| amino_acid_or_nucleotide_monomer | 6 |

The list carries 9 categories covering 416 component ids, held in `server/data/fragments/pdb-additive-exclusions.json` so the rules can be audited without reading the builder. 1 category removed nothing in this build (sugar_glycan) — those components either fall outside the weight range or were already removed by an earlier rule.

**This is the part to be sceptical about.** Observed bound is not the same as a validated fragment hit. Occupancy, resolution and refinement quality are not checked here, and a component can be modelled into weak density. The additive exclusions remove the systematic false positives; they do not certify the remainder.

## Tier B — ChEMBL Rule-of-Three

ChEMBL small molecules passing the same Ro3 thresholds. 4,753 scanned, **4,000 kept**.

| rule | removed |
|---|---:|
| `duplicate_structure` | 280 |
| `multi_component` | 218 |
| `pains` | 118 |
| `too_few_heavy_atoms` | 83 |
| `below_min_mw` | 54 |

Ro3 compliance is a property filter, not evidence of binding. Tier B compounds are screening matter with no observed complex behind them.

## Pipeline stages made library-aware

| stage | drug libraries | fragments |
|---|---|---|
| pre-scoring filter (`prefilterApprovedDrug`) | Lipinski–Veber, excluded at ≥5/6 failures | Rule-of-Three compliance |
| ranking (`assembleResult`) | raw screening score | score per heavy atom |
| results table | score, similarity | adds score/heavy-atom and heavy-atom count |
| interface copy | similarity evidence | adds Ro3 rationale, ranking caveat, validation gap |

The filter change is the one that matters. The hard exclusion in `repurposingScreen.js` would have admitted every fragment while reporting a Lipinski–Veber pass, which is noise presented as a quality signal. Fragments are now gated on Ro3 and the rejection reason names the failing property and says why Lipinski is not being used.

## What did NOT work

### Ligand efficiency could not be computed

The brief asks for ranking by ligand efficiency using the existing helper, which is ΔG divided by heavy-atom count. **The library screen produces no ΔG and no affinity estimate** — it produces a 0–100 heuristic score. `ligandEfficiency()` in `server/evolution/evolutionDocking.js` is correct and still used wherever a docking ΔG exists, but there is no ΔG in this pipeline stage to feed it.

Dividing a heuristic score by heavy atoms and calling the result ligand efficiency would put a thermodynamic name on a number containing no thermodynamics. What ships instead is **score per heavy atom**, which solves the problem LE was asked to solve — a fragment no longer loses purely for having fewer atoms — and is labelled as what it is everywhere it appears. Real LE for fragments needs the docking path, not this one.

### The similarity degradation is real in direction and not demonstrated

Does Morgan radius-2 2048-bit Tanimoto rank fragment-sized compounds as well as it ranks drug-sized ones? The fragment library ships behind this ranker, so the answer determines whether the similarity signal is usable there.

Measured on the Task 16 panel restricted to compounds ≤300 Da, across 19 targets with enough fragment-sized actives and decoys: **0.6271** ROC-AUC on the fragment subset against **0.6727** on the full test set — a paired difference of **-0.0455** [-0.1006, +0.0029], p 0.0645, worse on 12 of 19 targets.

**No degradation demonstrated: the interval spans zero. The point estimate and the sparsity figures are still reported, and the panel is small.**

| | median on-bits | mean |
|---|---:|---:|
| fragment-sized | 34 | 33.6 |
| drug-sized | 53 | 54.2 |

The sparsity is confirmed — fragments set about two thirds the bits drug-sized molecules do — but the predicted **compression of similarity values barely appears**: median similarity 0.1587 for fragment-sized compounds against 0.1667 for drug-sized ones. The textbook objection to similarity search on fragments is directionally right here and weaker than it is usually stated.

**What was done about it:** the signal was neither gated off nor shipped silently. Similarity is still shown, because the measurement does not justify discarding it, but it is **not the ranking signal** for this library — score per heavy atom is — and the interface states the measurement, including that the degradation is not demonstrated and that the panel is small.

### Categories that removed nothing

sugar_glycan removed no components in this build. They are kept in the list rather than deleted: a category that fires zero times on one snapshot may fire on the next, and removing it would quietly narrow the rule.

## Limitation — this scope is not validated

The 2021-2026 retrospective in benchmark/docking validates TARGET ranking. It says nothing about fragment selection, and no fragment-specific validation exists in this repository. Figures quoted for compound ranking elsewhere were measured on drug-sized molecules.

Stated plainly: the retrospective in `benchmark/docking` validates **target ranking**. Adding this library extends the pipeline into fragment-based discovery, where this repository has measured nothing. The compound-ranking figures quoted elsewhere — group fusion at 0.9411 ROC-AUC on the clinical library, for instance — were measured on drug-sized molecules and do not transfer to fragments by assumption. Task 20 is the only fragment-specific measurement here, and it covers the similarity signal alone, not whether any of this finds useful fragment hits.

## Reproducing

```
node scripts/build-fragment-library.mjs
node benchmark/docking/scripts/task20_fragment_similarity.mjs
node scripts/build-screen-assets.mjs
```
