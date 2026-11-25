/**
 * Report session snapshot — 03-00b Task 1. Session-only serialization of the
 * current evaluation session for the locked /report preview (Screen 4):
 * writeReportSnapshot/readReportSnapshot over sessionStorage key
 * `flawcheck:report-snapshot:v1`. The snapshot is the user's own current-
 * session data in their own browser (T-03-20): nothing persists beyond the
 * session, nothing transmits, no PDF. readReportSnapshot hand-rolls a
 * defensive shape check — sessionStorage can hold anything — and returns null
 * on absent/corrupt payloads.
 */
import { parseIsoUtc } from "@/lib/calc/dates";
import type {
  ComponentMetadata,
  EvaluationResults,
  EvaluationSession,
  ReadingResult,
  Unit,
} from "@/lib/ingest/session";

export const REPORT_SNAPSHOT_KEY = "flawcheck:report-snapshot:v1";

/**
 * Inspector sign-off — 04-01 Task 1. Exactly four fields, all required for a
 * complete sign-off (the /report gate checks all four non-empty). Stored on
 * the snapshot under the optional `signOff` key, session-scope only (locked
 * decision: sessionStorage alongside the snapshot, no server persistence).
 */
export interface ReportSignOff {
  name: string;
  certification: string;
  date: string;
  signature: string;
}

/** Require the four entered fields and a real calendar date before exporting. */
export function isSignOffComplete(signOff: ReportSignOff | null | undefined): boolean {
  return Boolean(
    signOff &&
    signOff.name.trim() &&
    signOff.certification.trim() &&
    parseIsoUtc(signOff.date.trim()) &&
    signOff.signature.trim()
  );
}

