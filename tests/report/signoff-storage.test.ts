import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildCurrentReportSnapshot,
  matchesReportEvaluation,
  readReportSnapshot,
  rememberReportSnapshot,
  withSignOff,
  writeReportSnapshot,
} from "@/lib/report/session-snapshot";
import { createInitialState, wizardReducer } from "@/lib/wizard/reducer";

const signOff = {
  name: "Synthetic Inspector",
  certification: "TEST ONLY",
  date: "2026-11-21",
  signature: "Synthetic Inspector",
};

const loaded = wizardReducer(createInitialState(), { type: "load-demo" });
const evaluated = wizardReducer(loaded, { type: "run-evaluation" });
const current = buildCurrentReportSnapshot(evaluated, evaluated.ui.evaluatedAt)!;

describe("sign-off is scoped to the report that was evaluated", () => {
  beforeEach(() => {
    const backing = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => backing.get(key) ?? null,
      setItem: (key: string, value: string) => { backing.set(key, value); },
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("keeps partial and complete form entries when the same evaluation is saved again", () => {
    for (const fields of [{ ...signOff, signature: "" }, signOff]) {
      writeReportSnapshot(withSignOff(current, fields));
      rememberReportSnapshot(current);
      expect(readReportSnapshot()?.signOff).toEqual(fields);
    }
  });

  it("clears the previous sign-off when a new evaluation replaces the saved report", () => {
    writeReportSnapshot(withSignOff(current, signOff));
    rememberReportSnapshot({ ...current, evaluatedAt: "2026-11-22T01:00:00.000Z" });
    expect(readReportSnapshot()?.signOff).toBeUndefined();
  });

  it("does not transfer sign-off to changed results with a restored timestamp", () => {
    const changedReport = { ...current, readings: current.readings.slice(1) };
    writeReportSnapshot(withSignOff(current, signOff));
    expect(matchesReportEvaluation(readReportSnapshot(), changedReport)).toBe(false);
    rememberReportSnapshot(changedReport);
    expect(readReportSnapshot()?.signOff).toBeUndefined();
  });

  it("does not make an exportable report when only historical results were restored", () => {
    const historical = { ...evaluated, rows: [] };
    expect(buildCurrentReportSnapshot(historical, historical.ui.evaluatedAt)).toBeNull();
  });

  it("retains sign-off in the open app when storage writes fail and persists it once storage recovers", () => {
    const setItem = vi.spyOn(sessionStorage, "setItem");
    const save = setItem.getMockImplementation()!;
    setItem.mockImplementation(() => { throw new DOMException("Storage full", "QuotaExceededError"); });
    expect(writeReportSnapshot(withSignOff(current, signOff))).toBe(false);
    expect(rememberReportSnapshot(current)).toBe(false);
    expect(readReportSnapshot()?.signOff).toEqual(signOff);
    setItem.mockImplementation(save);
    expect(rememberReportSnapshot(current)).toBe(true);
    expect(readReportSnapshot()?.signOff).toEqual(signOff);
  });

  it("marks a saved report as historical after an edit clears current results", () => {
    const edited = wizardReducer(evaluated, { type: "set-metadata-field", field: "od", value: "200" });
    expect(matchesReportEvaluation(current, buildCurrentReportSnapshot(edited, edited.ui.evaluatedAt))).toBe(false);
  });
});
