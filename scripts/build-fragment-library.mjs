#!/usr/bin/env node
/**
 * Build the FRAGMENTS compound library.
 *
 *   node scripts/build-fragment-library.mjs
 *
 * Writes server/data/fragmentLibrary.json. Nothing is fetched at request time;
 * the app only ever reads the committed snapshot, so a screen cannot change
 * because someone else's database changed.
 *
 * TWO TIERS
 *
 * Tier A - PDB-observed fragments. Fragment-sized non-polymer components from
 * the RCSB Chemical Component Dictionary, which is built from deposited
 * structures, so every entry has been modelled bound to a macromolecule
 * somewhere. That is the closest thing to ground truth for fragment binding.
 *
 * Tier B - ChEMBL Rule-of-Three compliant small molecules, fetched the same way
 * clinicalLibrary.json is, for consistency and licensing parity.
 *
 * THE EXCLUSION PROBLEM IS THE WHOLE PROBLEM FOR TIER A
 *
 * Most fragment-sized things bound in the PDB are not fragment hits. Glycerol,
 * ethylene glycol and PEG oligomers appear in a large share of entries because
 * they were in the cryoprotectant, not because they recognise anything. Shipping
 * them as "proven binders" would be the single worst thing this library could
 * do. The exclusion rules live in
 * server/data/fragments/pdb-additive-exclusions.json so they can be audited,
 * and every rule reports how many components it removed.
 *
 * SELECTION - Rule of Three (Congreve et al. 2003), not Rule of Five
 *   MW <= 300, cLogP <= 3, HBD <= 3, HBA <= 3, rotatable <= 3, TPSA <= 60
 * Ro5 is not a fragment filter: every fragment passes it trivially because it
 * is small, so the filter discriminates nothing. Thresholds are recorded in the
 * snapshot's `selection` field.
 */
import { writeFileSync, mkdirSync, readFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

import { getRDKit } from "../server/rdkitLoader.js";
import { computeRdkitDescriptors } from "../benchmark/docking/scripts/evaluate_rankers.mjs";
import { checkPainsFast } from "../server/painsCheck.js";

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = join(__dirname, "../server/data/fragmentLibrary.json");
const EXCLUSIONS_PATH = join(
  __dirname,
  "../server/data/fragments/pdb-additive-exclusions.json"
);

const RCSB_SEARCH = "https://search.rcsb.org/rcsbsearch/v2/query";
const RCSB_GRAPHQL = "https://data.rcsb.org/graphql";
const CHEMBL_API = "https://www.ebi.ac.uk/chembl/api/data/molecule.json";

/** Rule of Three. */
const RO3 = {
  maxMolecularWeight: 300,
  maxClogP: 3,
  maxHBondDonors: 3,
  maxHBondAcceptors: 3,
  maxRotatableBonds: 3,
  maxTPSA: 60,
};

/** Fragments below this are single functional groups, not screening matter. */
const MIN_HEAVY_ATOMS = 6;
const MIN_MW = 90;

const GRAPHQL_BATCH = 150;
const CHEMBL_PAGE = 1000;
const CHEMBL_TARGET_COUNT = 4000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** curl, not global fetch: long sequential runs have crashed undici here. */
async function post(url, body) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const bodyFile = join(
        tmpdir(),
        `tf-post-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.json`
      );
      writeFileSync(bodyFile, JSON.stringify(body));
      let stdout;
      try {
        ({ stdout } = await execFileAsync(
          "curl",
          [
            "-sS", "--max-time", "120",
            "-X", "POST", url,
            "-H", "Content-Type: application/json",
            "-H", "Accept: application/json",
            "--data-binary", `@${bodyFile}`,
            "-w", "\n%{http_code}",
          ],
          { maxBuffer: 256 * 1024 * 1024, timeout: 140000 }
        ));
      } finally {
        try {
          unlinkSync(bodyFile);
        } catch {
          /* best effort */
        }
      }
      const cut = stdout.lastIndexOf("\n");
      const status = Number(stdout.slice(cut + 1).trim());
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status}`);
      }
      return JSON.parse(stdout.slice(0, cut));
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  return null;
}

async function get(url) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        ["-sS", "--max-time", "120", "-H", "Accept: application/json", "-w", "\n%{http_code}", url],
        { maxBuffer: 256 * 1024 * 1024, timeout: 140000 }
      );
      const cut = stdout.lastIndexOf("\n");
      const status = Number(stdout.slice(cut + 1).trim());
      if (status === 404) return null;
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status}`);
      }
      return JSON.parse(stdout.slice(0, cut));
    } catch (err) {
      if (attempt === 3) throw err;
      await sleep(1500 * (attempt + 1));
    }
  }
  return null;
}

