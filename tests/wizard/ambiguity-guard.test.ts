import { describe, expect, it, vi } from "vitest";
import { blockingChecks, createInitialState, wizardReducer, type WizardState } from "@/lib/wizard/reducer";
import { createDemoSession, unchangedDemoScope } from "@/lib/demo/demo-scenario";

const full = () => wizardReducer(createInitialState(), { type: "load-demo-full" });
const ambiguousCsv = "Reading_ID,Tank,Grid_Position,Measured_Thickness_mm,Measurement_Date\na,T,A1,8,2024-01-01\nb,T,A1,12,2024-01-01\nc,T,A1,10,2024-01-01\nd,T,A1,9,2025-01-01";

describe("fresh import guard and exact demo privilege", () => {
  it("blocks the real ambiguous upload even if cached UI issues were cleared", () => {
    const baseline = full();
    const parsed = wizardReducer(createInitialState(), { type: "parse-file", filename: "synthetic.csv", content: ambiguousCsv });
    const state: WizardState = { ...parsed, metadata: baseline.metadata, ui: { ...parsed.ui, metadataDraft: baseline.ui.metadataDraft, rowIssues: [] } };
    const engine = vi.fn();
    expect(blockingChecks(state).rowErrors).toBeGreaterThan(0);
    wizardReducer(state, { type: "run-evaluation", evaluateFn: engine });
    expect(engine).not.toHaveBeenCalled();
  });

  it("permits only the exact full fixture and keeps its historical results with a warning", () => {
    const state = full();
    expect(unchangedDemoScope(state)).toBe("full");
    expect(blockingChecks(state).rowErrors).toBe(0);
    expect(blockingChecks(state).rowWarnings).toBeGreaterThan(0);
    const result = wizardReducer(state, { type: "run-evaluation" }).results;
    expect(result?.summary).toMatchObject({ total: 4912, accept: 27, reCheck: 812, fail: 4073 });
  });

  it("blocks duplicate source headers that would silently shadow measurements or point identities", () => {
    for (const duplicate of ["Measured_Thickness_mm", "Grid_Position"]) {
      const csv = `Reading_ID,Tank,Grid_Position,Measured_Thickness_mm,Measurement_Date,${duplicate}\na,T,A1,8,2024-01-01,20`;
      const parsed = wizardReducer(createInitialState(), { type: "parse-file", filename: "synthetic.csv", content: csv });
      expect(parsed.ui.rowIssues).toContainEqual(expect.objectContaining({ field: duplicate, severity: "error" }));
    }
  });

  it("catches identities that would make a completed evaluation fail to export", () => {
    const rowIssuesFor = (id: string, tank = "", point = "") => {
      const csv = `Reading_ID,Tank,Grid_Position,Measured_Thickness_mm,Measurement_Date\n${id},${tank},${point},8,2024-01-01`;
      return wizardReducer(createInitialState(), { type: "parse-file", filename: "synthetic.csv", content: csv }).ui.rowIssues;
    };
    const pointError = expect.objectContaining({ field: "Point identity", severity: "error" });
    const readingError = expect.objectContaining({ field: "Reading ID", severity: "error" });
    expect(rowIssuesFor("R".repeat(100))).not.toContainEqual(pointError);
    expect(rowIssuesFor("R".repeat(101))).toContainEqual(pointError);
    expect(rowIssuesFor("R".repeat(200), "Tank", "Point")).not.toContainEqual(readingError);
    expect(rowIssuesFor("R".repeat(201), "Tank", "Point")).toContainEqual(readingError);
    expect(rowIssuesFor("reading", "T".repeat(97), "A")).toContainEqual(pointError);
  });

  it("does not give an uploaded identical fixture the bundled exemption", () => {
    const state = full();
    state.source = { ...state.source, isDemo: false };
    state.ui.rowIssues = [];
    expect(unchangedDemoScope(state)).toBeNull();
    expect(blockingChecks(state).rowErrors).toBeGreaterThan(0);
  });

  it("revokes the exception when a valid alternate column is mapped as measured thickness", () => {
    const remapped = wizardReducer(full(), { type: "set-mapping", field: "measuredThickness", header: "Original_Scantling_mm" });
    expect(unchangedDemoScope(remapped)).toBeNull();
    const engine = vi.fn();
    wizardReducer(remapped, { type: "run-evaluation", evaluateFn: engine });
    expect(engine).not.toHaveBeenCalled();
  });

  it("revokes the full-demo exception after row, mapping, units, metadata or PTMT changes", () => {
    const original = full();
    const variants = [
      wizardReducer(original, { type: "set-row-cell", row: 1, header: "Measured_Thickness_mm", value: "21" }),
      wizardReducer(original, { type: "set-mapping", field: "tank", header: null }),
      wizardReducer(original, { type: "set-csv-thickness-unit", unit: "in" }),
      wizardReducer(original, { type: "set-metadata-field", field: "tStructural", value: "19" }),
      wizardReducer(original, { type: "set-ptmt-notes", notes: "Synthetic edit" }),
    ];
    for (const variant of variants) expect(blockingChecks(variant).rowErrors).toBeGreaterThan(0);
  });

  it("recognizes subset and denies changed raw cells rather than trusting isDemo", () => {
    const session = createDemoSession();
    expect(unchangedDemoScope(session)).toBe("subset");
    session.rows[0].cells.Measured_Thickness_mm = "21";
    expect(session.source.isDemo).toBe(true);
    expect(unchangedDemoScope(session)).toBeNull();
  });
});
