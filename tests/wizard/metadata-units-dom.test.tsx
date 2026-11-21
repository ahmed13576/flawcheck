// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, useEffect, useReducer } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MetadataForm } from "@/components/wizard/metadata-form";
import { createInitialState, metadataProblems, wizardReducer, type WizardState } from "@/lib/wizard/reducer";

let host: HTMLDivElement;
let root: Root;
let seed: WizardState;
let latest: WizardState;
function Harness() {
  const [state, dispatch] = useReducer(wizardReducer, seed);
  useEffect(() => { latest = state; }, [state]);
  return <MetadataForm draft={state.ui.metadataDraft} metadataUnit={state.units.metadata}
    problems={metadataProblems(state.ui.metadataDraft)}
    onField={(field, value) => dispatch({ type: "set-metadata-field", field, value })}
    onMetadataUnit={unit => dispatch({ type: "set-metadata-unit", unit })} />;
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  seed = wizardReducer(createInitialState(), { type: "load-demo" });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
async function render() { await act(async () => root.render(<Harness />)); }
async function unit(label: string) {
  const button = [...host.querySelectorAll("button")].find(item => item.textContent === label)!;
  await act(async () => button.click());
}

describe("Metadata unit changes preserve inspection inputs", () => {
  it("round trips every geometric field without changing a guardband verdict", async () => {
    seed = wizardReducer(seed, { type: "set-row-cell", row: 1, header: "Measured_Thickness_mm", value: "19.9495" });
    const before = wizardReducer(seed, { type: "run-evaluation" });
    expect(before.results!.readings.find(item => item.readingId === "1")!.verdict).toBe("re_check");
    await render();
    for (const label of ["in", "mm", "mils", "mm", "in", "mils", "mm"]) await unit(label);
    for (const field of ["od", "tNominal", "fca", "tStructural", "gaugeUncertainty"] as const) {
      expect(Number(latest.ui.metadataDraft[field])).toBeCloseTo(Number(seed.ui.metadataDraft[field]), 12);
    }
    const after = wizardReducer(latest, { type: "run-evaluation" });
    expect(after.results!.summary).toEqual(before.results!.summary);
    expect(after.results!.readings.map(item => item.verdict)).toEqual(before.results!.readings.map(item => item.verdict));
    expect(after.results!.readings[0].tRequiredMm).toBeCloseTo(before.results!.readings[0].tRequiredMm, 12);
  });

  it("does not make a numeric prefix valid by switching units", async () => {
    seed = wizardReducer(seed, { type: "set-metadata-field", field: "tNominal", value: "20oops" });
    await render(); await unit("in");
    expect(latest.ui.metadataDraft.tNominal).toBe("20oops");
    expect(latest.units.metadata).toBe("mm");
    expect(metadataProblems(latest.ui.metadataDraft).length).toBeGreaterThan(0);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Correct the numeric fields");
  });

  it("keeps small valid decimal values valid instead of rounding to zero or exponent notation", async () => {
    seed = wizardReducer(seed, { type: "set-metadata-field", field: "fca", value: "0.0000001" });
    await render(); await unit("in");
    expect(Number(latest.ui.metadataDraft.fca)).toBeGreaterThan(0);
    expect(latest.ui.metadataDraft.fca).not.toMatch(/e/i);
    expect(metadataProblems(latest.ui.metadataDraft)).toHaveLength(0);
    await unit("mm");
    expect(Number(latest.ui.metadataDraft.fca)).toBeCloseTo(0.0000001, 16);
  });
});