/* ------------------------------------------------------------ exclusions - */

function loadExclusions() {
  const x = JSON.parse(readFileSync(EXCLUSIONS_PATH, "utf8"));
  const byId = new Map();
  for (const [category, entry] of Object.entries(x.categories)) {
    for (const id of entry.comp_ids) {
      // First category wins, so a component listed twice is attributed once and
      // the per-rule counts still sum to the number removed.
      if (!byId.has(id)) byId.set(id, category);
    }
  }
  return {
    spec: x,
    byId,
    allowedElements: new Set(x.elementRule.allowedElements.map((e) => e.toUpperCase())),
    requiresCarbon: Boolean(x.elementRule.requiresCarbon),
  };
}

/** Parse an RCSB chem_comp formula such as "C7 H5 N O2" into element symbols. */
function formulaElements(formula) {
  const out = [];
  for (const tok of String(formula || "").trim().split(/\s+/)) {
    if (!tok) continue;
    const m = tok.match(/^([A-Za-z]{1,2})\d*[+-]?\d*$/);
    if (!m) return null;
    out.push(m[1].toUpperCase());
  }
  return out.length ? out : null;
}

/* ------------------------------------------------------------------ Ro3 -- */

/**
 * @returns {string|null} the first threshold the molecule fails, or null
 */
function ro3Failure(d) {
  if (d.mw > RO3.maxMolecularWeight) return "mw";
  if (d.logP > RO3.maxClogP) return "clogp";
  if (d.hbd > RO3.maxHBondDonors) return "hbd";
  if (d.hba > RO3.maxHBondAcceptors) return "hba";
  if (d.rotatable > RO3.maxRotatableBonds) return "rotatable";
  if (d.tpsa > RO3.maxTPSA) return "tpsa";
  return null;
}

function heavyAtomCount(RDKit, smiles) {
  let mol = null;
  try {
    mol = RDKit.get_mol(smiles);
    if (!mol || !mol.is_valid()) return 0;
    const d = JSON.parse(mol.get_descriptors() || "{}");
    return Math.round(d.NumHeavyAtoms ?? d.NumAtoms ?? 0);
  } catch {
    return 0;
  } finally {
    mol?.delete?.();
  }
}

/* --------------------------------------------------------------- tier A -- */

async function fetchPdbComponentIds() {
  const ids = [];
  let start = 0;
  for (;;) {
    const body = {
      query: {
        type: "group",
        logical_operator: "and",
        nodes: [
          {
            type: "terminal",
            service: "text_chem",
            parameters: {
              attribute: "chem_comp.formula_weight",
              operator: "less_or_equal",
              value: RO3.maxMolecularWeight,
            },
          },
          {
            type: "terminal",
            service: "text_chem",
            parameters: {
              attribute: "chem_comp.type",
              operator: "exact_match",
              value: "non-polymer",
            },
          },
        ],
      },
      return_type: "mol_definition",
      request_options: {
        paginate: { start, rows: 1000 },
        results_content_type: ["experimental"],
      },
    };
    const j = await post(RCSB_SEARCH, body);
    const got = (j?.result_set || []).map((r) => r.identifier || r);
    ids.push(...got);
    process.stderr.write(`[fragments] tier A ids: ${ids.length} / ${j?.total_count ?? "?"}\n`);
    if (!got.length || ids.length >= (j?.total_count ?? 0)) break;
    start += 1000;
    await sleep(200);
  }
  return ids;
}

