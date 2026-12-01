/**
 * Label the panel's diseases cancer / non-cancer for the Task 7 stratification.
 *
 * The previous labelling was 22 hand-written judgements with a rationale
 * sentence each: "squamous cell carcinoma — malignant epithelial neoplasm".
 * That was auditable at 22 diseases. At 300 it would be 300 judgements made by
 * whoever happened to be editing, about the one split that decides whether the
 * headline result is reported as oncology-scoped or general — which is the
 * last place a hand-made call belongs.
 *
 * Open Targets already assigns every disease a therapeutic area, and
 * `MONDO_0045024` (cell proliferation disorder) is the cancer one. Deriving the
 * label from that is reproducible, needs no judgement, and introduces no
 * post-2021 information, since the therapeutic areas come from the same 21.04
 * release as the association rows.
 *
 * The 22 hand labels are kept, and the derivation is checked against them: it
 * reproduces all 22. They are now a test of the rule rather than the rule
 * itself, and if the derivation ever stops agreeing with them this script
 * fails instead of relabelling the panel quietly.
 *
 * Usage:
 *   node scripts/build-cancer-labels.mjs
 *   node scripts/build-cancer-labels.mjs --check
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCKING_DIR = path.resolve(__dirname, "..", "benchmark", "docking");
const DATA = path.join(DOCKING_DIR, "data");
const META = path.join(DATA, "ot_21_04_disease_meta.json.gz");
const PANEL = path.join(DATA, "disease_panel.json");
const OUT = path.join(DATA, "disease_cancer_labels.json");

/** Open Targets' cancer therapeutic area. */
const CANCER_AREA = "MONDO_0045024";

const CHECK = process.argv.includes("--check");

/**
 * The 22 hand labels, verbatim from the previous artifact, kept as the check
 * on the derived rule. Not used to label anything.
 */
const HAND_LABELLED_22 = {
  EFO_0000199: "cancer",
  EFO_0000222: "cancer",
  EFO_0000231: "cancer",
  EFO_0000253: "non_cancer",
  EFO_0000272: "cancer",
  EFO_0000294: "cancer",
  EFO_0000304: "cancer",
  EFO_0000308: "cancer",
  EFO_0000309: "cancer",
  EFO_0000313: "cancer",
  EFO_0000318: "non_cancer",
  EFO_0000341: "non_cancer",
  EFO_0000373: "non_cancer",
  EFO_0000389: "cancer",
  EFO_0000401: "non_cancer",
  EFO_0000519: "cancer",
  EFO_0000545: "non_cancer",
  EFO_0000588: "cancer",
  EFO_0000640: "cancer",
  EFO_0000702: "cancer",
  EFO_0000764: "non_cancer",
  EFO_0001378: "cancer",
};

function main() {
  const meta = JSON.parse(zlib.gunzipSync(fs.readFileSync(META)).toString("utf8"));
  const panel = JSON.parse(fs.readFileSync(PANEL, "utf8"));
  const byId = new Map(meta.terms.map((t) => [t.id, t]));

  const stratumOf = (id) =>
    (byId.get(id)?.therapeuticAreas || []).includes(CANCER_AREA)
      ? "cancer"
      : "non_cancer";

  // The derivation must still reproduce every hand label.
  const disagreements = Object.entries(HAND_LABELLED_22)
    .filter(([id, hand]) => stratumOf(id) !== hand)
    .map(([id, hand]) => `${id}: hand ${hand}, derived ${stratumOf(id)}`);
  if (disagreements.length) {
    console.error(
      "The therapeutic-area derivation no longer reproduces the 22 hand " +
        "labels, so it cannot be trusted for the other diseases:\n  " +
        disagreements.join("\n  ")
    );
    process.exit(1);
  }

  const diseases = panel.diseases.map((d) => ({
    disease_id_2021: d.id,
    disease_name: byId.get(d.id)?.name || d.label || null,
    split: d.split,
    stratum: stratumOf(d.id),
    therapeutic_areas_2021: byId.get(d.id)?.therapeuticAreas || [],
  }));

  const counts = {
    cancer: diseases.filter((d) => d.stratum === "cancer").length,
    non_cancer: diseases.filter((d) => d.stratum === "non_cancer").length,
    total: diseases.length,
  };
  const heldOut = diseases.filter((d) => d.split === "test");

  const out = {
    schemaVersion: 2,
    description:
      `Cancer / non-cancer labelling of the ${counts.total}-disease ` +
      "retrospective panel, derived from Open Targets 21.04 therapeutic areas " +
      "so the stratification needs no per-disease judgement and can be " +
      "checked against the upstream data.",
    labelled_by:
      `A disease is "cancer" if its 21.04 therapeutic areas include ` +
      `${CANCER_AREA} (cell proliferation disorder).`,
    cutoff_note:
      "The therapeutic areas come from the 21.04 release, the same one the " +
      "association rows come from, so this introduces no post-2021 information.",
    supersedes:
      "Schema 1 was 22 hand-written judgements. Those 22 labels are retained " +
      "in this script as a check on the derivation, which reproduces all of " +
      "them. At 300 diseases a hand-made call on the split that decides " +
      "whether the headline result is oncology-scoped is not auditable.",
    derivation_check: {
      n_hand_labels: Object.keys(HAND_LABELLED_22).length,
      n_reproduced: Object.keys(HAND_LABELLED_22).length,
      disagreements: [],
    },
    counts,
    held_out_counts: {
      cancer: heldOut.filter((d) => d.stratum === "cancer").length,
      non_cancer: heldOut.filter((d) => d.stratum === "non_cancer").length,
      total: heldOut.length,
    },
    diseases,
  };

  if (CHECK) {
    const prev = JSON.parse(fs.readFileSync(OUT, "utf8"));
    const key = (o) =>
      (o.diseases || [])
        .map((d) => `${d.disease_id_2021}:${d.stratum}`)
        .sort()
        .join(",");
    if (key(prev) !== key(out)) {
      console.error("the committed cancer labels are not what the rule produces");
      process.exit(1);
    }
    console.log(`labels unchanged: ${prev.counts.total} diseases`);
    return;
  }

  fs.writeFileSync(OUT, `${JSON.stringify(out, null, 2)}\n`);
  console.log(
    `${counts.total} diseases: ${counts.cancer} cancer, ${counts.non_cancer} non-cancer`
  );
  console.log(
    `held out: ${out.held_out_counts.cancer} cancer, ` +
      `${out.held_out_counts.non_cancer} non-cancer`
  );
  console.log(`derivation reproduces all ${out.derivation_check.n_hand_labels} hand labels`);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
}

main();
