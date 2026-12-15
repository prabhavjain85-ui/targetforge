/**
 * Storage format for the retrospective snapshot.
 *
 * The snapshot grew from 22 diseases and 11,711 candidate rows to 300
 * diseases and several hundred thousand. Stored as it was - one JSON object
 * per row, with the eight datatype-score keys spelled out in every one - it
 * came to roughly 20 MB gzipped, which is not a thing to commit.
 *
 * Eight scripts read the snapshot and all of them expect row objects. Rather
 * than change the shape those eight see, this encodes the rows columnwise on
 * the way to disk and rebuilds them on the way back: `decode(encode(x))` is
 * `x`. Columns compress far better here because most datatype scores are
 * exactly zero, so a column is long runs of the same token rather than the
 * key name repeated once per row.
 *
 * The conversion must be exactly lossless, not nearly. Every published figure
 * is computed from these rows, so a column that silently rounded or dropped a
 * field would move the numbers with nothing to show that it had. `encode`
 * therefore refuses a row carrying a field it does not know about, and
 * `server/benchmark/snapshotCodec.test.js` checks the round trip against the
 * committed snapshot itself rather than against a fixture.
 */

/** Scalar row fields, in a fixed order. */
const SCALAR_FIELDS = [
  "targetId",
  "symbol",
  "overallScore_2021",
  "publicationCount_2021",
  "drugCount_2021",
  "approvedDrugCount_2021",
  "clinicalScore_2026",
  "drugCount_2026",
  "acquired_disease_clinical",
  "acquired_global_from_zero",
];

/** Keys inside `datatypeScores_2021`, in a fixed order. */
const DATATYPE_KEYS = [
  "genetic_association",
  "genetic_literature",
  "somatic_mutation",
  "literature",
  "affected_pathway",
  "animal_model",
  "rna_expression",
  "clinical",
];

const KNOWN_FIELDS = new Set([...SCALAR_FIELDS, "datatypeScores_2021"]);

/**
 * The order the snapshot builder writes a row's keys in. Decoding in this
 * order makes the round trip byte-identical rather than merely
 * value-identical, which is what lets the test compare serialized output
 * directly instead of needing its own notion of equality.
 */
const ROW_ORDER = [
  "targetId",
  "symbol",
  "overallScore_2021",
  "datatypeScores_2021",
  "publicationCount_2021",
  "drugCount_2021",
  "approvedDrugCount_2021",
  "clinicalScore_2026",
  "drugCount_2026",
  "acquired_disease_clinical",
  "acquired_global_from_zero",
];

export const SNAPSHOT_FORMAT = "columnar-v1";

function encodeTargets(targets) {
  const cols = {};
  for (const f of SCALAR_FIELDS) cols[f] = [];
  for (const k of DATATYPE_KEYS) cols[`dt_${k}`] = [];

  for (const row of targets) {
    for (const f of Object.keys(row)) {
      if (!KNOWN_FIELDS.has(f)) {
        // A new field added upstream would otherwise vanish here without a
        // trace, and every figure downstream would still look computable.
        throw new Error(
          `snapshotCodec: row field "${f}" is not in the codec. Add it to ` +
            `SCALAR_FIELDS (and to the round-trip test) before encoding.`
        );
      }
    }
    for (const f of SCALAR_FIELDS) {
      cols[f].push(row[f] === undefined ? null : row[f]);
    }
    const dt = row.datatypeScores_2021 || {};
    for (const k of Object.keys(dt)) {
      if (!DATATYPE_KEYS.includes(k)) {
        throw new Error(
          `snapshotCodec: datatype score "${k}" is not in the codec.`
        );
      }
    }
    for (const k of DATATYPE_KEYS) {
      cols[`dt_${k}`].push(dt[k] === undefined ? 0 : dt[k]);
    }
  }
  return cols;
}

function decodeTargets(cols, n) {
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const row = {};
    for (const f of ROW_ORDER) {
      if (f === "datatypeScores_2021") {
        const dt = {};
        for (const k of DATATYPE_KEYS) {
          dt[k] = cols[`dt_${k}`] ? cols[`dt_${k}`][i] : 0;
        }
        row.datatypeScores_2021 = dt;
        continue;
      }
      const v = cols[f] ? cols[f][i] : undefined;
      if (v !== null && v !== undefined) row[f] = v;
    }
    out[i] = row;
  }
  return out;
}

/** Row-shaped snapshot -> column-shaped payload for storage. */
export function encodeSnapshot(snapshot) {
  return {
    ...snapshot,
    snapshot_format: SNAPSHOT_FORMAT,
    diseases: snapshot.diseases.map((d) => {
      const { targets, ...rest } = d;
      return {
        ...rest,
        n_targets_stored: targets.length,
        target_columns: encodeTargets(targets),
      };
    }),
  };
}

/**
 * Column-shaped payload -> row-shaped snapshot. A snapshot written in the
 * original row format passes through untouched, so an existing working tree
 * and the previously committed artifact both still load.
 */
export function decodeSnapshot(payload) {
  if (payload?.snapshot_format !== SNAPSHOT_FORMAT) return payload;
  // The format marker and the per-disease stored counts are storage
  // bookkeeping, not data, so they are dropped on the way out. That makes
  // decode(encode(x)) byte-identical to x, which is the property the test
  // asserts.
  const { snapshot_format: _fmt, ...body } = payload;
  return {
    ...body,
    diseases: payload.diseases.map((d) => {
      const { target_columns: cols, n_targets_stored: n, ...rest } = d;
      return { ...rest, targets: decodeTargets(cols, n) };
    }),
  };
}

export const SNAPSHOT_CODEC_FIELDS = { SCALAR_FIELDS, DATATYPE_KEYS };