async function fetchComponentRecords(ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += GRAPHQL_BATCH) {
    const slice = ids.slice(i, i + GRAPHQL_BATCH);
    const q = `{ chem_comps(comp_ids: ${JSON.stringify(slice)}) {
      rcsb_id
      chem_comp { formula formula_weight name type }
      rcsb_chem_comp_descriptor { SMILES_stereo SMILES }
    } }`;
    const j = await post(RCSB_GRAPHQL, { query: q });
    for (const c of j?.data?.chem_comps || []) {
      if (c) out.push(c);
    }
    if ((i / GRAPHQL_BATCH) % 10 === 0) {
      process.stderr.write(`[fragments] tier A records: ${out.length} / ${ids.length}\n`);
    }
    await sleep(120);
  }
  return out;
}

function buildTierA(RDKit, records, exclusions, reject) {
  const rows = [];
  const seenSmiles = new Set();
  for (const c of records) {
    const compId = String(c.rcsb_id || "").toUpperCase();
    const chem = c.chem_comp || {};
    const desc = c.rcsb_chem_comp_descriptor || {};
    const smiles = String(desc.SMILES_stereo || desc.SMILES || "").trim();

    const category = exclusions.byId.get(compId);
    if (category) {
      reject(`additive:${category}`);
      continue;
    }
    if (!smiles) {
      reject("no_smiles");
      continue;
    }
    if (smiles.includes(".")) {
      reject("multi_component");
      continue;
    }
    const els = formulaElements(chem.formula);
    if (!els || els.some((e) => !exclusions.allowedElements.has(e))) {
      reject("non_organic_element");
      continue;
    }
    if (exclusions.requiresCarbon && !els.includes("C")) {
      reject("no_carbon");
      continue;
    }

    const d = computeRdkitDescriptors(RDKit, smiles);
    if (!d) {
      reject("unparseable");
      continue;
    }
    const ha = heavyAtomCount(RDKit, d.smiles);
    if (ha < MIN_HEAVY_ATOMS) {
      reject("too_few_heavy_atoms");
      continue;
    }
    if (d.mw < MIN_MW) {
      reject("below_min_mw");
      continue;
    }
    const fail = ro3Failure(d);
    if (fail) {
      reject(`ro3:${fail}`);
      continue;
    }
    if (seenSmiles.has(d.smiles)) {
      reject("duplicate_structure");
      continue;
    }
    const pains = checkPainsFast({ IsomericSMILES: d.smiles, CanonicalSMILES: d.smiles });
    if (pains?.hasAlerts) {
      reject("pains");
      continue;
    }

    seenSmiles.add(d.smiles);
    rows.push({
      id: `PDB:${compId}`,
      name: titleCaseName(chem.name) || compId,
      cid: compId,
      chemblId: null,
      smiles: d.smiles,
      indication: "Fragment observed bound in a PDB structure",
      class: "Fragment (PDB-observed)",
      maxPhase: 0,
      mw: d.mw,
      xlogp: d.logP,
      hbd: d.hbd,
      hba: d.hba,
      rot: d.rotatable,
      tpsa: d.tpsa,
      heavyAtoms: ha,
      tier: "A",
    });
  }
  return rows;
}

function titleCaseName(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/[a-z]/.test(s)) return s;
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/* --------------------------------------------------------------- tier B -- */

