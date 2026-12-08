/**
 * Narrative store + React hook — 03-03 Task 1 (Pattern R5).
 *
 * The store is framework-free so the whole state machine is node-testable
 * with zero new packages: cache keyed by `${evaluatedAt}::${kind}::${id}`
 * (re-evaluation produces a fresh evaluatedAt, so stale entries become
 * unreachable — no expiry logic, UI-45), one AbortController per key, a FIFO
 * cap of 3 concurrent narrative fetches (A3), and frame-driven transitions
 * matching NarrativeEntryState exactly (components/wizard/reasoning-pane.tsx).
 *
 * UI-41 client gate (Pitfall 5): open() with allowNarration=false sets an
 * error entry and issues ZERO fetches.
 */
import { useSyncExternalStore } from "react";
import type { AiMode } from "@/hooks/use-ai-preference";
import { safeTailHold } from "@/lib/reasoning/tokenizer";
import { parseNarrativeFrame, type NarrativeRequest } from "@/lib/reasoning/schemas";

export type NarrativeKey = string;

/** Why an entry is in the error state. Skipped/interrupted requests can resume;
 * `upstream` is a real request/stream failure. The code
 * drives auto-retry and status copy, so it is never inferred from the message. */
export type NarrativeErrorCode = "extraction_not_ready" | "ai_disabled" | "upstream";

export interface NarrativeEntryState {
  status: "loading" | "streaming" | "complete" | "error" | "fallback";
  text: string;
  model?: string;
  usage?: { promptTokens: number; completionTokens: number; latencyMs: number } | null;
  errorCode?: NarrativeErrorCode;
  errorReason?: string;
  fallbackText?: string;
}

export interface StoreTotals {
  promptTokens: number;
  completionTokens: number;
  latencyMs: number;
}

export const FIFO_CAP = 3;
export const EXTRACTION_SKIPPED_REASON =
  "Extraction has not completed — narrative generation was skipped.";
export const AI_DISABLED_REASON = "AI is off in this browser. Enable Automatic to generate a narrative.";

export interface NarrativeStore {
  get(key: NarrativeKey): NarrativeEntryState | undefined;
  subscribe(listener: () => void): () => void;
  version(): number;
  open(key: NarrativeKey, payload: NarrativeRequest, opts: { allowNarration: boolean }): void;
  retry(key: NarrativeKey, payload: NarrativeRequest): void;
  abort(key: NarrativeKey): void;
  setAiMode(mode: AiMode): void;
  totals(): StoreTotals;
  /** Model string from the last completed narrative (runtime-resolved, PLAT-05). */
  narrativeModel(): string | null;
  /** Panes currently in loading/streaming state (status-bar running… row). */
  streamingCount(): number;
  /** Panes currently in the error state (status-bar row, F-02). */
  errorCount(): number;
  /** Error panes whose only problem is the pre-extraction skip. */
  skippedCount(): number;
  fallbackServed(): boolean;
  unresolvedCitations(): string[];
}

export function narrativeKey(evaluatedAt: string, kind: "cml" | "ptmt", id: string): NarrativeKey {
  return `${evaluatedAt}::${kind}::${id}`;
}

