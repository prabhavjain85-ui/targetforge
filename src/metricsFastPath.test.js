/**
 * The rank-counting fast path for bootstrapped AUCs.
 *
 * Every bootstrap interval in the benchmark now goes through this instead of
 * sorting a fresh copy of the resample. That was necessary - at 469k held-out
 * rows and 2000 resamples the sorting path is hours, against under three
 * minutes for this one - but it means a discrepancy here moves published
 * confidence intervals with nothing on the surface to show it.
 *
 * So the bar is not "close". These check the fast path returns the *same
 * double* as `rocAuc` and `prAuc`, including on resamples, which is where
 * ties and repeated rows make the two implementations most likely to diverge.
 */
import {
  accumulateRank,
  buildRankIndex,
  createAucAccumulator,
  finishRocPrAuc,
  mulberry32,
  prAuc,
  rocAuc,
} from "../server/benchmark/metrics";

/** Score both ways over a chosen set of row indices. */
function bothWays(labels, scores, idx) {
  const slowLabels = idx.map((j) => labels[j]);
  const slowScores = idx.map((j) => scores[j]);
  const { ranks, nRanks } = buildRankIndex(scores);
  const acc = createAucAccumulator(nRanks);
  for (const j of idx) accumulateRank(acc, ranks[j], labels[j] === 1);
  const fast = finishRocPrAuc(acc);
  return {
    slow: { roc: rocAuc(slowLabels, slowScores), pr: prAuc(slowLabels, slowScores) },
    fast,
  };
}

const allOf = (n) => Array.from({ length: n }, (_, i) => i);

describe("the fast path returns the same numbers as sorting", () => {
  test("on continuous scores with no ties", () => {
    const rng = mulberry32(1);
    const n = 2000;
    const labels = Array.from({ length: n }, () => (rng() < 0.08 ? 1 : 0));
    const scores = labels.map((y) => (y ? 0.6 : 0.4) + rng() * 0.5);
    const { slow, fast } = bothWays(labels, scores, allOf(n));
    expect(fast.roc).toBe(slow.roc);
    expect(fast.pr).toBe(slow.pr);
  });

  test("on heavily tied scores, where tie groups decide the answer", () => {
    // Real Open Targets scores are mostly exact zeros, so the tied case is
    // the normal case here, not the edge case.
    const rng = mulberry32(2);
    const n = 3000;
    const labels = Array.from({ length: n }, () => (rng() < 0.1 ? 1 : 0));
    const scores = Array.from({ length: n }, () => Math.round(rng() * 4) / 4);
    const { slow, fast } = bothWays(labels, scores, allOf(n));
    expect(fast.roc).toBe(slow.roc);
    expect(fast.pr).toBe(slow.pr);
  });

  test("on every score identical", () => {
    const labels = [1, 0, 1, 0, 0];
    const scores = [0.5, 0.5, 0.5, 0.5, 0.5];
    const { slow, fast } = bothWays(labels, scores, allOf(5));
    expect(fast.roc).toBe(slow.roc);
    expect(fast.pr).toBe(slow.pr);
  });

  test("across 50 bootstrap resamples", () => {
    const rng = mulberry32(3);
    const n = 4000;
    const labels = Array.from({ length: n }, () => (rng() < 0.06 ? 1 : 0));
    const scores = Array.from({ length: n }, () => Math.round(rng() * 20) / 20);
    for (let b = 0; b < 50; b += 1) {
      const idx = Array.from({ length: n }, () => Math.floor(rng() * n));
      const { slow, fast } = bothWays(labels, scores, idx);
      if (slow.roc === null) continue;
      expect({ b, roc: fast.roc, pr: fast.pr }).toEqual({
        b,
        roc: slow.roc,
        pr: slow.pr,
      });
    }
  });

  test("non-finite scores rank last, as the sorting path treats them", () => {
    const labels = [1, 0, 1, 0];
    const scores = [0.9, Number.NaN, 0.1, undefined];
    const { slow, fast } = bothWays(labels, scores, allOf(4));
    expect(fast.roc).toBe(slow.roc);
    expect(fast.pr).toBe(slow.pr);
  });
});

describe("the accumulator is safe to reuse", () => {
  test("a second pass is unaffected by the first", () => {
    const labels = [1, 0, 1, 0, 1, 0];
    const scores = [0.9, 0.8, 0.7, 0.6, 0.5, 0.4];
    const { ranks, nRanks } = buildRankIndex(scores);
    const acc = createAucAccumulator(nRanks);

    for (let i = 0; i < labels.length; i += 1) {
      accumulateRank(acc, ranks[i], labels[i] === 1);
    }
    const first = finishRocPrAuc(acc);

    for (let i = 0; i < labels.length; i += 1) {
      accumulateRank(acc, ranks[i], labels[i] === 1);
    }
    const second = finishRocPrAuc(acc);
    expect(second).toEqual(first);
  });

  test("a degenerate resample clears the buffers rather than poisoning the next", () => {
    // All-negative resamples happen and are skipped. If finishing one left
    // counts behind, the next resample would silently include them.
    const labels = [1, 0, 0, 0];
    const scores = [0.9, 0.5, 0.3, 0.1];
    const { ranks, nRanks } = buildRankIndex(scores);
    const acc = createAucAccumulator(nRanks);

    accumulateRank(acc, ranks[1], false);
    accumulateRank(acc, ranks[2], false);
    const degenerate = finishRocPrAuc(acc);
    expect(degenerate).toEqual({ roc: null, pr: null });

    for (let i = 0; i < labels.length; i += 1) {
      accumulateRank(acc, ranks[i], labels[i] === 1);
    }
    expect(finishRocPrAuc(acc).roc).toBe(rocAuc(labels, scores));
  });
});

describe("the ranking itself", () => {
  test("ranks descend with score, and equal scores share a rank", () => {
    const { ranks, nRanks } = buildRankIndex([0.1, 0.9, 0.5, 0.9]);
    expect(ranks[1]).toBe(0);
    expect(ranks[3]).toBe(0);
    expect(ranks[2]).toBe(1);
    expect(ranks[0]).toBe(2);
    expect(nRanks).toBe(3);
  });
});
