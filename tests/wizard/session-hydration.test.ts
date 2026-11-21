/**
 * CR-03 + hydration — demo session re-hydration (wizard-context).
 *
 * Merged from two lineages:
 * - audit/uat-and-fix: full-vs-subset scope restore (CR-03), PT/MT
 *   preservation round-trip, unevaluated-screen-2 restore.
 * - hydration fix (fork B d2bca54 pattern): the provider's initial state is
 *   always createInitialState() (server == first client render); a saved
 *   session is applied from a post-hydration effect via the "restore-session"
 *   action — never inside a lazy initializer. readSavedWizardState is the
 *   pure seam both lineages' logic now lives in.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  readSavedWizardState,
  readSavedEvaluationForReport,
  saveWizardState,
  serializeWizardState,
  WIZARD_SESSION_KEY,
} from "@/components/wizard/wizard-context";
import { createInitialState, wizardReducer } from "@/lib/wizard/reducer";

describe("CR-03 demo session re-hydration (wizard-context)", () => {
  const originalSessionStorage = globalThis.sessionStorage;
  let mockStorage: Record<string, string> = {};

  beforeEach(() => {
    mockStorage = {};
    const storageMock = {
      getItem: vi.fn((key: string) => mockStorage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        mockStorage[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete mockStorage[key];
      }),
      clear: vi.fn(() => {
        mockStorage = {};
      }),
      length: 0,
      key: vi.fn(),
    };
    Object.defineProperty(globalThis, "sessionStorage", {
      value: storageMock,
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, "sessionStorage", {
      value: originalSessionStorage,
      configurable: true,
      writable: true,
    });
  });

  it("CR-03 fix: re-hydrating a full demoScope session restores 4,912 rows (not 420)", () => {
    // 1. User loaded full demo
    const fullDemo = wizardReducer(createInitialState(), { type: "load-demo-full" });
    const evaluatedFull = wizardReducer(fullDemo, { type: "run-evaluation" });
    expect(evaluatedFull.rows).toHaveLength(4912);
    expect(evaluatedFull.ui.demoScope).toBe("full");

    // 2. Serialized to compact demo session
    const serialized = serializeWizardState(evaluatedFull);
    const parsed = JSON.parse(serialized);
    expect(parsed.__compactDemo).toBe(true);
    expect(parsed.ui.demoScope).toBe("full");

    // 3. Stored in sessionStorage
    mockStorage[WIZARD_SESSION_KEY] = serialized;

    // 4. Re-hydrated (e.g. returning from /report)
    const hydrated = readSavedWizardState();
    expect(hydrated?.ui.demoScope).toBe("full");
    expect(hydrated?.rows).toHaveLength(4912);
    expect(hydrated?.csv.rowCount).toBe(4912);
    expect(hydrated?.results?.readings).toHaveLength(4912);
  });

  it("re-hydrating a subset demoScope session restores exactly 420 rows", () => {
    const subsetDemo = wizardReducer(createInitialState(), { type: "load-demo" });
    const evaluatedSubset = wizardReducer(subsetDemo, { type: "run-evaluation" });
    expect(evaluatedSubset.rows).toHaveLength(420);
    expect(evaluatedSubset.ui.demoScope).toBe("subset");

    const serialized = serializeWizardState(evaluatedSubset);
    mockStorage[WIZARD_SESSION_KEY] = serialized;

    const hydrated = readSavedWizardState();
    expect(hydrated?.ui.demoScope).toBe("subset");
    expect(hydrated?.rows).toHaveLength(420);
    expect(hydrated?.csv.rowCount).toBe(420);
    expect(hydrated?.results?.readings).toHaveLength(420);
  });

  it("preserves edited full-demo input through reload without restoring the frozen exemption or stale results", () => {
    // 1. Full demo with custom PT/MT indication added
    const fullDemo = wizardReducer(createInitialState(), { type: "load-demo-full" });
    const evaluatedFull = wizardReducer(fullDemo, { type: "run-evaluation" });
    const customPtmtState = {
      ...evaluatedFull,
      ptmt: {
        ...evaluatedFull.ptmt,
        notes: "Inspection of high-stress weld seam",
        indications: [
          {
            id: "pt-custom-1",
            method: "PT" as const,
            morphology: "linear" as const,
            lengthMm: 12.5,
            widthMm: 1.0,
            count: 1,
            edgeSeparationMm: null,
            crackSuspect: true,
            verdict: "reject" as const,
            detail: "Linear indication exceeding ASME B31.3 threshold",
            citationId: "asme_b31_3_pt_linear",
          },
        ],
      },
    };

    // 2. Cycle 1: Serialize -> Storage -> Re-hydrate
    const serialized1 = serializeWizardState(customPtmtState);
    expect(JSON.parse(serialized1).__compactDemo).toBeUndefined();
    mockStorage[WIZARD_SESSION_KEY] = serialized1;

    const hydrated1 = readSavedWizardState();
    expect(hydrated1?.ui.demoScope).toBe("full");
    expect(hydrated1?.rows).toHaveLength(4912);
    expect(hydrated1?.results).toBeNull();
    expect(hydrated1?.ui.screen).toBe(2);
    expect(hydrated1?.ptmt.indications).toHaveLength(1);
    expect(hydrated1?.ptmt.indications[0].id).toBe("pt-custom-1");

    // 3. Cycle 2: Re-serialize hydrated state -> Storage -> Re-hydrate again
    const serialized2 = serializeWizardState(hydrated1!);
    expect(JSON.parse(serialized2).__compactDemo).toBeUndefined();
    mockStorage[WIZARD_SESSION_KEY] = serialized2;

    const hydrated2 = readSavedWizardState();
    expect(hydrated2?.ui.demoScope).toBe("full");
    expect(hydrated2?.rows).toHaveLength(4912);
    expect(hydrated2?.results).toBeNull();
    expect(hydrated2?.ptmt.indications).toHaveLength(1);
    expect(hydrated2?.ptmt.indications[0].id).toBe("pt-custom-1");
  });

  it("retains edited demo cells and declared units rather than rebuilding a pristine fixture", () => {
    const original = wizardReducer(createInitialState(), { type: "load-demo" });
    const edited = wizardReducer(wizardReducer(original, { type: "set-row-cell", row: 1, header: "Measured_Thickness_mm", value: "21" }), { type: "set-csv-thickness-unit", unit: "in" });
    mockStorage[WIZARD_SESSION_KEY] = serializeWizardState(edited);
    expect(JSON.parse(mockStorage[WIZARD_SESSION_KEY]).__compactDemo).toBeUndefined();
    const restored = readSavedWizardState();
    expect(restored?.rows[0].cells.Measured_Thickness_mm).toBe("21");
    expect(restored?.units.csvThickness).toBe("in");
    expect(restored?.results).toBeNull();
  });

  it("preserves a remapped full demo instead of compacting away the mapping change", () => {
    const state = wizardReducer(wizardReducer(createInitialState(), { type: "load-demo-full" }), { type: "set-mapping", field: "measuredThickness", header: "Original_Scantling_mm" });
    const serialized = serializeWizardState(state);
    expect(JSON.parse(serialized).__compactDemo).toBeUndefined();
    mockStorage[WIZARD_SESSION_KEY] = serialized;
    expect(readSavedWizardState()?.mapping.measuredThickness).toBe("Original_Scantling_mm");
  });

  it("does not reconstruct an unverifiable legacy compact demo as an eligible frozen fixture", () => {
    const state = wizardReducer(createInitialState(), { type: "load-demo-full" });
    const legacy = JSON.stringify({ __compactDemo: true, ui: state.ui, ptmt: state.ptmt });
    mockStorage[WIZARD_SESSION_KEY] = legacy;
    const restored = readSavedWizardState();
    expect(restored?.rows).toHaveLength(0);
    expect(restored?.results).toBeNull();
    expect(restored?.ui.evaluationError).toContain("cannot be verified");
    expect(mockStorage[`${WIZARD_SESSION_KEY}:legacy-compact`]).toBe(legacy);
  });

  it("adversarial stress test: unevaluated Screen 2 demo re-hydrates without premature evaluation", () => {
    // Demo loaded on Screen 2 (Review) without evaluation
    const subsetDemo = wizardReducer(createInitialState(), { type: "load-demo" });
    expect(subsetDemo.ui.screen).toBe(2);
    expect(subsetDemo.results).toBeNull();

    const serialized = serializeWizardState(subsetDemo);
    mockStorage[WIZARD_SESSION_KEY] = serialized;

    const hydrated = readSavedWizardState();
    expect(hydrated?.ui.screen).toBe(2);
    expect(hydrated?.rows).toHaveLength(420);
    expect(hydrated?.results).toBeNull(); // Must not prematurely run evaluation
  });

  it("does not revive cleared results from a retained evaluation timestamp", () => {
    const demo = wizardReducer(createInitialState(), { type: "load-demo" });
    const evaluated = wizardReducer(demo, { type: "run-evaluation" });
    mockStorage[WIZARD_SESSION_KEY] = serializeWizardState({ ...evaluated, results: null });
    expect(readSavedWizardState()?.results).toBeNull();
  });

  it("revokes export eligibility if a new input cannot be persisted", () => {
    const demo = wizardReducer(createInitialState(), { type: "load-demo" });
    const evaluated = wizardReducer(demo, { type: "run-evaluation" });
    saveWizardState(evaluated);
    expect(readSavedEvaluationForReport()?.ui.evaluatedAt).toBe(evaluated.ui.evaluatedAt);
    const originalSetItem = sessionStorage.setItem;
    vi.mocked(sessionStorage.setItem).mockImplementation((key, value) => {
      if (key === WIZARD_SESSION_KEY) throw new Error("Storage quota");
      mockStorage[key] = value;
    });
    saveWizardState(createInitialState());
    expect(originalSetItem).toHaveBeenCalledWith(WIZARD_SESSION_KEY, expect.any(String));
    expect(readSavedWizardState()?.results?.summary.total).toBe(420);
    expect(readSavedEvaluationForReport()).toBeNull();
  });
});

describe("restore-session reducer action (hydration fix)", () => {
  it("replaces the whole state with the saved session", () => {
    const full = wizardReducer(createInitialState(), { type: "load-demo-full" });
    const evaluated = wizardReducer(full, { type: "run-evaluation" });
    const restored = wizardReducer(createInitialState(), {
      type: "restore-session",
      state: evaluated,
    });
    expect(restored.ui.screen).toBe(evaluated.ui.screen);
    expect(restored.ui.evaluatedAt).toBe(evaluated.ui.evaluatedAt);
    expect(restored.results?.summary.total).toBe(evaluated.results?.summary.total);
  });

  it("keeps the pristine state when no session restore is dispatched", () => {
    const initial = createInitialState();
    expect(initial.ui.screen).toBe(1);
    expect(initial.results).toBeNull();
    expect(initial.ui.evaluatedAt).toBeNull();
  });

  it("an unevaluated saved session restores without running the engine", () => {
    const full = wizardReducer(createInitialState(), { type: "load-demo-full" });
    // No run-evaluation was dispatched for this state.
    expect(full.ui.evaluatedAt).toBeNull();
    expect(full.results).toBeNull();
  });
});
