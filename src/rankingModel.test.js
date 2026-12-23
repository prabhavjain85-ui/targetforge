/**
 * The hybrid decides the order a user sees, so its contract is pinned here:
 * higher means better, a candidate the model cannot score keeps its fusion
 * rank rather than sinking, and a target with no model degrades silently to
 * fusion rather than throwing inside a ranking request.
 */
import {
  rankAverage,
  modelScore,
  modelFor,
  rankingModelInfo,
  annotateHybridRank,
} from "../server/rankingModel.js";

describe("hybrid ranking model", () => {
  test("rank-average puts the compound both rankers like first", () => {
    const h = rankAverage([3, 2, 1], [0.9, 0.5, 0.1]);
    const order = h.map((v, i) => [i, v]).sort((a, b) => b[1] - a[1]).map(([i]) => i);
    expect(order).toEqual([0, 1, 2]);
  });

  test("total disagreement leaves no ordering, rather than inventing one", () => {
    const h = rankAverage([3, 2, 1], [0.1, 0.5, 0.9]);
    expect(new Set(h).size).toBe(1);
  });

  test("a candidate the model cannot score keeps its fusion rank", () => {
    const h = rankAverage([5, null, 1], [0.9, 0.5, 0.1]);
    expect(h[1]).not.toBeNull();
    // Still ordered behind the compound both agree on.
    expect(h[0]).toBeGreaterThan(h[1]);
  });

  test("a candidate neither can score is left unranked rather than placed", () => {
    const h = rankAverage([null, 2], [null, 0.5]);
    expect(h[0]).toBeNull();
    expect(h[1]).not.toBeNull();
  });

  test("higher is always better, so it sorts like a similarity", () => {
    const h = rankAverage([1, 2, 3, 4], [0.1, 0.2, 0.3, 0.4]);
    for (let i = 1; i < h.length; i += 1) expect(h[i]).toBeGreaterThan(h[i - 1]);
  });

  test("modelScore sums only the weights of bits the model knows", () => {
    const model = { b: 0.5, w: { 3: 1.0, 7: -2.0 }, nBits: 2048 };
    expect(modelScore(model, [3])).toBeCloseTo(1.5, 6);
    expect(modelScore(model, [7])).toBeCloseTo(-1.5, 6);
    expect(modelScore(model, [3, 7])).toBeCloseTo(-0.5, 6);
    // An unseen bit contributes nothing rather than NaN.
    expect(modelScore(model, [999])).toBeCloseTo(0.5, 6);
  });

  test("modelScore and modelFor tolerate missing input", () => {
    expect(modelScore(null, [1])).toBeNull();
    expect(modelFor(null)).toBeNull();
    expect(modelFor("ZZZ_NOT_A_TARGET")).toBeNull();
  });

  test("a target with no model degrades instead of throwing", async () => {
    const rows = [{ smiles: "CCO", structuralSimilarity: 0.4 }];
    const got = await annotateHybridRank(rows, "ZZZ_NOT_A_TARGET");
    expect(got.available).toBe(false);
    expect(rows[0].structuralSimilarityHybrid).toBeUndefined();
    expect(got.reason).toMatch(/ZZZ_NOT_A_TARGET/);
  });

  test("malformed input never throws, because a ranking request depends on it", async () => {
    for (const bad of [null, undefined, [], "x"]) {
      await expect(annotateHybridRank(bad, "EGFR")).resolves.toBeDefined();
    }
  });

  test("pack info reports presence without throwing", () => {
    const info = rankingModelInfo();
    expect(typeof info.present).toBe("boolean");
    if (info.present) {
      expect(info.n_models).toBeGreaterThan(0);
      expect(info.fingerprint).toBe("morgan_r2_2048");
    }
  });

  test("a shipped model carries both class counts and a sparse weight map", () => {
    if (!rankingModelInfo().present) return;
    const m = modelFor("EGFR");
    if (!m) return;
    expect(m.n_actives).toBeGreaterThan(0);
    expect(m.n_negatives).toBeGreaterThan(0);
    expect(Object.keys(m.w).length).toBeGreaterThan(0);
    // Sparse: far fewer stored weights than the 2048-bit vector.
    expect(Object.keys(m.w).length).toBeLessThan(2048);
  });
});
