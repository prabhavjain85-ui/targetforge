# Task 20 — Similarity Degradation on Fragments

Generated 2026-12-23T10:06:56.951Z by `benchmark/docking/scripts/task20_fragment_similarity.mjs`.

## Question

Does Morgan radius-2 2048-bit Tanimoto rank fragment-sized compounds as well as it ranks drug-sized ones? The fragment library ships behind this ranker, so the answer determines whether the similarity signal is usable there.

## Result

Across 19 targets with enough fragment-sized compounds: **0.6727** ROC-AUC on the full test set against **0.6271** on the fragment-sized subset, a paired difference of **-0.0455** [-0.1006, +0.0029], worse on 12 of 19 targets.

**No degradation demonstrated: the interval spans zero. The point estimate and the sparsity figures are still reported, and the panel is small.**

## Why — fingerprint sparsity

The mechanism behind any degradation. Tanimoto divides shared bits by the union, so a molecule that sets few bits is bounded low against a larger reference however appropriate the chemistry.

| | n | p25 | median | p75 | mean |
|---|---:|---:|---:|---:|---:|
| fragment-sized on-bits | 785 | 30 | **34** | 38 | 33.6 |
| drug-sized on-bits | 3051 | 45 | **53** | 62 | 54.2 |

Similarity values compress as expected: fragment-sized compounds have a median similarity of 0.1587 (p75 0.1905) against 0.1667 (p75 0.2000) for drug-sized ones.

## Per target

| target | fragment actives / decoys | full ROC-AUC | fragment ROC-AUC | Δ |
|---|---:|---:|---:|---:|
| EGFR | 5 / 15 | 0.7053 | 0.3400 | -0.3653 |
| SLC6A4 | 6 / 15 | 0.6328 | 0.4222 | -0.2106 |
| PIM2 | 5 / 16 | 0.4772 | 0.3000 | -0.1772 |
| ACHE | 9 / 26 | 0.5461 | 0.3974 | -0.1487 |
| PTGS2 | 6 / 18 | 0.8665 | 0.7361 | -0.1304 |
| DRD2 | 8 / 22 | 0.5534 | 0.4858 | -0.0676 |
| DRD3 | 7 / 18 | 0.6322 | 0.5794 | -0.0528 |
| MPRO | 9 / 23 | 0.2617 | 0.2319 | -0.0298 |
| GSK3B | 6 / 22 | 0.6569 | 0.6288 | -0.0281 |
| CA12 | 5 / 18 | 0.9583 | 0.9333 | -0.0250 |
| HTR2C | 10 / 30 | 0.3900 | 0.3767 | -0.0133 |
| HTR2A | 9 / 23 | 0.6534 | 0.6449 | -0.0085 |
| CA2 | 7 / 25 | 0.9069 | 0.9257 | +0.0188 |
| PARP1 | 10 / 33 | 0.8691 | 0.9015 | +0.0324 |
| GRM5 | 11 / 29 | 0.7878 | 0.8213 | +0.0336 |
| CYP19A1 | 8 / 23 | 0.4498 | 0.5054 | +0.0556 |
| CA9 | 6 / 17 | 0.9308 | 0.9902 | +0.0594 |
| ESR1 | 7 / 22 | 0.8460 | 0.9091 | +0.0631 |
| MAOB | 10 / 34 | 0.6563 | 0.7853 | +0.1290 |

## What this does not establish

Restricting to fragment-sized compounds also shrinks the test set, and a smaller set gives a noisier per-target AUC. Some of the spread below is that rather than fragment chemistry, which is why the paired difference and its interval are reported rather than the two means alone.

## Reproducing

```
node benchmark/docking/scripts/task20_fragment_similarity.mjs
```
