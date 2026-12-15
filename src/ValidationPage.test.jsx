import React from "react";
import { act } from "react-dom/test-utils";
import ReactDOM from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import ValidationPage from "./ValidationPage";

global.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The /validation page is the public record of how every score performs, so
 * it is rendered here rather than only checked as source text.
 */
describe("ValidationPage", () => {
  let container;
  let root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = ReactDOM.createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function render() {
    act(() => {
      root.render(
        <MemoryRouter>
          <ValidationPage />
        </MemoryRouter>
      );
    });
    return container.textContent;
  }

  test("renders all three sections", () => {
    const text = render();
    expect(text).toMatch(/Target scores/);
    expect(text).toMatch(/Compound triage/);
    expect(text).toMatch(/Docking/);
  });

  test("shows the held-out figures for each target score", () => {
    const text = render();
    for (const n of ["0.610", "0.675", "0.666", "0.485"]) {
      expect(text).toContain(n);
    }
    expect(text).toContain("222,191");
    expect(text).toContain("5,153 positives");
    expect(text).toContain("2.3%");
  });

  test("reports the removed formula as below chance rather than omitting it", () => {
    const text = render();
    expect(text).toContain("0.337");
    expect(text).toContain("0.106");
    expect(text).toMatch(/below chance/i);
    expect(text).toMatch(/has been removed/i);
  });

  test("states that heuristic-v2 does not predict binding or activity", () => {
    const text = render();
    expect(text).toContain("0.662");
    expect(text).toContain("0.523");
    expect(text).toMatch(/drug-likeness and liability filter/i);
    expect(text).toMatch(/does not predict binding or activity/i);
  });

  test("reports docking honestly, including the disabled engine", () => {
    const text = render();
    expect(text).toContain("10/11");
    expect(text).toContain("15/25");
    expect(text).toContain("−0.291");
    expect(text).toMatch(/remains disabled/i);
  });

  test("says plainly that the progression model is largely a publication proxy", () => {
    const text = render();
    expect(text).toMatch(/publication-count proxy/i);
  });

  test("names the generating commit and a source file per section", () => {
    const text = render();
    expect(text).toMatch(/commit/i);
    // target scores, repurposing, attention control, cancer stratification, neglect screen,
    // tractability, triage, docking.
    expect(container.querySelectorAll(".validation-source").length).toBe(8);
    expect(text).toContain("benchmark/docking/results/task3_novelty_validation.json");
    expect(text).toContain("benchmark/docking/results/task4_attention_control.json");
    expect(text).toContain("benchmark/docking/results/task8_tractability.json");
    expect(text).not.toMatch(/Source:s*undefined/);
  });

  test("reports the attention control, including the part that fails", () => {
    const text = render();
    expect(text).toMatch(/Do the biology scores beat counting papers/i);
    // The nested models and the paired delta.
    for (const n of ["0.682", "0.621", "+0.016", "+0.010", "+0.022", "+0.005"]) {
      expect(text).toContain(n);
    }
    // And the stricter clustered bootstrap. On the 22-disease panel this was
    // where PR-AUC stopped excluding zero and the page had to say so; on 300
    // both intervals exclude it, and what the page must still show is the
    // clustered figures and the negative result for biology on its own.
    expect(text).toContain("+0.005 to +0.027");
    expect(text).toContain("147 independence groups");
    expect(text).toContain("−0.045");
    expect(text).toMatch(/WORSE than counting papers/);
    expect(text).toMatch(/addition to attention and nothing else/i);
  });

  test("carries no promotional adjectives", () => {
    const text = render().toLowerCase();
    for (const word of ["powerful", "cutting-edge", "state-of-the-art", "revolutionary", "best-in-class"]) {
      expect(text).not.toContain(word);
    }
  });

  test("reports Task 8 as a negative result, not as a win", () => {
    const text = render();
    expect(text).toMatch(/Does anything else beat counting papers/i);
    for (const n of ["0.666", "0.765", "0.601", "+0.000"]) {
      expect(text).toContain(n);
    }
    // The headline is stronger than the earlier null: the gene properties make
    // the ranking worse, with an interval excluding zero.
    expect(text).toMatch(/make the ranking worse/i);
    expect(text).toContain("−0.016");
    // And the prior-chemistry score that shipped on the 22-disease panel is
    // reported as withdrawn, with the gate that excluded its features, rather
    // than quietly dropped from the page.
    expect(text).toMatch(/were withdrawn/i);
    expect(text).toContain("69.0%");
    expect(text).toMatch(/rather than reshipped on a lowered gate/i);
  });

  test("reports the oncology scope limit as a measured negative, not as underpowered", () => {
    const text = render();
    expect(text).toMatch(/Is that an oncology result/i);
    // "Underpowered to tell" was the honest answer on one non-cancer disease
    // and is no longer true on 89 of them. The page must not make that claim,
    // because it reads as weaker than what was actually measured. The word
    // itself is allowed — the copy says the question is "now measured rather
    // than underpowered", which is the correction, not the claim — so what is
    // banned is the verdict phrasing.
    expect(text).not.toMatch(/underpowered to tell/i);
    expect(text).not.toMatch(/is underpowered/i);
    expect(text).toMatch(/measured rather than\s+underpowered/i);
    expect(text).toMatch(/does not hold/i);
    expect(text).toMatch(/tested, and negative/i);
    // The cancer stratum.
    expect(text).toContain("+0.044");
    expect(text).toContain("111,248");
    // The non-cancer stratum, with the interval that includes zero and the
    // sample size that makes the null informative.
    expect(text).toContain("110,943");
    expect(text).toContain("+0.003");
    expect(text).toContain("2,895 positives");
    expect(text).toMatch(/includes zero/i);
  });

  test("discloses the IDG/Pharos prior art and the screen scope mismatch", () => {
    const text = render();
    expect(text).toMatch(/not original to TargetForge/i);
    expect(text).toMatch(/Illuminating the Druggable Genome/);
    for (const t of ["Tclin", "Tchem", "Tbio", "Tdark"]) {
      expect(text).toContain(t);
    }
    expect(text).toMatch(/cannot establish that a target is unpursued/i);
    expect(text).toMatch(/two axes disagree about scope/i);
    expect(text).toContain("6.0%");
  });

  test("no longer advertises the removed hypothesis module", () => {
    const text = render().toLowerCase();
    expect(text).not.toMatch(/hypothesis testing/);
    expect(text).not.toMatch(/hypothesis evaluator/);
  });
});
