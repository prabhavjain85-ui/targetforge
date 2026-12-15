/**
 * The retrospective snapshot's storage format.
 *
 * Every published model figure is computed from the rows this codec writes and
 * reads back. A column that silently rounded a score, dropped a field, or
 * reordered rows would move those figures with nothing on the surface to show
 * that it had — which is the failure mode worth a test, not whether the file
 * is smaller.
 *
 * So these check the round trip against the committed snapshot itself rather
 * than a fixture, and they check it as bytes, not as a looser notion of
 * equality.
 */
import fs from "fs";
import path from "path";
import zlib from "zlib";
import {
  encodeSnapshot,
  decodeSnapshot,
  SNAPSHOT_FORMAT,
} from "../server/benchmark/snapshotCodec";

const SNAPSHOT_GZ = path.join(
  __dirname,
  "..",
  "benchmark",
  "docking",
  "data",
  "task3_ot_21_04_retrospective_snapshot.json.gz"
);

function readCommittedSnapshot() {
  const payload = JSON.parse(
    zlib.gunzipSync(fs.readFileSync(SNAPSHOT_GZ)).toString("utf8")
  );
  return decodeSnapshot(payload);
}

describe("the snapshot round trip is exactly lossless", () => {
  test("decode(encode(committed snapshot)) is byte-identical", () => {
    const snapshot = readCommittedSnapshot();
    expect(JSON.stringify(decodeSnapshot(encodeSnapshot(snapshot)))).toBe(
      JSON.stringify(snapshot)
    );
  });

  test("the committed artifact carries real rows, not empty diseases", () => {
    // The previous snapshot shipped a declared held-out test disease with
    // zero rows, and nothing noticed. A disease with no targets is a bug
    // wherever it appears.
    const snapshot = readCommittedSnapshot();
    const empty = snapshot.diseases.filter((d) => !d.targets?.length);
    expect(empty.map((d) => d.disease_id_2021)).toEqual([]);
  });

  test("every disease has as many rows as the columns say it stored", () => {
    const raw = JSON.parse(
      zlib.gunzipSync(fs.readFileSync(SNAPSHOT_GZ)).toString("utf8")
    );
    if (raw.snapshot_format !== SNAPSHOT_FORMAT) {
      // A snapshot still in the original row format has no columns to check.
      return;
    }
    const decoded = decodeSnapshot(raw);
    raw.diseases.forEach((d, i) => {
      expect(decoded.diseases[i].targets).toHaveLength(d.n_targets_stored);
      for (const col of Object.values(d.target_columns)) {
        expect(col).toHaveLength(d.n_targets_stored);
      }
    });
  });
});

describe("the codec refuses to lose data quietly", () => {
  test("an unknown row field throws instead of being dropped", () => {
    expect(() =>
      encodeSnapshot({
        diseases: [{ targets: [{ targetId: "ENSG1", addedUpstream: 7 }] }],
      })
    ).toThrow(/addedUpstream/);
  });

  test("an unknown datatype score throws instead of being dropped", () => {
    expect(() =>
      encodeSnapshot({
        diseases: [
          {
            targets: [
              { targetId: "ENSG1", datatypeScores_2021: { new_datatype: 0.5 } },
            ],
          },
        ],
      })
    ).toThrow(/new_datatype/);
  });

  test("scores survive at full precision, not rounded to fit", () => {
    const score = 0.123456789012345;
    const out = decodeSnapshot(
      encodeSnapshot({
        diseases: [
          {
            targets: [
              {
                targetId: "ENSG1",
                overallScore_2021: score,
                datatypeScores_2021: { genetic_association: score },
              },
            ],
          },
        ],
      })
    );
    const row = out.diseases[0].targets[0];
    expect(row.overallScore_2021).toBe(score);
    expect(row.datatypeScores_2021.genetic_association).toBe(score);
  });

  test("a row-format payload is returned untouched", () => {
    // An existing working tree and the previously committed artifact must
    // both still load.
    const rowFormat = { diseases: [{ targets: [{ targetId: "ENSG1" }] }] };
    expect(decodeSnapshot(rowFormat)).toBe(rowFormat);
  });
});