export function createNarrativeStore(): NarrativeStore {
  const entries = new Map<NarrativeKey, NarrativeEntryState>();
  type Job = { key: NarrativeKey; payload: NarrativeRequest; controller: AbortController };
  const jobs = new Map<NarrativeKey, Job>();
  const active = new Set<Job>();
  const unresolved = new Set<string>();
  const listeners = new Set<() => void>();
  const pending: Job[] = [];
  let aiMode: AiMode = "automatic";
  let fallbackServedFlag = false;
  let version = 0;

  const emit = () => {
    version++;
    for (const l of listeners) l();
  };
  const setEntry = (key: NarrativeKey, entry: NarrativeEntryState) => {
    entries.set(key, entry);
    emit();
  };
  /** Enqueue behind the FIFO cap (A3) or start immediately. */
  const enqueue = (key: NarrativeKey, payload: NarrativeRequest) => {
    if (blocked(key)) return;
    const job = { key, payload, controller: new AbortController() };
    jobs.set(key, job);
    pending.push(job);
    pump();
  };

  function runFetch(job: Job) {
    const { key, payload, controller } = job;
    const current = () => aiMode === "automatic" && jobs.get(key) === job && !controller.signal.aborted;
    const finish = () => {
      active.delete(job);
      if (jobs.get(key) === job) jobs.delete(key);
      pump();
    };
    fetch("/api/reasoning/narrative", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!current()) { await res.body?.cancel(); return; }
        await consumeNarrativeStream(res, {
          onDelta: (text) => {
            if (!current()) return;
            const cur = entries.get(key);
            if (!cur || cur.status === "complete" || cur.status === "fallback") return;
            setEntry(key, { ...cur, status: "streaming", text: cur.text + text });
          },
          onUsage: (u) => {
            if (!current()) return;
            setEntry(key, {
              status: "complete",
              text: entries.get(key)?.text ?? "",
              model: u.model,
              usage: {
                promptTokens: u.promptTokens,
                completionTokens: u.completionTokens,
                latencyMs: u.latencyMs,
              },
            });
          },
          onRejected: (_reason, fallback) => {
            if (!current()) return;
            fallbackServedFlag = true;
            setEntry(key, { status: "fallback", text: "", fallbackText: fallback });
          },
          onFallback: (fallback) => {
            if (!current()) return;
            fallbackServedFlag = true;
            setEntry(key, { status: "fallback", text: "", fallbackText: fallback });
          },
          onError: (message) => {
            if (!current()) return;
            setEntry(key, { status: "error", text: "", errorCode: "upstream", errorReason: message });
          },
          onDone: () => {
            if (!current()) return;
            const cur = entries.get(key);
            if (cur && cur.status !== "complete" && cur.status !== "fallback" && cur.status !== "error") {
              setEntry(key, { ...cur, status: "complete" });
            }
          },
        });
      })
      .catch((e: unknown) => {
        if (current()) {
          setEntry(key, {
            status: "error",
            text: "",
            errorCode: "upstream",
            errorReason: e instanceof Error ? e.message : String(e),
          });
        }
      })
      .finally(finish);
  }

  function pump() {
    while (aiMode === "automatic" && active.size < FIFO_CAP && pending.length > 0) {
      const job = pending.shift()!;
      if (jobs.get(job.key) !== job || job.controller.signal.aborted) continue;
      active.add(job);
      runFetch(job);
    }
  }

  function cancel(key: NarrativeKey) {
    const job = jobs.get(key);
    if (!job) return;
    jobs.delete(key);
    job.controller.abort();
    active.delete(job);
    const queued = pending.indexOf(job);
    if (queued !== -1) pending.splice(queued, 1);
  }

  function blocked(key: NarrativeKey): boolean {
    if (aiMode === "automatic") return false;
    const cur = entries.get(key);
    if (cur?.status !== "complete" && cur?.status !== "fallback") {
      setEntry(key, { status: "error", text: "", errorCode: "ai_disabled", errorReason: AI_DISABLED_REASON });
    }
    return true;
  }

  return {
    get: (key) => entries.get(key),
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    version: () => version,

    open(key, payload, opts) {
      if (blocked(key)) return;
      const cur = entries.get(key);
      if (cur && (cur.status === "complete" || cur.status === "fallback" || cur.status === "streaming" || cur.status === "loading")) {
        return; // UI-31 cache: completed/streaming panes never refetch
      }
      if (!opts.allowNarration) {
        setEntry(key, {
          status: "error",
          text: "",
          errorCode: "extraction_not_ready",
          errorReason: EXTRACTION_SKIPPED_REASON,
        });
        return;
      }
      setEntry(key, { status: "loading", text: "" });
      enqueue(key, payload);
    },

    retry(key, payload) {
      if (blocked(key)) return;
      // F-14-05: a rapid double-click on Retry can reach here twice before the
      // re-render removes the button. The first call already owns a request
      // (or a queued one), so a second must be a no-op, not a duplicate fetch.
      const cur = entries.get(key);
      if (cur?.status === "loading" || cur?.status === "streaming") return;
      cancel(key);
      setEntry(key, { status: "loading", text: "" });
      enqueue(key, payload);
    },

    abort(key) {
      cancel(key);
      const cur = entries.get(key);
      if (cur?.status === "loading" || cur?.status === "streaming") entries.delete(key);
      emit();
      pump();
    },

    setAiMode(mode) {
      aiMode = mode;
      if (mode === "automatic") return;
      const interrupted = [...jobs.keys()];
      for (const key of interrupted) cancel(key);
      for (const key of interrupted) blocked(key);
    },

    totals() {
      let promptTokens = 0;
      let completionTokens = 0;
      let latencyMs = 0;
      for (const e of entries.values()) {
        if (e.status === "complete" && e.usage) {
          promptTokens += e.usage.promptTokens;
          completionTokens += e.usage.completionTokens;
          latencyMs += e.usage.latencyMs;
        }
      }
      return { promptTokens, completionTokens, latencyMs };
    },

    narrativeModel() {
      for (const e of entries.values()) {
        if (e.status === "complete" && e.model) return e.model;
      }
      return null;
    },

    streamingCount() {
      let n = 0;
      for (const e of entries.values()) {
        if (e.status === "loading" || e.status === "streaming") n++;
      }
      return n;
    },

    errorCount() {
      let n = 0;
      for (const e of entries.values()) {
        if (e.status === "error") n++;
      }
      return n;
    },

    skippedCount() {
      let n = 0;
      for (const e of entries.values()) {
        if (e.status === "error" && e.errorCode === "extraction_not_ready") n++;
      }
      return n;
    },

    fallbackServed: () => fallbackServedFlag,

    unresolvedCitations: () => Array.from(unresolved),
  };
}

