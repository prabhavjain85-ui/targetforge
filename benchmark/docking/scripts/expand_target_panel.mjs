#!/usr/bin/env node
/**
 * Task 16 - expand the compound-ranking panel so improvements become detectable.
 *
 * WHY THIS EXISTS
 *
 * Task 15 measured group fusion on the 14 sanity-passing targets of the Task 2
 * benchmark and could not demonstrate any single configuration, because the
 * panel is too small. From that task's own power analysis, at 80% power and
 * alpha 0.05 two-sided, detecting a paired BEDROC(20) gain of +0.10 needs about
 * 52 targets and +0.05 needs about 206. Nothing about the method was the
 * limiting factor; the panel was. This script grows it.
 *
 * SELECTION POPULATION
 *
 * Candidates are human protein-coding targets with small-molecule CLINICAL
 * PRECEDENCE in the Open Targets 21.04 tractability table the app already
 * ships (benchmark/docking/data/task8_target_features.json.gz). That is the
 * same vintage as the retrospective snapshot and, importantly, the population
 * the existing panel was already drawn from: 13 of the 15 manifest genes carry
 * sm_clinical_precedence = 1 there, the two exceptions being HIV1PR and MPRO,
 * which are viral and so absent from a human target table.
 *
 * Candidates are ranked by sm_high_quality_compounds, so targets with the most
 * existing chemistry are examined first. This is a deliberate bias and it is
 * recorded as a limitation rather than hidden: the panel over-represents
 * well-studied proteins, which is already true of the 15 it extends.
 *
 * EVERY FIELD IS FETCHED, NONE IS TYPED FROM MEMORY
 *
 * Gene symbol -> UniProt accession and PDB cross-references (UniProtKB REST).
 * Accession -> ChEMBL single-protein target and its count of activities at
 * pChEMBL >= 6 (ChEMBL REST). PDB entry -> release date, experimental method
 * and non-polymer entities (RCSB data API). Ligand -> formula weight and
 * canonical SMILES (RCSB chemcomp). A candidate that fails any threshold is
 * dropped with a recorded reason. The reference_smiles this produces for the
 * existing panel's AQ4 reproduces the committed manifest exactly, which is the
 * check that the sourcing convention matches.
 *
 * WHAT IT WRITES
 *
 * manifests/enrichment_expanded_targets.json - the existing 15 entries copied
 * VERBATIM, followed by the new ones. The originals must stay byte-identical
 * so that rebuilding reproduces their compounds and keeps Task 2, Task 15 and
 * this expansion on one comparable footing; a separate verification step
 * diffs them after the rebuild.
 *
 * results/task16_panel_expansion_audit.json - every candidate examined, with
 * the reason it was accepted or rejected.
 */

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { execFile } from "child_process";
import { promisify } from "util";
import { fileURLToPath } from "url";

const execFileAsync = promisify(execFile);

import { getRDKit } from "../../../server/rdkitLoader.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DOCKING_DIR = path.resolve(__dirname, "..");

const FEATURES_PATH = path.join(DOCKING_DIR, "data", "task8_target_features.json.gz");
const BASE_MANIFEST_PATH = path.join(DOCKING_DIR, "manifests", "enrichment_15_targets.json");
const OUT_MANIFEST_PATH = path.join(DOCKING_DIR, "manifests", "enrichment_expanded_targets.json");
const AUDIT_PATH = path.join(DOCKING_DIR, "results", "task16_panel_expansion_audit.json");
const CACHE_PATH = path.join(DOCKING_DIR, "data", "task16_sourcing_cache.json");

const UNIPROT = "https://rest.uniprot.org/uniprotkb";
const CHEMBL = "https://www.ebi.ac.uk/chembl/api/data";
const RCSB = "https://data.rcsb.org/rest/v1/core";

