import { normalizeHeader } from "./map";
import type { ParsedRow, TargetField } from "./session";

/** Missing component names fall back to reading IDs for grouping only. */
export function hasComponentNames(rows: ParsedRow[], header: string | null): boolean {
  return !!header && rows.length > 0 && rows.every(row => !!row.cells[header]?.trim());
}

/** Same supported grid header and raw identity used by grouping and guards.
 * Do not trim/rename data silently: ambiguous identities must be corrected. */
export function detectGridPositionColumn(rows: ParsedRow[]): string | null {
  return Object.keys(rows[0]?.cells ?? {}).find(header => normalizeHeader(header) === "gridposition") ?? null;
}

export function readingIdentity(row: ParsedRow, mapping: Record<TargetField, string | null>, gridColumn: string | null) {
  const tank = mapping.tank ? row.cells[mapping.tank] ?? "" : "";
  const readingId = (mapping.readingId ? row.cells[mapping.readingId] : "") || `row-${row.row}`;
  const grid = gridColumn ? row.cells[gridColumn] ?? "" : "";
  return {
    tank, grid, readingId,
    groupKey: tank ? `${tank}|${grid}` : readingId,
    cmlId: tank && grid ? `${tank} / ${grid}` : tank || readingId,
    structuredKey: JSON.stringify(tank ? ["tank", tank, grid] : ["reading", readingId]),
  };
}
