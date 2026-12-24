/**
 * The fragments library's validation warning.
 *
 * Task 22 found that no ranker — the shipped one included — recovers
 * post-cutoff fragment hits better than a random control. The library stays
 * available, so the warning is the only thing standing between a user and the
 * assumption that a ranked fragment table means something.
 *
 * It is pinned here as RENDERED, not as source text, and specifically at
 * selection time: a warning that only appears under the results arrives after a
 * user has already spent a screen and is reading the ranking.
 */
import React from "react";
import { act } from "react-dom/test-utils";
import ReactDOM from "react-dom/client";

import LibraryScreenPanel from "./LibraryScreenPanel";
import fragmentEvidence from "./shared/fragmentEvidence.generated.json";

global.IS_REACT_ACT_ENVIRONMENT = true;

const LIBRARIES = [
  { id: "approved", label: "Approved drugs", description: "d", source: "s", license: "CC BY-SA", approxCount: 10 },
  { id: "fragments", label: "Fragments (Rule of Three)", description: "d", source: "s", license: "CC BY-SA", approxCount: 8323 },
];

function render(props = {}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = ReactDOM.createRoot(container);
  act(() => {
    root.render(
      <LibraryScreenPanel
        protein={{ id: "1M17", queryName: "EGFR" }}
        libraries={LIBRARIES}
        libraryId="approved"
        setLibraryId={() => {}}
        running={false}
        progress={null}
        error={null}
        result={null}
        onRun={() => {}}
        onCancel={() => {}}
        {...props}
      />
    );
  });
  return { container, root };
}

describe("fragment validation warning", () => {
  test("is absent for a drug library", () => {
    const { container, root } = render({ libraryId: "approved" });
    expect(container.querySelector(".library-warning")).toBeNull();
    act(() => root.unmount());
  });

  test("appears as soon as the fragments library is selected, before any screen is run", () => {
    const { container, root } = render({ libraryId: "fragments", result: null });
    const warn = container.querySelector(".library-warning");
    expect(warn).toBeTruthy();
    expect(warn.textContent).toMatch(/not validated/i);
    act(() => root.unmount());
  });

  test("states the measured figures rather than a vague caveat", () => {
    const { container, root } = render({ libraryId: "fragments" });
    const text = container.querySelector(".library-warning").textContent;
    const r = fragmentEvidence.retrospective;
    expect(r).toBeTruthy();
    // The shipped figure and the control it failed to beat must both be shown,
    // because either one alone is uninformative.
    expect(text).toContain(r.shippedRankingRocAuc.toFixed(4));
    expect(text).toContain(r.randomControlRocAuc.toFixed(4));
    expect(text).toMatch(/no better than chance/i);
    act(() => root.unmount());
  });

  test("says the negative reflects a small panel, not a proven impossibility", () => {
    const { container, root } = render({ libraryId: "fragments" });
    const text = container.querySelector(".library-warning").textContent;
    expect(text).toMatch(/not been demonstrated|cannot work/i);
    act(() => root.unmount());
  });

  test("tells the user what the library is for instead", () => {
    const { container, root } = render({ libraryId: "fragments" });
    expect(container.querySelector(".library-warning").textContent).toMatch(
      /explore chemistry, not to decide what binds/i
    );
    act(() => root.unmount());
  });

  test("the underlying evidence asset records that nothing beat the control", () => {
    expect(fragmentEvidence.retrospective.anyRankerBeatRandom).toBe(false);
  });
});