async function buildTierB(RDKit, exclusions, reject, excludeSmiles) {
  const rows = [];
  const seenSmiles = new Set(excludeSmiles);
  let offset = 0;
  let scanned = 0;

  while (rows.length < CHEMBL_TARGET_COUNT) {
    const url =
      `${CHEMBL_API}?limit=${CHEMBL_PAGE}&offset=${offset}` +
      `&molecule_properties__mw_freebase__lte=${RO3.maxMolecularWeight}` +
      `&molecule_properties__alogp__lte=${RO3.maxClogP}` +
      `&molecule_properties__hbd__lte=${RO3.maxHBondDonors}` +
      `&molecule_properties__hba__lte=${RO3.maxHBondAcceptors}` +
      `&molecule_properties__rtb__lte=${RO3.maxRotatableBonds}` +
      `&molecule_properties__psa__lte=${RO3.maxTPSA}` +
      `&molecule_type=Small%20molecule`;
    const j = await get(url);
    const page = j?.molecules || [];
    if (!page.length) break;

    for (const m of page) {
      scanned += 1;
      const smiles = String(m?.molecule_structures?.canonical_smiles || "").trim();
      if (!smiles) {
        reject("no_smiles");
        continue;
      }
      if (smiles.includes(".")) {
        reject("multi_component");
        continue;
      }
      const d = computeRdkitDescriptors(RDKit, smiles);
      if (!d) {
        reject("unparseable");
        continue;
      }
      const ha = heavyAtomCount(RDKit, d.smiles);
      if (ha < MIN_HEAVY_ATOMS) {
        reject("too_few_heavy_atoms");
        continue;
      }
      if (d.mw < MIN_MW) {
        reject("below_min_mw");
        continue;
      }
      // ChEMBL's own property values are filtered server-side above; this
      // re-checks against RDKit, which is what the app will compute at runtime.
      const fail = ro3Failure(d);
      if (fail) {
        reject(`ro3:${fail}`);
        continue;
      }
      if (seenSmiles.has(d.smiles)) {
        reject("duplicate_structure");
        continue;
      }
      const pains = checkPainsFast({ IsomericSMILES: d.smiles, CanonicalSMILES: d.smiles });
      if (pains?.hasAlerts) {
        reject("pains");
        continue;
      }

      seenSmiles.add(d.smiles);
      const chemblId = String(m.molecule_chembl_id || "");
      rows.push({
        id: chemblId,
        name: titleCaseName(m.pref_name) || chemblId,
        cid: chemblId,
        chemblId,
        smiles: d.smiles,
        indication: "Rule-of-Three compliant screening fragment",
        class: "Fragment (ChEMBL Ro3)",
        maxPhase: Number(m.max_phase) || 0,
        mw: d.mw,
        xlogp: d.logP,
        hbd: d.hbd,
        hba: d.hba,
        rot: d.rotatable,
        tpsa: d.tpsa,
        heavyAtoms: ha,
        tier: "B",
      });
      if (rows.length >= CHEMBL_TARGET_COUNT) break;
    }
    process.stderr.write(`[fragments] tier B: ${rows.length} kept of ${scanned} scanned\n`);
    offset += CHEMBL_PAGE;
    await sleep(250);
  }
  return { rows, scanned };
}

