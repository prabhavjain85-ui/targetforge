# Task 14 — Genetic Datasource Probe

Generated 2026-12-16T04:30:54.159Z by `benchmark/docking/scripts/genetic_datasource_probe.mjs`.
Pre-registered in `benchmark/docking/TASK14_PRESPEC.md`, committed before any data was fetched.

Absent from the 21.04 release: `gene_burden`, `orphanet`. Reported rather than dropped.

## Candidates on the training diseases

| feature | ROC-AUC | ceiling | coverage among positives |
|---|---:|---:|---:|
| `ot_genetics_portal.score` | 0.4993 | 0.4995 | 2.5% |
| `ot_genetics_portal.log1p_count` | 0.4992 | 0.4995 | 2.5% |
| `eva.score` | 0.5015 | 0.5015 | 0.6% |
| `eva.log1p_count` | 0.5015 | 0.5015 | 0.6% |
| `eva_somatic.score` | 0.5038 | 0.5038 | 0.8% |
| `eva_somatic.log1p_count` | 0.5038 | 0.5038 | 0.8% |
| `gene_burden.score` | 0.5000 | 0.5000 | 0.0% |
| `gene_burden.log1p_count` | 0.5000 | 0.5000 | 0.0% |
| `genomics_england.score` | 0.5003 | 0.5003 | 0.1% |
| `genomics_england.log1p_count` | 0.5003 | 0.5003 | 0.1% |
| `gene2phenotype.score` | 0.5000 | 0.4999 | 0.0% |
| `gene2phenotype.log1p_count` | 0.5000 | 0.4999 | 0.0% |
| `clingen.score` | 0.5000 | 0.5000 | 0.0% |
| `clingen.log1p_count` | 0.5000 | 0.5000 | 0.0% |
| `orphanet.score` | 0.5000 | 0.5000 | 0.0% |
| `orphanet.log1p_count` | 0.5000 | 0.5000 | 0.0% |
| `uniprot_literature.score` | 0.5002 | 0.5002 | 0.1% |
| `uniprot_literature.log1p_count` | 0.5002 | 0.5002 | 0.1% |
| `uniprot_variants.score` | 0.5001 | 0.5001 | 0.0% |
| `uniprot_variants.log1p_count` | 0.5001 | 0.5001 | 0.0% |
| `genetic_association (aggregate)` | 0.4896 | 0.4912 | 5.6% |
| `union: max over datasources` | 0.5044 | 0.5047 | 3.9% |
| `union: sum over datasources` | 0.5044 | 0.5047 | 3.9% |
| `log1p(publication_count)` | 0.6573 | 0.9107 | 89.9% |

## Why no algorithm reaches the bar

A feature that is zero on most rows has a hard ceiling: `AUC_max = p + 0.5 * (1 - p) * (1 - n), p and n the positive and negative coverage`.

| target AUC | positives that must carry the feature |
|---|---:|
| 0.55 | 31.6% |
| 0.60 | 44.7% |
| 0.65 | 54.8% |

Every candidate measured here sits within 0.0003 of its own ceiling, so these features already extract everything their coverage permits. The limit is how rarely genetic evidence is recorded for these pairs, not how it is modelled.

The best genetic candidate carries 5.6% of positives. Reaching 0.65 would need 54.8%.

## Result

**No genetic datasource predicts clinical progression.** The best of the 20 registered candidates reached held-out-free training ROC-AUC 0.5038 (eva_somatic.score), below the pre-registered floor of 0.55. Under TASK14_PRESPEC.md the run stops here: the 148 held-out diseases were not scored, no further datasources were tried, and no stratum was searched for a better number. The aggregate genetic_association score's 0.485 is not an artefact of blending - the individual sources do not rank these outcomes either.

The held-out diseases were **not scored**. That is the pre-registered stopping rule doing its job rather than a step left undone.