// The build needs 18 train + 16 test actives across distinct Bemis-Murcko
// scaffolds, and caps its pool at 160. Requiring a comfortable multiple of 34
// leaves room for the scaffold split and the cross-split similarity ceiling to
// discard candidates without starving the target.
const MIN_CHEMBL_ACTIVES = 120;

// The co-crystal ligand stands in for "a known binder with a solved pose", so
// it has to be a drug-like ligand rather than a buffer component or a cofactor.
const LIGAND_MIN_MW = 250;
const LIGAND_MAX_MW = 700;

// Release cutoff matches the 21.04 retrospective framing: a structure that
// appeared after it would not have been available to the scoring it feeds.
const PDB_RELEASE_BEFORE = "2021-01-01";

const TARGET_PANEL_SIZE = 60;
const MAX_CANDIDATES_EXAMINED = 320;
const MAX_PDBS_PER_GENE = 8;

/**
 * Crystallisation additives, buffers, ions, sugars and cofactors. A cofactor
 * such as ATP or NAD is a real ligand but not a drug-like one, and using it as
 * the reference would ask the ranker to find molecules resembling a cofactor
 * rather than an inhibitor.
 */
const LIGAND_BLOCKLIST = new Set([
  "HOH", "DOD", "SO4", "PO4", "GOL", "EDO", "PEG", "PG4", "PGE", "1PE", "2PE",
  "P6G", "MPD", "DMS", "ACT", "ACY", "FMT", "CIT", "FLC", "TRS", "MES", "EPE",
  "BTB", "BIS", "IMD", "TAR", "MLA", "SIN", "NO3", "SCN", "CO3", "BCT", "AZI",
  "IOD", "BR", "CL", "F", "NA", "K", "MG", "CA", "MN", "ZN", "FE", "FE2", "CU",
  "CU1", "NI", "CO", "CD", "HG", "PT", "AU", "AG", "CS", "RB", "SR", "BA", "LI",
  "NAG", "NDG", "BMA", "MAN", "GLC", "GAL", "FUC", "XYS", "SIA", "BGC", "SUC",
  "ATP", "ADP", "AMP", "ANP", "ACP", "AGS", "GTP", "GDP", "GMP", "GNP", "GSP",
  "UTP", "UDP", "UMP", "CTP", "CDP", "CMP", "TTP", "NAD", "NAI", "NAP", "NDP",
  "FAD", "FMN", "FADH", "SAM", "SAH", "COA", "ACO", "HEM", "HEC", "HEB", "CLA",
  "PLP", "PMP", "TPP", "BTN", "B12", "MTX2", "GSH", "GDS", "BME", "DTT", "TCE",
  "SPM", "SPD", "PUT", "CAC", "EOH", "IPA", "MOH", "ACE", "NH2", "NH4", "OXY",
  "PER", "UNX", "UNL", "UNK", "DMF", "THJ", "SO3", "NO2", "OH", "O",
]);

/**
 * A reference ligand has to be an ORGANIC small molecule. Filtering on weight
 * and a ring is not enough: 3K34 is "human carbonic anhydrase II with a
 * sulfonamide inhibitor", but its non-polymer entities also include HGB,
 * 4-(hydroxymercury)benzoic acid, a heavy-atom derivative that weighs 338 Da
 * and contains a ring, so a first-match picker chose the mercurial over the
 * inhibitor. Using that as the reference would ask the ranker to retrieve
 * compounds resembling an organomercury adduct.
 */
const ALLOWED_ELEMENTS = new Set([
  "C", "H", "N", "O", "S", "F", "CL", "BR", "I", "P",
]);

/** Parse an RCSB chem_comp formula such as "C7 H5 Hg O3" into its elements. */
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let cache = {};
if (fs.existsSync(CACHE_PATH)) {
  try {
    cache = JSON.parse(fs.readFileSync(CACHE_PATH, "utf8"));
  } catch {
    cache = {};
  }
}
let cacheDirty = false;

