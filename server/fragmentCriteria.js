/**
 * Rule of Three, and why Lipinski does not apply to fragments.
 *
 * Lipinski and Veber describe oral drug-likeness for drug-sized molecules. A
 * fragment passes every Ro5 check trivially BECAUSE it is small: MW under 300
 * is under 500, three donors is under five, and so on. Running Ro5 over a
 * fragment library therefore discriminates nothing, and reporting "passes
 * Lipinski-Veber" as a quality signal reports noise as evidence.
 *
 * Rule of Three (Congreve et al. 2003, Drug Discov Today 8:876) is the
 * corresponding heuristic for fragments, and it does discriminate: a meaningful
 * share of fragment-sized compounds fail it, mostly on TPSA and rotatable bonds.
 *
 * The thresholds here must match the ones the library snapshot was built with.
 * fragmentLibrary.json records them in its `selection` field, and a test asserts
 * the two agree, so a change in one place cannot silently diverge.
 */

export const RULE_OF_THREE = Object.freeze({
  maxMolecularWeight: 300,
  maxClogP: 3,
  maxHBondDonors: 3,
  maxHBondAcceptors: 3,
  maxRotatableBonds: 3,
  maxTPSA: 60,
});

export const RULE_OF_THREE_CITATION =
  "Rule of Three (Congreve et al. 2003, Drug Discov Today 8:876)";

const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * Per-threshold Ro3 checks for one compound, in the shape the interface already
 * uses for drug-likeness checks: { label, pass, detail }.
 *
 * A property the record does not carry is reported as unknown rather than as a
 * pass, so a missing value never counts in a compound's favour.
 */
export function ruleOfThreeChecks(compound) {
  const mw = num(compound?.mw ?? compound?.molecularWeight);
  const logP = num(compound?.xlogp ?? compound?.logP);
  const hbd = num(compound?.hbd);
  const hba = num(compound?.hba);
  const rot = num(compound?.rot ?? compound?.rotatableBonds ?? compound?.rotatable);
  const tpsa = num(compound?.tpsa);

  const check = (label, value, limit, unit = "") => ({
    label,
    pass: value === null ? null : value <= limit,
    detail:
      value === null
        ? `${label} unknown`
        : `${label} ${value}${unit} (Ro3 limit ${limit}${unit})`,
  });

  return [
    check("Molecular weight", mw, RULE_OF_THREE.maxMolecularWeight, " g/mol"),
    check("cLogP", logP, RULE_OF_THREE.maxClogP),
    check("H-bond donors", hbd, RULE_OF_THREE.maxHBondDonors),
    check("H-bond acceptors", hba, RULE_OF_THREE.maxHBondAcceptors),
    check("Rotatable bonds", rot, RULE_OF_THREE.maxRotatableBonds),
    check("TPSA", tpsa, RULE_OF_THREE.maxTPSA, " Å²"),
  ];
}

/**
 * @returns {{compliant: boolean, failures: string[], unknown: string[]}}
 */
export function ruleOfThreeCompliance(compound) {
  const checks = ruleOfThreeChecks(compound);
  const failures = checks.filter((c) => c.pass === false).map((c) => c.label);
  const unknown = checks.filter((c) => c.pass === null).map((c) => c.label);
  return { compliant: failures.length === 0, failures, unknown };
}

/** Libraries whose compounds are fragments, so Ro3 replaces Ro5 downstream. */
const FRAGMENT_LIBRARY_IDS = new Set(["fragments"]);

export function isFragmentLibrary(libraryId) {
  return FRAGMENT_LIBRARY_IDS.has(String(libraryId || "").trim());
}

/**
 * Size-normalised screening score for fragment ranking.
 *
 * WHY THIS IS NOT CALLED LIGAND EFFICIENCY
 *
 * Ligand efficiency is -ΔG divided by heavy-atom count, and ligandEfficiency()
 * in server/evolution/evolutionDocking.js computes exactly that wherever a
 * docking ΔG exists. The library screen produces no ΔG and no affinity
 * estimate - it produces a 0-100 heuristic score - so LE cannot be computed
 * here without inventing a binding energy. Dividing a heuristic score by heavy
 * atoms and calling the result ligand efficiency would put a thermodynamic name
 * on a number that contains no thermodynamics.
 *
 * What this does instead is the thing the ranking actually needs: normalise for
 * size, so a fragment is not beaten purely for having fewer atoms than a drug.
 * It is reported under its own name and the interface says what it is.
 *
 * Fragments ranked on raw score always lose to drug-sized molecules, because
 * more atoms make more contacts. That is the problem size normalisation solves
 * and it is solved here; estimating affinity is not.
 */
export function scorePerHeavyAtom(score, heavyAtoms) {
  // Number(null) is 0 and Number.isFinite(0) is true, so a missing score would
  // otherwise rank as a genuine zero rather than as absent.
  if (score === null || score === undefined || heavyAtoms === null || heavyAtoms === undefined) {
    return null;
  }
  const s = Number(score);
  const ha = Number(heavyAtoms);
  if (!Number.isFinite(s) || !Number.isFinite(ha) || ha < 1) return null;
  return Number((s / ha).toFixed(4));
}

export const SCORE_PER_HEAVY_ATOM_NOTE =
  "Fragments are ranked by screening score per heavy atom, not by raw score: a " +
  "fragment loses on raw score simply for having fewer atoms to make contacts with. " +
  "This is a size-normalised heuristic score, not ligand efficiency — no binding " +
  "energy is computed anywhere in this screen, so no ΔG-based efficiency can be.";
