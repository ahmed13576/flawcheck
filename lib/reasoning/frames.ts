/**
 * SSE frame union for the narrative stream — client-safe, zod-free.
 *
 * The parser deliberately validates the same closed set the server emits
 * (meta / delta / usage / rejected / fallback / error) without pulling the
 * schema package into the browser bundle. `[DONE]`, malformed JSON and any
 * unknown shape return null.
 */
export type NarrativeFrame =
  | { type: "meta"; model: string }
  | { type: "delta"; text: string }
  | { type: "usage"; promptTokens: number; completionTokens: number; latencyMs: number; model: string }
  | {
      type: "rejected";
      reason: "numeric_lint" | "verdict_lint" | "citation_lint" | "verbatim_lint";
      fallback: string;
    }
  | { type: "fallback"; fallback: string; reason: "llm_disabled" }
  | { type: "error"; message: string };

const REJECTION_REASONS = new Set([
  "numeric_lint",
  "verdict_lint",
  "citation_lint",
  "verbatim_lint",
]);

function nonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value);
}

export function parseNarrativeFrame(payload: string): NarrativeFrame | null {
  if (payload.trim() === "[DONE]") return null;
  let raw: unknown;
  try {
    raw = JSON.parse(payload);
  } catch {
    return null;
  }
  if (!isRecord(raw) || typeof raw.type !== "string") return null;

  switch (raw.type) {
    case "meta":
      return nonEmptyString(raw.model) ? { type: "meta", model: raw.model } : null;
    case "delta":
      return typeof raw.text === "string" ? { type: "delta", text: raw.text } : null;
    case "usage":
      return isInteger(raw.promptTokens) &&
        isInteger(raw.completionTokens) &&
        isInteger(raw.latencyMs) &&
        nonEmptyString(raw.model)
        ? {
            type: "usage",
            promptTokens: raw.promptTokens,
            completionTokens: raw.completionTokens,
            latencyMs: raw.latencyMs,
            model: raw.model,
          }
        : null;
    case "rejected":
      return typeof raw.reason === "string" &&
        REJECTION_REASONS.has(raw.reason) &&
        nonEmptyString(raw.fallback)
        ? {
            type: "rejected",
            reason: raw.reason as "numeric_lint" | "verdict_lint" | "citation_lint" | "verbatim_lint",
            fallback: raw.fallback,
          }
        : null;
    case "fallback":
      return raw.reason === "llm_disabled" && nonEmptyString(raw.fallback)
        ? { type: "fallback", fallback: raw.fallback, reason: "llm_disabled" }
        : null;
    case "error":
      return nonEmptyString(raw.message)
        ? { type: "error", message: raw.message }
        : null;
    default:
      return null;
  }
}