async function getJson(url, { attempts = 4 } = {}) {
  if (Object.prototype.hasOwnProperty.call(cache, url)) return cache[url];
  let lastErr = null;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const { stdout } = await execFileAsync(
        "curl",
        [
          "-sS",
          "--max-time",
          "60",
          "--retry",
          "0",
          "-H",
          "Accept: application/json",
          "-w",
          "\n%{http_code}",
          url,
        ],
        { maxBuffer: 64 * 1024 * 1024, timeout: 75000 }
      );
      const cut = stdout.lastIndexOf("\n");
      const status = Number(stdout.slice(cut + 1).trim());
      const body = stdout.slice(0, cut);
      if (status === 404) {
        cache[url] = null;
        cacheDirty = true;
        return null;
      }
      if (!Number.isFinite(status) || status < 200 || status >= 300) {
        throw new Error(`HTTP ${status}`);
      }
      const j = JSON.parse(body);
      cache[url] = j;
      cacheDirty = true;
      return j;
    } catch (err) {
      lastErr = err;
      const msg = String(err.message || "").trim();
      const transient =
        msg === "" ||
        /timeout|aborted|socket hang up|ECONNRESET|EAI_AGAIN|ETIMEDOUT|fetch failed|HTTP (5\d\d|429)/i.test(msg);
      if (!transient || i === attempts - 1) break;
      await sleep(900 * (i + 1));
    }
  }
  throw new Error(`${url} :: ${lastErr ? lastErr.message : "unknown"}`);
}

function flushCache() {
  if (!cacheDirty) return;
  fs.writeFileSync(CACHE_PATH, JSON.stringify(cache));
  cacheDirty = false;
}

function candidateGenes() {
  const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(FEATURES_PATH)));
  const out = [];
  for (const [ens, f] of Object.entries(d.features)) {
    const t = f.tractability || {};
    if (f.bioType !== "protein_coding") continue;
    if (t.sm_clinical_precedence !== 1) continue;
    if (!f.symbol) continue;
    out.push({
      ensembl_id: ens,
      gene_symbol: f.symbol,
      class_l1: f.class_l1 || null,
      class_l2: f.class_l2 || null,
      sm_high_quality_compounds: t.sm_high_quality_compounds || 0,
    });
  }
  out.sort(
    (a, b) =>
      b.sm_high_quality_compounds - a.sm_high_quality_compounds ||
      a.gene_symbol.localeCompare(b.gene_symbol)
  );
  // vintage is a provenance map keyed by source, and feature_vintage says which
  // source each feature came from, so the tractability release is read through
  // that indirection rather than assumed.
  const tractKey = (d.feature_vintage || {})["tractability.*"];
  const release =
    (tractKey && d.vintage && d.vintage[tractKey] && d.vintage[tractKey].release) || null;
  return { vintage: release, candidates: out };
}

async function resolveUniprot(gene) {
  const url =
    `${UNIPROT}/search?query=gene_exact:${encodeURIComponent(gene)}` +
    `+AND+organism_id:9606+AND+reviewed:true&fields=accession,xref_pdb&format=json&size=1`;
  const j = await getJson(url);
  const r = j && j.results && j.results[0];
  if (!r) return null;
  const pdbs = (r.uniProtKBCrossReferences || [])
    .filter((x) => x.database === "PDB")
    .map((x) => {
      const props = Object.fromEntries((x.properties || []).map((p) => [p.key, p.value]));
      const resStr = String(props.Resolution || "");
      const m = resStr.match(/([\d.]+)\s*A/);
      return {
        pdb_id: x.id,
        method: props.Method || null,
        resolution: m ? Number(m[1]) : null,
      };
    });
  return { accession: r.primaryAccession, pdbs };
}