/**
 * Frame-driven SSE consumption (03-01/03-02 route protocol): TextDecoder over
 * res.body, `data: {...}\n\n` frame buffering, safeTailHold so onDelta never
 * receives a partial `[[cite:` token (Pattern R3). HTTP != 200 → the JSON
 * error body's message reaches onError. Terminal frames (usage/rejected/
 * fallback/error) stop dispatch.
 */
export async function consumeNarrativeStream(
  res: Response,
  handlers: {
    onDelta(text: string): void;
    onUsage(u: {
      promptTokens: number;
      completionTokens: number;
      latencyMs: number;
      model: string;
    }): void;
    onRejected(reason: string, fallback: string): void;
    onFallback(fallback: string): void;
    onError(message: string): void;
    onDone(): void;
  },
): Promise<void> {
  if (!res.ok) {
    let message = `request failed (${res.status})`;
    try {
      const json = (await res.json()) as { error?: string };
      if (json.error) message = json.error;
    } catch {
      // non-JSON error body — keep the generic message
    }
    handlers.onError(message);
    handlers.onDone();
    return;
  }
  if (!res.body) {
    handlers.onError("empty response body");
    handlers.onDone();
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let settled = false;

  const dispatch = (payload: string): boolean => {
    const frame = parseNarrativeFrame(payload);
    if (!frame) return false;
    switch (frame.type) {
      case "delta":
        handlers.onDelta(frame.text);
        return false;
      case "usage":
        handlers.onUsage(frame);
        return true;
      case "rejected":
        handlers.onRejected(frame.reason, frame.fallback);
        return true;
      case "fallback":
        handlers.onFallback(frame.fallback);
        return true;
      case "error":
        handlers.onError(frame.message);
        return true;
      default:
        return false; // meta — reserved
    }
  };

  while (!settled) {
    const { value, done: streamDone } = await reader.read();
    if (streamDone) break;
    buffer += decoder.decode(value, { stream: true });
    // safeTailHold: never release a trailing partial `[[cite:` token (R3)
    const safe = safeTailHold(buffer);
    const releasable = safe;
    buffer = buffer.slice(safe.length);
    const parts = releasable.split("\n\n");
    const trailing = parts.pop() ?? "";
    buffer = trailing + buffer;
    for (const payload of parts) {
      const clean = payload.replace(/^data: /, "").trim();
      if (clean.length === 0) continue;
      if (dispatch(clean)) {
        settled = true;
        break;
      }
    }
  }
  if (!settled) {
    // stream ended without a terminal frame — flush whatever remains
    for (const payload of buffer.split("\n\n")) {
      const clean = payload.replace(/^data: /, "").trim();
      if (clean.length === 0) continue;
      if (dispatch(clean)) {
        settled = true;
        break;
      }
    }
  }
  if (!settled) {
    // WR-04: EOF without a terminal frame (proxy/dev-server kill, upstream
    // crash between deltas and the terminal) is a TRUNCATED narrative — it
    // must never be promoted to "complete" and rendered as a finished
    // product. The store's onError marks the entry errored; onDone is a no-op
    // for error entries, so the truncated text can never settle as complete.
    handlers.onError("narrative stream ended without a terminal frame");
  }
  handlers.onDone();
}

/** React binding: components re-render on store changes without new packages. */
export function useNarrativeStream(store: NarrativeStore): {
  getEntry: (key: NarrativeKey) => NarrativeEntryState | undefined;
  open: NarrativeStore["open"];
  retry: NarrativeStore["retry"];
  abort: NarrativeStore["abort"];
  totals: () => StoreTotals;
  fallbackServed: () => boolean;
  unresolvedCitations: () => string[];
} {
  useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => store.version(),
    () => store.version(), // getServerSnapshot — SSR markup tests + RSC render
  );
  return {
    getEntry: (key) => store.get(key),
    open: (key, payload, opts) => store.open(key, payload, opts),
    retry: (key, payload) => store.retry(key, payload),
    abort: (key) => store.abort(key),
    totals: () => store.totals(),
    fallbackServed: () => store.fallbackServed(),
    unresolvedCitations: () => store.unresolvedCitations(),
  };
}
