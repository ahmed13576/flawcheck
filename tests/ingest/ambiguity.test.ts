import { describe, expect, it } from "vitest";
import { buildCells } from "@/lib/ingest/csv";
import { ambiguityIssues } from "@/lib/ingest/ambiguity";
import type { ParsedRow, TargetField } from "@/lib/ingest/session";

const headers = ["id", "Tank", "Grid_Position", "t", "date", "initial", "previous"];
const mapping: Record<TargetField, string | null> = { readingId: "id", tank: "Tank", measuredThickness: "t", measurementDate: "date", tInitial: null, tPrevious: null };
function rows(values: string[][]): ParsedRow[] {
  return values.map((cells, i) => ({ row: i + 1, cells: buildCells(headers, cells), issues: [] }));
}
function check(values: string[][], overrides: Partial<typeof mapping> = {}) {
  return ambiguityIssues(rows(values), { ...mapping, ...overrides }, "mm");
}

describe("supported import ambiguity", () => {
  it("blocks repeated point/day measurements regardless of their row order", () => {
    const data = [["a", "T", "A1", "8", "2024-01-01"], ["b", "T", "A1", "12", "2024-01-01"], ["c", "T", "A1", "10", "2024-01-01"], ["d", "T", "A1", "9", "2025-01-01"]];
    for (const ordered of [data, [data[0], data[2], data[1], data[3]]]) {
      expect(check(ordered).some(i => i.severity === "error" && /same.*date/i.test(i.message))).toBe(true);
    }
  });

  it("blocks missing point identity for a repeated Tank, but permits an isolated unknown-history reading", () => {
    expect(check([["a", "T", "", "8", "2024-01-01"], ["b", "T", "A1", "7", "2025-01-01"]]).some(i => i.severity === "error")).toBe(true);
    expect(check([["a", "T", "", "8", "2024-01-01"]])).toEqual([]);
  });

  it("blocks duplicate fallback reading identifiers", () => {
    expect(check([["a", "", "", "8", "2024-01-01"], ["a", "", "", "7", "2025-01-01"]]).some(i => /duplicate.*ID/i.test(i.message))).toBe(true);
  });

  it("blocks distinct identity tuples that collide in group or display keys", () => {
    expect(check([["a", "T|A", "B", "8", "2024-01-01"], ["b", "T", "A|B", "7", "2025-01-01"]]).some(i => /collid/i.test(i.message))).toBe(true);
    expect(check([["a", "T / A", "B", "8", "2024-01-01"], ["b", "T", "A / B", "7", "2025-01-01"]]).some(i => /collid/i.test(i.message))).toBe(true);
  });

  it("rejects wide thicknesses without matching dated measurements and preserves reconciled history", () => {
    const data = [["a", "T", "A1", "8", "2024-01-01", "", ""], ["b", "T", "A1", "7", "2025-01-01", "9", "8"]];
    expect(check(data, { tInitial: "initial", tPrevious: "previous" }).some(i => /dated/i.test(i.message))).toBe(true);
    data[1][5] = "8";
    expect(check(data, { tInitial: "initial", tPrevious: "previous" })).toEqual([]);
  });

  it("rejects a wide history mismatch even when it rounds to the dated thickness", () => {
    const data = [
      ["a", "T", "A1", "10.1000002", "2024-01-01", "", ""],
      ["b", "T", "A1", "10.0", "2025-01-01", "10.0999998", "10.0999998"],
    ];
    const mappedHistory = { tInitial: "initial", tPrevious: "previous" };
    expect(check(data, mappedHistory)).toMatchObject([
      { row: 2, field: "tInitial", severity: "error" },
      { row: 2, field: "tPrevious", severity: "error" },
    ]);

    data[1][5] = "10.100000200";
    data[1][6] = "10.1000002";
    expect(check(data, mappedHistory)).toEqual([]);
  });

  it("keeps distinct dated points valid", () => {
    expect(check([["a", "T", "A1", "8", "2024-01-01"], ["b", "T", "A2", "7", "2024-01-01"], ["c", "T", "A1", "7", "2025-01-01"]])).toEqual([]);
  });
});