async function resolveChemblTarget(accession) {
  const j = await getJson(
    `${CHEMBL}/target.json?target_components__accession=${encodeURIComponent(accession)}&limit=20`
  );
  const list = (j && j.targets) || [];
  const single = list.find(
    (t) => t.target_type === "SINGLE PROTEIN" && t.organism === "Homo sapiens"
  );
  return single ? single.target_chembl_id : null;
}

async function countChemblActives(targetChemblId) {
  const j = await getJson(
    `${CHEMBL}/activity.json?target_chembl_id=${encodeURIComponent(targetChemblId)}` +
      `&pchembl_value__gte=6&limit=1`
  );
  return (j && j.page_meta && j.page_meta.total_count) || 0;
}

async function pickCocrystal(RDKit, pdbs) {
  const xray = pdbs
    .filter((p) => /x-ray/i.test(p.method || "") && p.resolution !== null)
    .sort((a, b) => a.resolution - b.resolution)
    .slice(0, MAX_PDBS_PER_GENE);
  const tried = [];
  for (const cand of xray) {
    const entry = await getJson(`${RCSB}/entry/${cand.pdb_id}`);
    if (!entry) {
      tried.push({ pdb_id: cand.pdb_id, reason: "entry not found" });
      continue;
    }
    const released = entry.rcsb_accession_info && entry.rcsb_accession_info.initial_release_date;
    if (!released || String(released).slice(0, 10) >= PDB_RELEASE_BEFORE) {
      tried.push({ pdb_id: cand.pdb_id, reason: `released ${String(released).slice(0, 10)}` });
      continue;
    }
    const ids = (entry.rcsb_entry_container_identifiers || {}).non_polymer_entity_ids || [];
    if (!ids.length) {
      tried.push({ pdb_id: cand.pdb_id, reason: "apo, no non-polymer entity" });
      continue;
    }
    const qualifying = [];
    for (const entId of ids) {
      const ent = await getJson(`${RCSB}/nonpolymer_entity/${cand.pdb_id}/${entId}`);
      const comp =
        ent &&
        ent.pdbx_entity_nonpoly &&
        ent.pdbx_entity_nonpoly.comp_id;
      if (!comp || LIGAND_BLOCKLIST.has(comp)) continue;
      const cc = await getJson(`${RCSB}/chemcomp/${comp}`);
      if (!cc || !cc.chem_comp) continue;
      const mw = Number(cc.chem_comp.formula_weight);
      if (!Number.isFinite(mw) || mw < LIGAND_MIN_MW || mw > LIGAND_MAX_MW) continue;
      const els = formulaElements(cc.chem_comp.formula);
      if (!els || els.some((e) => !ALLOWED_ELEMENTS.has(e))) continue;
      const desc = cc.rcsb_chem_comp_descriptor || {};
      const smiles = desc.SMILES_stereo || desc.SMILES;
      if (!smiles) continue;
      let mol = null;
      try {
        mol = RDKit.get_mol(smiles);
        if (!mol || !mol.is_valid()) {
          if (mol) mol.delete();
          continue;
        }
        const d = JSON.parse(mol.get_descriptors());
        mol.delete();
        if (!(d.NumRings >= 1)) continue;
      } catch {
        if (mol) try { mol.delete(); } catch {}
        continue;
      }
      qualifying.push({
        pdb_id: cand.pdb_id,
        resolution: cand.resolution,
        released: String(released).slice(0, 10),
        ligand_resname: comp,
        ligand_mw: mw,
        ligand_name: String(cc.chem_comp.name || "").trim() || null,
        reference_smiles: smiles,
      });
    }
    if (qualifying.length) {
      qualifying.sort((a, b) => b.ligand_mw - a.ligand_mw);
      return { ...qualifying[0], n_qualifying_ligands: qualifying.length, tried };
    }
    tried.push({ pdb_id: cand.pdb_id, reason: "no organic drug-like non-polymer ligand" });
  }
  return { failed: true, tried };
}