/* ----------------------------------------------------------------- main -- */

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load; cannot compute Ro3 properties.");
  const exclusions = loadExclusions();

  const rejectionsA = {};
  const rejectionsB = {};
  const rejA = (k) => {
    rejectionsA[k] = (rejectionsA[k] || 0) + 1;
  };
  const rejB = (k) => {
    rejectionsB[k] = (rejectionsB[k] || 0) + 1;
  };

  process.stderr.write("[fragments] tier A: enumerating PDB chemical components\n");
  const ids = await fetchPdbComponentIds();
  const records = await fetchComponentRecords(ids);
  process.stderr.write(`[fragments] tier A: ${records.length} component records\n`);
  const tierA = buildTierA(RDKit, records, exclusions, rejA);
  process.stderr.write(`[fragments] tier A kept: ${tierA.length}\n`);

  process.stderr.write("[fragments] tier B: ChEMBL Ro3 query\n");
  const tierB = await buildTierB(
    RDKit,
    exclusions,
    rejB,
    tierA.map((r) => r.smiles)
  );
  process.stderr.write(`[fragments] tier B kept: ${tierB.rows.length}\n`);

  const compounds = [...tierA, ...tierB.rows];
  if (compounds.length < 200) {
    throw new Error(
      `only ${compounds.length} fragments survived; refusing to ship a library this thin`
    );
  }

  const additiveRemoved = Object.fromEntries(
    Object.entries(rejectionsA)
      .filter(([k]) => k.startsWith("additive:"))
      .map(([k, v]) => [k.slice("additive:".length), v])
  );

  const payload = {
    schemaVersion: 1,
    id: "fragments",
    label: "Fragments (Rule of Three)",
    description:
      "Fragment-sized compounds for fragment-based ligand discovery: PDB chemical " +
      "components observed bound in deposited structures, plus Rule-of-Three compliant " +
      "small molecules from ChEMBL. Fragments bind weakly by design and are screened " +
      "for ligand efficiency and growth potential, not for direct potency.",
    source: "RCSB PDB Chemical Component Dictionary (tier A) and ChEMBL REST API (tier B)",
    license:
      "PDB data is released into the public domain (CC0). ChEMBL data is released under CC BY-SA 3.0.",
    generatedAt: new Date().toISOString(),
    selection: {
      rule: "Rule of Three (Congreve et al. 2003)",
      maxMolecularWeight: RO3.maxMolecularWeight,
      maxClogP: RO3.maxClogP,
      maxHBondDonors: RO3.maxHBondDonors,
      maxHBondAcceptors: RO3.maxHBondAcceptors,
      maxRotatableBonds: RO3.maxRotatableBonds,
      maxTPSA: RO3.maxTPSA,
      minHeavyAtoms: MIN_HEAVY_ATOMS,
      minMolecularWeight: MIN_MW,
      excluded:
        "multi-component SMILES (salts and mixtures), unparseable structures, PAINS " +
        "matches, non-organic elements, and PDB crystallographic additives per " +
        "server/data/fragments/pdb-additive-exclusions.json",
      notRuleOfFive:
        "Lipinski and Veber are not applied as a selection filter. Every fragment " +
        "passes Ro5 trivially because it is small, so the filter discriminates nothing " +
        "and reporting a pass would be reporting noise.",
    },
    counts: {
      scanned: records.length + tierB.scanned,
      rejected:
        Object.values(rejectionsA).reduce((a, b) => a + b, 0) +
        Object.values(rejectionsB).reduce((a, b) => a + b, 0),
      kept: compounds.length,
      tierA: tierA.length,
      tierB: tierB.rows.length,
    },
    qualityNotes: {
      tierA: {
        what:
          "Fragment-sized non-polymer components from the RCSB Chemical Component " +
          "Dictionary, which is built from deposited structures, so each has been " +
          "modelled bound to a macromolecule.",
        componentsEnumerated: ids.length,
        recordsFetched: records.length,
        kept: tierA.length,
        rejections: rejectionsA,
        additiveRemovedByCategory: additiveRemoved,
        caveat:
          "Observed bound is not the same as a validated fragment hit. Occupancy, " +
          "resolution and refinement quality are not checked here, and a component can " +
          "be modelled into weak density. The additive exclusions remove the systematic " +
          "false positives; they do not certify the remainder.",
      },
      tierB: {
        what: "ChEMBL small molecules passing the same Ro3 thresholds.",
        scanned: tierB.scanned,
        kept: tierB.rows.length,
        rejections: rejectionsB,
        caveat:
          "Ro3 compliance is a property filter, not evidence of binding. Tier B " +
          "compounds are screening matter with no observed complex behind them.",
      },
      validation:
        "The 2021-2026 retrospective in benchmark/docking validates TARGET ranking. It " +
        "says nothing about fragment selection, and no fragment-specific validation " +
        "exists in this repository. Figures quoted for compound ranking elsewhere were " +
        "measured on drug-sized molecules.",
    },
    compounds,
  };

  mkdirSync(dirname(OUT_PATH), { recursive: true });
  writeFileSync(OUT_PATH, `${JSON.stringify(payload, null, 2)}\n`);
  process.stderr.write(
    `[fragments] wrote server/data/fragmentLibrary.json — ${compounds.length} compounds ` +
      `(tier A ${tierA.length}, tier B ${tierB.rows.length})\n`
  );
}

main().catch((err) => {
  process.stderr.write(`[fragments] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