export interface ReportSnapshot {
  evaluatedAt: string;
  sourceName: string;
  units: { csvThickness: Unit; metadata: Unit };
  metadata: ComponentMetadata;
  summary: EvaluationResults["summary"];
  readings: ReadingResult[];
  indications: EvaluationResults["indications"];
  notes: string;
  frozenFullBenchmark?: true;
  /** 04-01: optional validated sign-off; corrupt shapes degrade to absent. */
  signOff?: ReportSignOff | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Defensive parse: every field shape-checked; anything else → null. */
function parseSnapshot(raw: unknown): ReportSnapshot | null {
  if (!isRecord(raw)) return null;
  const { evaluatedAt, sourceName, units, metadata, summary, readings, indications, notes } = raw;
  if (typeof evaluatedAt !== "string" || typeof sourceName !== "string") return null;
  if (typeof notes !== "string") return null;
  if (!isRecord(units)) return null;
  const { csvThickness, metadata: metadataUnit } = units;
  if (csvThickness !== "mm" && csvThickness !== "in" && csvThickness !== "mils") return null;
  if (metadataUnit !== "mm" && metadataUnit !== "in" && metadataUnit !== "mils") return null;
  if (!isRecord(metadata)) return null;
  if (!isRecord(summary)) return null;
  for (const key of ["total", "locations", "accept", "reCheck", "fail"]) {
    if (typeof summary[key] !== "number" || !Number.isFinite(summary[key])) return null;
  }
  if (!Array.isArray(readings) || !Array.isArray(indications)) return null;
  const provenance = raw.frozenFullBenchmark === true ? { frozenFullBenchmark: true as const } : {};
  // Preserve form edits on this evaluation. Export still requires all four
  // fields to be complete in the UI and at the PDF route.
  const rawSignOff = raw.signOff;
  if (isRecord(rawSignOff)) {
    const { name, certification, date, signature } = rawSignOff;
    const fields = [name, certification, date, signature];
    if (fields.every((f) => typeof f === "string")) {
      return {
        evaluatedAt,
        sourceName,
        units: { csvThickness, metadata: metadataUnit },
        metadata: metadata as unknown as ComponentMetadata,
        summary: summary as EvaluationResults["summary"],
        readings: readings as ReadingResult[],
        indications: indications as EvaluationResults["indications"],
        notes,
        ...provenance,
        signOff: { name, certification, date, signature } as ReportSignOff,
      };
    }
  }
  return {
    evaluatedAt,
    sourceName,
    units: { csvThickness, metadata: metadataUnit },
    metadata: metadata as unknown as ComponentMetadata,
    summary: summary as EvaluationResults["summary"],
    readings: readings as ReadingResult[],
    indications: indications as EvaluationResults["indications"],
    notes,
    ...provenance,
  };
}

/**
 * Pure read-modify-write helper (04-01): returns a NEW snapshot object with
 * the sign-off applied — the /report page persists sign-off edits through
 * this. Never mutates the input snapshot.
 */
export function withSignOff(
  snapshot: ReportSnapshot,
  signOff: ReportSignOff,
): ReportSnapshot {
  return { ...snapshot, signOff: { ...signOff } };
}

/**
 * Shared builder for the two write paths (03-00b Task 1): the auto-write
 * effect in the wizard root (keeps /report reviewable by direct URL) and the
 * Screen 3 "Save review" button. Returns null when no evaluation exists —
 * callers skip the write. evaluatedAt falls back to wall-clock when the UI
 * timestamp is absent (run-evaluation always sets it; defensive only).
 */
export function buildReportSnapshot(
  session: EvaluationSession,
  evaluatedAt: string | null,
  frozenFullBenchmark?: true,
): ReportSnapshot | null {
  if (!session.results) return null;
  return {
    evaluatedAt: evaluatedAt ?? new Date().toISOString(),
    sourceName: session.source.filename,
    units: session.units,
    metadata: session.metadata,
    summary: session.results.summary,
    readings: session.results.readings,
    indications: session.results.indications,
    notes: session.ptmt.notes,
    ...(frozenFullBenchmark ? { frozenFullBenchmark } : {}),
  };
}

let unsavedSnapshot: ReportSnapshot | null = null;

export function writeReportSnapshot(snapshot: ReportSnapshot): boolean {
  if (typeof window === "undefined" && typeof sessionStorage === "undefined") return false;
  try {
    sessionStorage.setItem(REPORT_SNAPSHOT_KEY, JSON.stringify(snapshot));
    unsavedSnapshot = null;
    return true;
  } catch {
    // Keep the latest report and its sign-off available inside the open app.
    unsavedSnapshot = snapshot;
    return false;
  }
}

/** A report-only restore has no raw input to support current exports. */
export function readReportSnapshot(): ReportSnapshot | null {
  if (unsavedSnapshot) return unsavedSnapshot;
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(REPORT_SNAPSHOT_KEY);
    if (raw === null) return null;
    return parseSnapshot(JSON.parse(raw));
  } catch {
    return null; // corrupt payload or storage error → the route redirects home
  }
}

export function reconcileReportSnapshot(saved: ReportSnapshot | null, current: ReportSnapshot | null): ReportSnapshot | null {
  if (!saved || !current || saved.evaluatedAt !== current.evaluatedAt) return null;
  // Older full demo reports already showed the warning. Restore its marker
  // only from a current exact demo, and keep sign-off only if the report matches.
  const candidate = current.frozenFullBenchmark && !saved.frozenFullBenchmark
    ? { ...saved, frozenFullBenchmark: true as const }
    : saved;
  const contents = (snapshot: ReportSnapshot) => JSON.stringify({ ...snapshot, signOff: undefined });
  return contents(candidate) === contents(current) ? candidate : null;
}

export function matchesReportEvaluation(saved: ReportSnapshot | null, current: ReportSnapshot | null): boolean {
  return reconcileReportSnapshot(saved, current) !== null;
}

export function rememberReportSnapshot(current: ReportSnapshot): boolean {
  const saved = readReportSnapshot();
  const matching = reconcileReportSnapshot(saved, current);
  if (!matching) return writeReportSnapshot(current);
  return (matching === saved && unsavedSnapshot === null) || writeReportSnapshot(matching);
}