async function main() {
  const RDKit = await getRDKit();
  if (!RDKit) throw new Error("RDKit WASM did not load; cannot validate reference SMILES.");

  const base = JSON.parse(fs.readFileSync(BASE_MANIFEST_PATH, "utf8"));
  const haveGenes = new Set(base.targets.map((t) => String(t.gene_symbol).toUpperCase()));
  const haveIds = new Set(base.targets.map((t) => t.target_id));

  const { vintage, candidates } = candidateGenes();
  process.stderr.write(
    `[task16] ${candidates.length} candidates with sm_clinical_precedence=1; ` +
      `panel has ${base.targets.length}; aiming for ${TARGET_PANEL_SIZE}.\n`
  );

  const accepted = [];
  const audit = [];
  let examined = 0;

  for (const c of candidates) {
    if (base.targets.length + accepted.length >= TARGET_PANEL_SIZE) break;
    if (examined >= MAX_CANDIDATES_EXAMINED) break;
    if (haveGenes.has(c.gene_symbol.toUpperCase())) {
      audit.push({ ...c, outcome: "skipped", reason: "already in the panel" });
      continue;
    }
    examined += 1;

    try {
      const uni = await resolveUniprot(c.gene_symbol);
      if (!uni) {
        audit.push({ ...c, outcome: "rejected", reason: "no reviewed human UniProt entry" });
        continue;
      }
      if (!uni.pdbs.length) {
        audit.push({ ...c, outcome: "rejected", reason: "no PDB cross-references", accession: uni.accession });
        continue;
      }

      const chemblId = await resolveChemblTarget(uni.accession);
      if (!chemblId) {
        audit.push({
          ...c,
          outcome: "rejected",
          reason: "no ChEMBL SINGLE PROTEIN human target for the accession",
          accession: uni.accession,
        });
        continue;
      }

      const nActives = await countChemblActives(chemblId);
      if (nActives < MIN_CHEMBL_ACTIVES) {
        audit.push({
          ...c,
          outcome: "rejected",
          reason: `only ${nActives} ChEMBL activities at pChEMBL>=6, need ${MIN_CHEMBL_ACTIVES}`,
          accession: uni.accession,
          chembl_target_id: chemblId,
        });
        continue;
      }

      const co = await pickCocrystal(RDKit, uni.pdbs);
      if (co.failed) {
        audit.push({
          ...c,
          outcome: "rejected",
          reason: `no pre-${PDB_RELEASE_BEFORE} holo X-ray structure with a drug-like ligand`,
          accession: uni.accession,
          chembl_target_id: chemblId,
          n_chembl_actives: nActives,
          pdbs_tried: co.tried,
        });
        continue;
      }

      let targetId = c.gene_symbol.toLowerCase().replace(/[^a-z0-9]+/g, "");
      while (haveIds.has(targetId)) targetId += "x";
      haveIds.add(targetId);
      haveGenes.add(c.gene_symbol.toUpperCase());

      accepted.push({
        target_id: targetId,
        gene_symbol: c.gene_symbol,
        protein_name: c.class_l2 || c.class_l1 || c.gene_symbol,
        chembl_target_id: chemblId,
        pdb_id: co.pdb_id,
        ligand_resname: co.ligand_resname,
        reference_smiles: co.reference_smiles,
      });
      audit.push({
        ...c,
        outcome: "accepted",
        target_id: targetId,
        accession: uni.accession,
        chembl_target_id: chemblId,
        n_chembl_actives: nActives,
        pdb_id: co.pdb_id,
        pdb_released: co.released,
        pdb_resolution: co.resolution,
        ligand_resname: co.ligand_resname,
        ligand_mw: co.ligand_mw,
        ligand_name: co.ligand_name,
      });
      process.stderr.write(
        `[task16] + ${c.gene_symbol} (${chemblId}, ${co.pdb_id}/${co.ligand_resname}, ` +
          `${nActives} actives) -> ${base.targets.length + accepted.length} targets\n`
      );
    } catch (err) {
      audit.push({ ...c, outcome: "error", reason: String(err.message || err).slice(0, 300) });
      process.stderr.write(`[task16] ! ${c.gene_symbol}: ${String(err.message || err).slice(0, 160)}\n`);
    }
    flushCache();
  }

  flushCache();

  // The originals are copied verbatim. If this ever stops being true the
  // rebuild would silently change the compounds behind Task 2 and Task 15.
  const outTargets = [...base.targets.map((t) => ({ ...t })), ...accepted];
  const manifest = {
    description:
      `Expanded compound-ranking panel: the ${base.targets.length} targets of ` +
      `enrichment_15_targets.json verbatim, plus ${accepted.length} added by ` +
      `expand_target_panel.mjs from human protein-coding targets with ` +
      `small-molecule clinical precedence in Open Targets ${vintage || "21.04"}. ` +
      `Each added target has a ChEMBL single-protein id with at least ` +
      `${MIN_CHEMBL_ACTIVES} activities at pChEMBL>=6 and a pre-` +
      `${PDB_RELEASE_BEFORE} X-ray holo structure whose ligand is ` +
      `${LIGAND_MIN_MW}-${LIGAND_MAX_MW} Da, ring-containing and not a buffer ` +
      `component or cofactor. Every field was fetched from UniProtKB, ChEMBL ` +
      `and RCSB; none was written by hand.`,
    generated_at: new Date().toISOString(),
    generator: "benchmark/docking/scripts/expand_target_panel.mjs",
    base_manifest: "manifests/enrichment_15_targets.json",
    n_base: base.targets.length,
    n_added: accepted.length,
    targets: outTargets,
  };
  fs.writeFileSync(OUT_MANIFEST_PATH, JSON.stringify(manifest, null, 2));

  const counts = audit.reduce((acc, a) => {
    acc[a.outcome] = (acc[a.outcome] || 0) + 1;
    return acc;
  }, {});
  fs.writeFileSync(
    AUDIT_PATH,
    JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        generator: "benchmark/docking/scripts/expand_target_panel.mjs",
        why:
          "Task 15 could not demonstrate any single ranking configuration because " +
          "14 targets cannot resolve a +0.10 BEDROC gain; its power analysis puts " +
          "the requirement at about 52 targets for +0.10 and 206 for +0.05.",
        selection_population:
          "Human protein-coding targets with sm_clinical_precedence = 1 in the " +
          "Open Targets " + (vintage || "21.04") + " tractability table shipped at " +
          "benchmark/docking/data/task8_target_features.json.gz.",
        ranking: "sm_high_quality_compounds descending",
        known_bias:
          "Ranking by existing chemistry over-represents well-studied proteins. " +
          "The 15 targets this extends carry the same bias, so the expansion does " +
          "not add a bias the panel lacked, but it does not correct one either.",
        thresholds: {
          min_chembl_activities_pchembl_6: MIN_CHEMBL_ACTIVES,
          pdb_release_before: PDB_RELEASE_BEFORE,
          pdb_method: "X-ray",
          ligand_mw_range: [LIGAND_MIN_MW, LIGAND_MAX_MW],
          ligand_requires_ring: true,
          ligand_blocklist_size: LIGAND_BLOCKLIST.size,
        },
        candidates_examined: examined,
        outcome_counts: counts,
        candidates: audit,
      },
      null,
      2
    )
  );

  process.stderr.write(
    `[task16] wrote ${path.relative(process.cwd(), OUT_MANIFEST_PATH)} ` +
      `(${outTargets.length} targets = ${base.targets.length} base + ${accepted.length} added)\n`
  );
  process.stderr.write(`[task16] wrote ${path.relative(process.cwd(), AUDIT_PATH)}\n`);
}

main().catch((err) => {
  flushCache();
  process.stderr.write(`[task16] FAILED: ${err.stack || err}\n`);
  process.exit(1);
});
