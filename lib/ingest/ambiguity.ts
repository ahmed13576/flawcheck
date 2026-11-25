import { parseIsoUtc } from "../calc/dates";
import { toMm } from "../calc/units";
import { detectGridPositionColumn, readingIdentity } from "./identity";
import { normalizeHeader } from "./map";
import { parseNumericCell } from "./validate";
import { MAX_POINT_ID_LENGTH, MAX_READING_ID_LENGTH, type ParsedRow, type RowIssue, type TargetField, type Unit } from "./session";

/** Reject unresolved identity/history before evaluation. This does not change
 * grouping, pick a preferred repeat, average measurements or invent dates. */
export function ambiguityIssues(rows: ParsedRow[], mapping: Record<TargetField, string | null>, unit: Unit, options: { frozenSameDayWarning?: boolean } = {}): RowIssue[] {
  const issues: RowIssue[] = [];
  const emitted = new Set<string>();
  const add = (row: ParsedRow, field: string, problem: string, severity: "error" | "warning" = "error") => {
    const message = `Row ${row.row}: ${field} — ${problem}.`;
    const key = `${severity}|${message}`;
    if (emitted.has(key)) return;
    emitted.add(key);
    issues.push({ row: row.row, field, severity, message });
  };
  const gridColumn = detectGridPositionColumn(rows);
  const gridHeaders = Object.keys(rows[0]?.cells ?? {}).filter(header => normalizeHeader(header) === "gridposition");
  const groups = new Map<string, ParsedRow[]>();
  const tanks = new Map<string, ParsedRow[]>();
  const ids = new Map<string, ParsedRow>();
  const groupKeys = new Map<string, { structured: string; row: ParsedRow }>();
  const labels = new Map<string, { structured: string; row: ParsedRow }>();
  const checkCollision = (index: typeof groupKeys, key: string, structured: string, row: ParsedRow) => {
    const prior = index.get(key);
    if (prior && prior.structured !== structured) {
      for (const affected of [prior.row, row]) add(affected, "Point identity", "distinct points collide in a grouping or displayed key; use unambiguous Tank, Grid_Position and reading IDs");
    } else index.set(key, { structured, row });
  };
  for (const row of rows) {
    const identity = readingIdentity(row, mapping, gridColumn);
    if (identity.readingId.length > MAX_READING_ID_LENGTH) {
      add(row, "Reading ID", `use at most ${MAX_READING_ID_LENGTH} characters so this reading can be exported`);
    }
    if (identity.cmlId.length > MAX_POINT_ID_LENGTH) {
      add(row, "Point identity", `use at most ${MAX_POINT_ID_LENGTH} characters for the point ID; shorten Tank and Grid_Position, or Reading ID when Tank is empty`);
    }
    if (rows.length > 1 && gridColumn && (!mapping.tank || !identity.tank.trim())) add(row, "Point identity", "grid positions need a mapped Tank or location; provide the parent identity before evaluating multiple readings");
    if (gridHeaders.length > 1) add(row, "Grid position", "multiple grid-position columns are ambiguous; keep one recognized Grid_Position column");
    const rawId = mapping.readingId ? row.cells[mapping.readingId] ?? "" : "";
    if (rawId.trim()) {
      const prior = ids.get(rawId);
      if (prior) {
        for (const affected of [prior, row]) add(affected, "Reading ID", "duplicate reading ID; assign a unique identifier to every measurement");
      } else ids.set(rawId, row);
    }
    checkCollision(groupKeys, identity.groupKey, identity.structuredKey, row);
    checkCollision(labels, identity.cmlId.trim().replace(/\s+/g, " "), identity.structuredKey, row);
    const group = groups.get(identity.structuredKey) ?? [];
    group.push(row);
    groups.set(identity.structuredKey, group);
    if (identity.tank) {
      const tank = tanks.get(identity.tank) ?? [];
      tank.push(row);
      tanks.set(identity.tank, tank);
    }
  }
  for (const tank of tanks.values()) {
    if (tank.length > 1) {
      for (const row of tank) {
        if (!readingIdentity(row, mapping, gridColumn).grid.trim()) add(row, "Grid position", "multiple readings share a Tank without a point identity; supply an unambiguous Grid_Position for every row");
      }
    }
  }
  const rowDates = new Map(rows.map(row => [row, parseIsoUtc(mapping.measurementDate ? row.cells[mapping.measurementDate] ?? "" : "")]));
  const date = (row: ParsedRow) => rowDates.get(row) ?? null;
  const mm = (row: ParsedRow, header: string | null) => {
    const value = header ? parseNumericCell((row.cells[header] ?? "").trim()) : null;
    // Grouping uses the unrounded thickness, so rounding here can mask a conflicting value.
    return value !== null && Number.isFinite(value) ? toMm(value, unit) : null;
  };
  for (const group of groups.values()) {
    const dated = group.filter(row => date(row) !== null).sort((a, b) => date(a)!.getTime() - date(b)!.getTime());
    const days = new Map<string, ParsedRow>();
    dated.forEach((row, index) => {
      const day = date(row)!.toISOString().slice(0, 10);
      const sameDay = days.get(day);
      if (sameDay) {
        for (const affected of [sameDay, row]) add(affected, "Inspection history", options.frozenSameDayWarning
          ? "frozen full benchmark has repeated point measurements on the same date; historical regression only"
          : "multiple measurements refer to the same point and date; resolve repeats or provide distinct point identities before evaluation",
        options.frozenSameDayWarning ? "warning" : "error");
      } else days.set(day, row);
      for (const field of ["tInitial", "tPrevious"] as const) {
        const header = mapping[field];
        if (!header || !(row.cells[header] ?? "").trim()) continue;
        const measured = index > 0 ? mm(field === "tInitial" ? dated[0] : dated[index - 1], mapping.measuredThickness) : null;
        const supplied = mm(row, header);
        if (measured === null || supplied === null || supplied !== measured) add(row, field, "history thickness does not match its dated campaign measurement; unmap this history column or provide consistent dated measurements as rows");
      }
    });
  }
  return issues;
}
