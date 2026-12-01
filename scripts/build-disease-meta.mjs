/**
 * Build a committed index of what each Open Targets 21.04 disease term
 * actually is: its name, its therapeutic areas, and its ontology ancestors.
 *
 * Why this is needed. The association table that the panel is drawn from
 * contains measurement traits alongside diseases - "basophil count", "age at
 * menarche", "fat body mass", "age at onset". They are legitimate Open Targets
 * entities with thousands of genetic associations each, so a draw by
 * association count picks them up readily. But the retrospective label is
 * "did a target acquire a clinical-stage drug for this disease by 2026", and
 * no drug is ever indicated for a person's age at menarche. Every one of those
 * terms came back with zero acquisitions, by construction rather than by
 * measurement, and they entered the training set as all-negative clusters that
 * shift the class balance the models are fitted against.
 *
 * Open Targets already draws the line: a trait's only therapeutic area is
 * `measurement`, `phenotype` or `biological process`, while a disease carries
 * at least one disease area such as `OTAR_0000006` or `MONDO_0045024`. So the
 * classification is read out of the upstream data rather than invented from a
 * list of names, and `scripts/select-disease-panel.mjs` applies it.
 *
 * 16 files, about 31 MB, 18,497 terms.
 *
 * Usage:
 *   node scripts/build-disease-meta.mjs
 *   node scripts/build-disease-meta.mjs --check
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DOCKING_DIR = path.resolve(__dirname, "..", "benchmark", "docking");
const OUT = path.join(DOCKING_DIR, "data", "ot_21_04_disease_meta.json.gz");

const BASE =
  "https://ftp.ebi.ac.uk/pub/databases/opentargets/platform/21.04/output/etl/json/diseases";

const CHECK = process.argv.includes("--check");

async function main() {
  const dirHtml = await (await fetch(`${BASE}/`)).text();
  const files = [
    ...new Set(
      [...dirHtml.matchAll(/part-\d{5}-[a-z0-9-]+-c000\.json/g)].map((m) => m[0])
    ),
  ].sort();
  console.log(`reading ${files.length} disease-table partitions`);

  const terms = [];
  for (const f of files) {
    const txt = await (await fetch(`${BASE}/${f}`)).text();
    for (const line of txt.split("\n")) {
      if (!line.trim()) continue;
      let d;
      try {
        d = JSON.parse(line);
      } catch {
        continue;
      }
      if (!d.id) continue;
      terms.push({
        id: d.id,
        name: d.name || null,
        therapeuticAreas: d.therapeuticAreas || [],
        ancestors: d.ancestors || [],
      });
    }
    process.stdout.write(`  ${terms.length} terms\r`);
  }
  terms.sort((a, b) => a.id.localeCompare(b.id));

  const out = {
    source: BASE,
    release: "21.04",
    generated_at: new Date().toISOString(),
    n_terms: terms.length,
    terms,
  };

  const buf = zlib.gzipSync(Buffer.from(`${JSON.stringify(out)}\n`), { level: 9 });

  if (CHECK) {
    if (!fs.existsSync(OUT)) {
      console.error(`\n${path.basename(OUT)} is missing`);
      process.exit(1);
    }
    const prev = JSON.parse(zlib.gunzipSync(fs.readFileSync(OUT)).toString("utf8"));
    const key = (o) =>
      o.terms
        .map((t) => `${t.id}|${t.therapeuticAreas.join(",")}`)
        .join("\n");
    if (key(prev) !== key(out)) {
      console.error("\nthe committed disease metadata no longer matches upstream");
      process.exit(1);
    }
    console.log(`\nunchanged: ${prev.n_terms} terms`);
    return;
  }

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, buf);
  console.log(`\n${terms.length} terms, ${(buf.length / 1024).toFixed(0)} KB`);
  console.log(`Wrote ${path.relative(process.cwd(), OUT)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
