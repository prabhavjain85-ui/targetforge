/**
 * The discovery table's display limit.
 *
 * `passesEvidenceFloor` used to gate the ranked list, which kept it to a few
 * dozen rows as a side effect. It was removed as a ranking filter because on
 * the 151 training diseases it discarded 88.6% of the targets that went on to
 * acquire a drug for the disease, capping Stage 1 recall at 11.4% whatever the
 * ranking did. The sampled median list is now 820 rows, with one disease at
 * 7,661, and the page renders every row it is handed - so the length limit had
 * to become explicit rather than a by-product of a scientific filter.
 *
 * This mounts the real page with a seeded result, through the saved-state seam
 * the page already reads on mount, so the limit is tested as rendered rather
 * than asserted against the source text.
 */
import React from "react";
import { act } from "react-dom/test-utils";
import ReactDOM from "react-dom/client";
import { MemoryRouter } from "react-router-dom";

import * as historyService from "./historyService";
import TargetDiscoveryPage from "./TargetDiscoveryPage";

global.IS_REACT_ACT_ENVIRONMENT = true;

/** 140 rows, descending by noveltyScore, so the ordering is unambiguous. */
function makeRows(n) {
  return Array.from({ length: n }, (_, i) => ({
    ensemblId: `ENSG${String(i).padStart(11, "0")}`,
    symbol: `GENE${String(i).padStart(3, "0")}`,
    name: `gene ${i}`,
    overallScore: 0.9 - i / 1000,
    geneticScore: 0.5,
    somaticScore: 0.1,
    clinicalScore: 0,
    drugCount: 0,
    noveltyScore: 100 - i,
    evidenceScore: 100 - i,
    understudyScore: 50,
    progressionScore: 10,
    progressionInScope: true,
    publicationCount: 5,
    // Deliberately false on every row: these are exactly the targets the
    // evidence floor used to remove, and they must still render.
    passesFloor: false,
    highNovelty: false,
    wellEstablished: false,
    tdl: "Tbio",
    datatypeScores: {},
    datasourceScores: {},
    triageDimensions: {},
    evidenceSummary: "",
    explanation: "",
  }));
}

const TOTAL = 140;
const SHOWN = 50;

describe("the discovery table limits what it renders without hiding anything", () => {
  let container;
  let root;
  let spy;
  let fetchSpy;

  beforeEach(() => {
    spy = jest.spyOn(historyService, "getActiveState").mockImplementation((key) =>
      key === historyService.ACTIVE_STATE_KEYS.TARGET_DISCOVERY
        ? {
            query: "chronic myeloid leukemia",
            view: "novelty",
            profile: "novel_discovery",
            sort: { key: "noveltyScore", dir: "desc" },
            result: {
              disease: { id: "EFO_0000339", name: "chronic myeloid leukemia" },
              novelty: makeRows(TOTAL),
              established: [],
            },
          }
        : null
    );
    fetchSpy = jest
      .spyOn(global, "fetch")
      .mockResolvedValue({ ok: true, json: async () => ({}), text: async () => "{}" });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = ReactDOM.createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    spy.mockRestore();
    fetchSpy.mockRestore();
  });

  const render = () => {
    act(() => {
      root.render(
        <MemoryRouter>
          <TargetDiscoveryPage />
        </MemoryRouter>
      );
    });
    return container;
  };

  /**
   * Scoped to the discovery table. The page renders other tables - the triage
   * matrix among them - so a bare `tbody tr` selector counted eight extra rows
   * and made the limit of 50 look like 58.
   */
  const discoveryRows = () => container.querySelectorAll(".discovery-table tbody tr");

  const renderedSymbols = () =>
    [...discoveryRows()]
      .map((tr) => tr.querySelector("td")?.textContent || "")
      .filter(Boolean);

  test("it renders the top of the ranking, not every row", () => {
    render();
    const rows = discoveryRows();
    expect(rows.length).toBe(SHOWN);
    // And it is the TOP of the ranking, in order - not an arbitrary slice.
    const syms = renderedSymbols();
    expect(syms[0]).toContain("GENE000");
    expect(syms[syms.length - 1]).toContain(`GENE${String(SHOWN - 1).padStart(3, "0")}`);
  });

  test("rows that fail the evidence floor still render", () => {
    // The whole point of removing the floor as a filter. Every seeded row has
    // passesFloor false, so if the floor were still gating, the table would be
    // empty and the empty state would claim no target passed a threshold.
    render();
    expect(discoveryRows().length).toBeGreaterThan(0);
    expect(container.textContent).not.toMatch(/passed the evidence threshold/i);
  });

  test("the remainder is reachable and described as ranked below, not excluded", () => {
    render();
    const text = container.textContent || "";
    expect(text).toContain(`Show all ${TOTAL} ranked targets`);
    expect(text).toMatch(/they are not excluded/i);
    expect(text).toContain(`The remaining ${TOTAL - SHOWN}`);
  });

  test("the control reveals the rest, and can be reversed", () => {
    render();
    const showAll = [...container.querySelectorAll("button")].find((b) =>
      /Show all \d+ ranked targets/.test(b.textContent || "")
    );
    expect(showAll).toBeDefined();
    act(() => {
      showAll.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(discoveryRows().length).toBe(TOTAL);

    const showTop = [...container.querySelectorAll("button")].find((b) =>
      /Show top \d+ only/.test(b.textContent || "")
    );
    expect(showTop).toBeDefined();
    act(() => {
      showTop.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(discoveryRows().length).toBe(SHOWN);
  });

  test("the count chip reports the full list, so the limit hides no total", () => {
    render();
    expect(container.textContent).toContain(`No drug for this disease · ${TOTAL}`);
  });

  test("the table shows the score it is actually sorted by, first among the scores", () => {
    // Before this column existed, every score column was something to inspect
    // and none of them was the ordering: a user could sort by "Understudy" and
    // replace an ordering they had no way to see. It goes first so the number
    // that ordered the rows is the first one read.
    render();
    const headers = [...container.querySelectorAll(".discovery-table thead th")].map((th) =>
      (th.textContent || "").replace(/[▲▼↕]/g, "").trim()
    );
    expect(headers[0]).toBe("Target / gene");
    expect(headers[1]).toContain("Evidence score");
    const scoreCols = headers.filter((h) =>
      /Evidence score|Understudy|Progression|Publications/.test(h)
    );
    expect(scoreCols[0]).toContain("Evidence score");

    // And it renders the row's evidenceScore, not some other score.
    const firstCells = [...container.querySelectorAll(".discovery-table tbody tr")][0]
      .querySelectorAll("td");
    expect(firstCells[1].textContent.trim()).toBe("100.0");
  });

  test("the evidence chip quotes the shared constant, not its own number", () => {
    const { MEASURED, SCORE_CHIPS } = require("./shared/validationCopy");
    expect(SCORE_CHIPS.evidence).toContain(MEASURED.attention.publicationsPlusBiology);
    // The figure was measured on the globally-undrugged cohort while this list
    // is the disease-undrugged one, so the chip has to say which.
    expect(SCORE_CHIPS.evidence).toMatch(/no approved or clinical\s+drug anywhere in 2021/);
    expect(SCORE_CHIPS.evidence).toMatch(/not a measure of novelty/i);
    // The prior-chemistry column is gone and must not come back with it.
    expect(SCORE_CHIPS.tractability).toBeUndefined();
  });
});
