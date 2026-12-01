/**
 * Merging bootstrap clusters into independence groups.
 *
 * This exists to stop the disease-clustered bootstrap from counting a parent
 * disease term and its child as two independent clusters. Getting it wrong in
 * the obvious direction - pooling rows that should stay apart, or dropping
 * rows during the merge - would narrow or shift every published interval, so
 * the properties below are about row conservation and about what must NOT be
 * pooled.
 */
import { mergeClustersByGroup } from "../server/benchmark/metrics";

const c = (name, group, labels, scores) => ({
  disease_name: name,
  group,
  labels,
  M1: scores,
});

describe("merging clusters by independence group", () => {
  test("diseases in one group become one cluster", () => {
    const merged = mergeClustersByGroup([
      c("glioma", 0, [1, 0], [0.9, 0.1]),
      c("astrocytoma", 0, [0], [0.5]),
      c("asthma", 1, [1], [0.7]),
    ]);
    expect(merged).toHaveLength(2);
    const big = merged.find((m) => m.n_diseases_in_group === 2);
    expect(big.labels).toEqual([1, 0, 0]);
    expect(big.M1).toEqual([0.9, 0.1, 0.5]);
    expect(big.disease_name).toBe("glioma + astrocytoma");
  });

  test("no row is lost or duplicated", () => {
    const input = [
      c("a", 0, [1, 0, 1], [0.1, 0.2, 0.3]),
      c("b", 0, [0], [0.4]),
      c("d", 2, [1, 1], [0.6, 0.7]),
      c("e", 2, [0, 0], [0.8, 0.9]),
    ];
    const before = input.reduce((n, x) => n + x.labels.length, 0);
    const merged = mergeClustersByGroup(input);
    expect(merged.reduce((n, x) => n + x.labels.length, 0)).toBe(before);
    expect(merged.flatMap((m) => m.M1).sort()).toEqual(
      input.flatMap((m) => m.M1).sort()
    );
  });

  test("every score key is concatenated, not just the ones we thought of", () => {
    // Tasks carry different model keys. A merger that only knew about `M1`
    // would leave the others misaligned with the labels, which is worse than
    // dropping them.
    const merged = mergeClustersByGroup([
      { disease_name: "a", group: 0, labels: [1], M0: [0.1], M5: [0.2] },
      { disease_name: "b", group: 0, labels: [0], M0: [0.3], M5: [0.4] },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].M0).toEqual([0.1, 0.3]);
    expect(merged[0].M5).toEqual([0.2, 0.4]);
    expect(merged[0].labels).toHaveLength(merged[0].M0.length);
  });

  test("a cluster with no group stays on its own", () => {
    // The dangerous failure: treating "no group" as one shared group would
    // pool unrelated diseases into a single cluster and collapse the
    // interval. Each ungrouped disease must remain its own cluster.
    const merged = mergeClustersByGroup([
      { disease_name: "a", labels: [1], M1: [0.1] },
      { disease_name: "b", labels: [0], M1: [0.2] },
      { disease_name: "c", group: null, labels: [1], M1: [0.3] },
    ]);
    expect(merged).toHaveLength(3);
  });

  test("group 0 is a real group, not a missing one", () => {
    // `independence_group` is zero-based, so a falsy check would send every
    // member of group 0 into the ungrouped path.
    const merged = mergeClustersByGroup([
      c("a", 0, [1], [0.1]),
      c("b", 0, [0], [0.2]),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0].n_diseases_in_group).toBe(2);
  });

  test("ungrouped clusters pass through unchanged", () => {
    const one = c("a", 3, [1], [0.1]);
    const merged = mergeClustersByGroup([one]);
    expect(merged[0]).toBe(one);
    expect(merged[0].n_diseases_in_group).toBeUndefined();
  });

  test("merging cannot increase the cluster count", () => {
    const input = [c("a", 0, [1], [0.1]), c("b", 1, [0], [0.2]), c("x", 0, [1], [0.3])];
    expect(mergeClustersByGroup(input).length).toBeLessThanOrEqual(input.length);
  });
});
