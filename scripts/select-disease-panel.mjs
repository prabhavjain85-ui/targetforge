/**
 * Write the retrospective validation panel as a committed artifact, instead of
 * a list typed into the validation script.
 *
 * The rule itself lives in `server/benchmark/diseasePanelSelection.js`, which
 * has no file or network access so that `src/diseasePanel.test.js` can run it
 * and check the committed artifact against it. This file is the wrapper: read
 * the index, apply the rule, write the result.
 *
 * Usage:
 *   node scripts/select-disease-panel.mjs            # write the artifact
 *   node scripts/select-disease-panel.mjs --target 300
 *   node scripts/select-disease-panel.mjs --check    # fail if it would change
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

import { selectPanel } from "../server/benchmark/diseasePanelSelection.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCKING_DIR = path.resolve(__dirname, "..", "benchmark", "docking");
const INDEX = path.join(DOCKING_DIR, "data", "ot_21_04_disease_index.json.gz");
const META = path.join(DOCKING_DIR, "data", "ot_21_04_disease_meta.json.gz");
const OUT = path.join(DOCKING_DIR, "data", "disease_panel.json");

const flag = (name, dflt = null) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? dflt : process.argv[i + 1];
};
const TARGET_SIZE = Number(flag("--target", "300"));
const CHECK = process.argv.includes("--check");

const readGz = (p) => JSON.parse(zlib.gunzipSync(fs.readFileSync(p)).toString("utf8"));

function main() {
  const index = readGz(INDEX);
  const meta = readGz(META);
  const panel = {
    ...selectPanel(index, TARGET_SIZE, meta),
    meta_source: path.basename(META),
    meta_generated_at: meta.generated_at,
    index_source: path.basename(INDEX),
    generated_at: new Date().toISOString(),
  };

  const key = (p) =>
    p.diseases
      .map((d) => `${d.id}:${d.split}`)
      .sort()
      .join(",");

  if (CHECK) {
    if (!fs.existsSync(OUT)) {
      console.error(`${path.basename(OUT)} is missing; run without --check`);
      process.exit(1);
    }
    const prev = JSON.parse(fs.readFileSync(OUT, "utf8"));
    if (key(prev) !== key(panel)) {
      console.error(
        "The committed panel is not what this rule produces. Either the rule " +
          "or the index changed; both invalidate every published figure, so " +
          "the snapshot and every task have to be rebuilt."
      );
      process.exit(1);
    }
    console.log(`panel unchanged: ${prev.n_diseases} diseases`);
    return;
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, `${JSON.stringify(panel, null, 2)}\n`);
  console.log(
    `${panel.n_diseases} diseases (${panel.n_train} train / ${panel.n_test} test) ` +
      `drawn from a frame of ${panel.n_candidates_in_frame}`
  );
  const parts = new Set(panel.diseases.map((d) => d.part).filter(Boolean));
  console.log(
    `${panel.n_traits_excluded_from_frame} measurement traits excluded from the frame`
  );
  console.log(`spanning ${parts.size} partitions`);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
}

main();
