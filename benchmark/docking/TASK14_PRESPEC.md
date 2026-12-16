# Task 14 — pre-registration

**Written and committed before any datasource data was fetched.** The point of
writing it down first is that the result means the same thing whichever way it
lands. Nothing below may be edited after the run; corrections go in the results
document with the reason.

## The question

`baseline_genetic_only` — the Open Targets 21.04 `genetic_association` datatype
score used directly as a ranking — scores held-out ROC-AUC **0.485** on cohort
2 and **0.499** on cohort 1. That is chance.

It is a single feature, so no algorithm changes it: every monotone transform
leaves ROC-AUC identical to four decimals, and the sign-flip gives 0.515. The
diagnosis is coverage, not modelling. On the 151 training diseases the feature
is **zero for 92.3% of cohort-2 rows** (19,133 nonzero of 246,906), and
positives are *less* likely to carry it than rows generally (5.6% against
7.7%), with a median nonzero value of 0.010.

`genetic_association` is an aggregate over datasources of very different power.
The question is whether a single datasource predicts where the blend does not.

## What will be tested

Datasources are named here, in advance, and the list is not extended after
seeing results. From `21.04/output/etl/json/associationByDatasourceDirect`,
the genetic-evidence datasources:

- `ot_genetics_portal`
- `eva`
- `eva_somatic`
- `gene_burden`
- `genomics_england`
- `gene2phenotype`
- `clingen`
- `orphanet`
- `uniprot_literature`
- `uniprot_variants`

Two features per datasource: `datasourceHarmonicScore`, and
`log1p(datasourceEvidenceCount)`. Plus, as declared comparators and not as
candidates, the aggregate `genetic_association`, and the union of the above
taken as a maximum and as a sum.

Any datasource in the list that turns out to be absent from 21.04 is reported
as absent rather than quietly dropped.

## Cohort, label and split

Unchanged from Task 3, so the figures are comparable: cohort 2 (targets with
`drugCount_2021 == 0`), label `acquired_global_from_zero`, the committed
151/148 disease split. Predictors read only from 21.04; outcomes only from
26.09.

## Selection and evaluation

1. Every candidate is ranked on the **151 training diseases only**.
2. **One** candidate is carried forward: the best on training.
3. The 148 held-out diseases are scored **exactly once**, after that choice.
4. There is no second held-out evaluation, no re-selection after seeing it.

## What counts as a result

**To report that a genetic datasource predicts progression**, the selected
feature must reach held-out ROC-AUC **≥ 0.60** AND beat the aggregate's 0.485
with a disease-clustered paired interval excluding zero. Both conditions, not
either.

**To report that it improves the shipped model**, M1 + that feature must beat
M1 on the held-out diseases with a disease-clustered interval excluding zero.
This is a separate, second question and gets its own single evaluation. A
feature can pass the first bar and fail this one.

**0.65 is not a target.** It was the figure asked for, and nothing here is
tuned towards it. A feature landing at 0.58 is reported as 0.58.

## Stopping rule

If no candidate clears 0.55 on the training diseases, the run stops there and
reports a negative result. No further datasources, no interaction terms, no
re-partitioning of the cohort, no per-disease subsetting to find a stratum
where the number looks better.

Per-disease AUCs will be reported as a distribution, never as a selection
menu: on this panel a typical disease carries a handful of positives, and 2 of
149 training diseases already reach 0.65 on the useless aggregate feature by
noise alone.

## Expected outcome, stated in advance

Roughly one in four that any datasource beats 0.60. The coverage measurement
above is the reason for the pessimism: a feature absent from 92% of rows has
little room to rank them, and `eva`/`genomics_england` are rare-disease
sources whose diseases are largely not in this panel. Writing the expectation
down is not a prediction to be defended — it is here so that a negative result
cannot later be presented as a surprise, and a positive one cannot be
presented as having been obvious.
