"use client";

/**
 * ReasoningProvider — 03-04 Task 1 (Pattern R1/R7): owns the session's
 * narrative store, the ONE batched extraction per evaluation (state machine
 * pending → running → complete | failed | disabled; a 200 {disabled:true}
 * maps to `disabled` per open-question resolution 3), and the positionally
 * aligned history seam (groupByCml re-run per evaluatedAt — lib/calc/
 * evaluate.ts maps inputs to readings 1:1 in order).
 *
 * allowNarration requires Automatic mode and extraction complete OR disabled.
 * Browser off cancels session work; server-disabled preserves fallback semantics.
 * No hardcoded model IDs:
 * badges come only from server responses (PLAT-05).
 */
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { getAiPreference, subscribeAiPreference, useAiPreference, type AiMode } from "@/hooks/use-ai-preference";
import {
  createNarrativeStore,
  type NarrativeStore,
} from "@/hooks/use-narrative-stream";
import type { ExtractionResult } from "@/lib/reasoning/schemas";
import type {
  EvaluationInput,
  EvaluationResults,
  ComponentMetadata,
  PtmIndication,
  ParsedRow,
} from "@/lib/ingest/session";
import type { NarrativeHistory } from "@/lib/reasoning/narrative-context";
import { groupByCml } from "@/lib/ingest/group";
import type { TargetField } from "@/lib/ingest/session";
import type { Unit } from "@/lib/ingest/session";

export type ExtractionStatus =
  | { state: "pending" }
  | { state: "running" }
  | {
      state: "complete";
      /** CR-01: the structured context pack the narrative requests must carry. */
      pack: ExtractionResult;
      usage: { promptTokens: number; completionTokens: number; latencyMs: number; model: string };
    }
  | { state: "failed"; message: string }
  | { state: "disabled" };

/**
 * WR-02: why a retry cannot act yet, or null when it is allowed. Lives beside
 * the extraction state it reads so both narrative surfaces (CML detail rows
 * and PT/MT cards) share one gate. A retry sent while extraction is pending,
 * running or failed carries `extraction: null` and the route answers 422.
 */
export function retryBlockedReason(extraction: ExtractionStatus, aiMode: AiMode = "automatic"): string | null {
  if (aiMode === "off") return "AI is off in this browser. Enable Automatic to retry.";
  if (aiMode === "unknown") return "Checking the browser AI preference.";
  switch (extraction.state) {
    case "complete":
    case "disabled":
      return null;
    case "pending":
    case "running":
      return "Retry becomes available when extraction finishes.";
    case "failed":
      return "Retry is unavailable because extraction failed.";
  }
}

export interface ReasoningContextValue {
  store: NarrativeStore;
  extraction: ExtractionStatus;
  aiMode: AiMode;
  allowNarration: boolean;
  historyFor(index: number): NarrativeHistory | null;
  /** CR-03: the declared metadata unit — narrative requests must carry it. */
  metadataUnit: Unit;
}

/** Exported as a test seam for the DOM-level provider tests. Production code
 * always goes through useReasoning(). */
export const ReasoningContext = createContext<ReasoningContextValue | null>(null);

interface CachedEvaluation {
  store: NarrativeStore;
  extraction: ExtractionStatus;
  run?: { controller: AbortController };
  listeners: Set<() => void>;
  unsubscribe: () => void;
}

/**
 * F-14-03: results → report → Back to results unmounts and remounts this
 * provider. Without a cache the remount re-ran extraction (duplicate tokens)
 * and created a new narrative store (every pane lost). One session per
 * `evaluatedAt`, capped at the two most recent evaluations, survives
 * client-side route navigation without sessionStorage.
 */
const EVALUATION_CACHE_LIMIT = 2;
const evaluationCache = new Map<string, CachedEvaluation>();

/** Idle sessions are bounded, including evaluations created while AI is off.
 * Active extraction and narrative work keeps its preference subscription. */
function trimEvaluationCache(newest: string): void {
  while (evaluationCache.size > EVALUATION_CACHE_LIMIT) {
    let victim: string | undefined;
    for (const [key, session] of evaluationCache) {
      if (key !== newest && !session.run && session.store.streamingCount() === 0) {
        victim = key;
        break;
      }
    }
    if (victim === undefined) return; // soft cap while older work remains active
    const evicted = evaluationCache.get(victim)!;
    evicted.unsubscribe();
    evicted.store.setAiMode("off");
    evaluationCache.delete(victim);
  }
}

function evaluationSession(evaluatedAt: string): CachedEvaluation {
  const existing = evaluationCache.get(evaluatedAt);
  if (existing) return existing;
  const session: CachedEvaluation = {
    store: createNarrativeStore(),
    extraction: { state: "pending" },
    listeners: new Set(),
    unsubscribe: () => {},
  };
  const syncPreference = () => {
    const mode = getAiPreference().mode;
    session.store.setAiMode(mode);
    if (mode !== "automatic" && session.run) {
      const run = session.run;
      session.run = undefined;
      run.controller.abort();
      if (session.extraction.state === "running") setSessionExtraction(session, { state: "pending" });
    }
  };
  session.unsubscribe = subscribeAiPreference(syncPreference);
  syncPreference();
  evaluationCache.set(evaluatedAt, session);
  trimEvaluationCache(evaluatedAt);
  return session;
}

function setSessionExtraction(session: CachedEvaluation, extraction: ExtractionStatus): void {
  session.extraction = extraction;
  for (const listener of session.listeners) listener();
}

function startSessionExtraction(session: CachedEvaluation, body: unknown): void {
  const run = { controller: new AbortController() };
  session.run = run;
  setSessionExtraction(session, { state: "running" });
  if (run.controller.signal.aborted) return;
  void runExtractionRequest(
    fetch,
    body,
    (state) => {
      if (session.run === run && !run.controller.signal.aborted && getAiPreference().mode === "automatic") {
        setSessionExtraction(session, state);
      }
    },
    run.controller.signal,
  ).finally(() => {
    if (session.run === run) session.run = undefined;
  });
}

/** Test seam: every DOM/provider test starts from an empty cache. */
export function __resetReasoningEvaluationCache(): void {
  for (const session of evaluationCache.values()) {
    session.unsubscribe();
    session.run?.controller.abort();
    session.run = undefined;
    session.store.setAiMode("off");
  }
  evaluationCache.clear();
}

export function __getReasoningEvaluationCacheSizeForTests(): number {
  return evaluationCache.size;
}

export interface ReasoningProviderProps {
  results: EvaluationResults;
  metadata: ComponentMetadata;
  notes: string;
  indications: PtmIndication[];
  units: { csvThickness: Unit; metadata: Unit };
  evaluatedAt: string;
  /** Wizard session slices needed to re-run groupByCml for the history seam. */
  rows: ParsedRow[];
  mapping: Record<TargetField, string | null>;
  children: ReactNode;
}

export function ReasoningProvider({
  results,
  metadata,
  notes,
  indications,
  units,
  evaluatedAt,
  rows,
  mapping,
  children,
}: ReasoningProviderProps) {
  // One store per evaluation, reused across route remounts (F-14-03). The
  // provider is keyed by evaluatedAt in ScreenResults, so `session` is stable
  // for this mount and a new evaluation gets a new session.
  const [session] = useState<CachedEvaluation>(() => evaluationSession(evaluatedAt));
  const store = session.store;
  const preference = useAiPreference();
  const aiMode = preference.mode;
  const attempted = useRef<typeof preference | null>(null);
  const extraction = useSyncExternalStore(
    (listener) => { session.listeners.add(listener); return () => { session.listeners.delete(listener); }; },
    () => session.extraction,
    () => session.extraction,
  );

  // Positionally aligned history seam: re-run groupByCml per evaluatedAt with
  // the SAME rows/mapping/units the reducer used — evaluate() maps inputs to
  // readings 1:1 in order, so index i here corresponds to readings[i].
  const inputs = useMemo<EvaluationInput[]>(
    () => groupByCml(rows, mapping, { csvThicknessUnit: units.csvThickness }),
    [rows, mapping, units.csvThickness],
  );
  const historyFor = (index: number): NarrativeHistory | null => {
    const input = inputs[index];
    if (!input) return null;
    return {
      tInitialMm: input.tInitialMm,
      tPreviousMm: input.tPreviousMm,
      dtLtYears: input.dtLtYears,
      dtStYears: input.dtStYears,
    };
  };

  // Session ownership survives unmount/StrictMode; only explicit off cancels.
  useEffect(() => {
    if (aiMode !== "automatic") return;
    if (!evaluatedAt || getAiPreference().mode !== "automatic" || session.run) return;
    if (session.extraction.state === "complete" || session.extraction.state === "disabled") return;
    // A failed request is retried on remount, never in an effect loop.
    if (session.extraction.state === "failed" && attempted.current === preference) return;
    attempted.current = preference;
    const dates = results.readings.map((r) => r.date).sort();
    const digest = {
      total: results.summary.total,
      locations: results.summary.locations,
      accept: results.summary.accept,
      reCheck: results.summary.reCheck,
      fail: results.summary.fail,
      dateRange: dates.length > 0 ? { from: dates[0], to: dates[dates.length - 1] } : null,
      units: { csvThickness: units.csvThickness, metadata: units.metadata },
    };
    startSessionExtraction(session, {
      metadata: { ...metadata, metadataUnit: units.metadata }, notes, indications, populationDigest: digest,
    });
    // Extraction inputs are frozen by evaluatedAt; preference changes may restart cancelled work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evaluatedAt, preference, extraction, session]);

  const value = useMemo<ReasoningContextValue>(
    () => ({
      store,
      extraction,
      aiMode,
      allowNarration: aiMode === "automatic" && (extraction.state === "complete" || extraction.state === "disabled"),
      historyFor,
      metadataUnit: units.metadata,
    }),
    // historyFor depends on `inputs`; extraction gates narration.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [store, extraction, aiMode, inputs, units.metadata],
  );

  return <ReasoningContext.Provider value={value}>{children}</ReasoningContext.Provider>;
}

/** Route contract mapping; the session owns cancellation and stale-run rejection. */
export async function runExtractionRequest(
  fetchImpl: typeof fetch,
  body: unknown,
  onState: (s: ExtractionStatus) => void,
  signal?: AbortSignal,
): Promise<void> {
  try {
    const res = await fetchImpl("/api/reasoning/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal,
    });
    const json = (await res.json()) as {
      extraction: unknown;
      usage: { promptTokens: number; completionTokens: number; latencyMs: number; model: string } | null;
      disabled?: boolean;
      error?: string;
    };
    if (json.disabled) {
      onState({ state: "disabled" });
      return;
    }
    if (!res.ok) {
      onState({ state: "failed", message: json.error ?? `extraction failed (${res.status})` });
      return;
    }
    if (!json.usage) {
      onState({ state: "failed", message: "extraction response missing usage" });
      return;
    }
    if (json.extraction === null || json.extraction === undefined) {
      onState({ state: "failed", message: "extraction response missing the context pack" });
      return;
    }
    onState({ state: "complete", pack: json.extraction as ExtractionResult, usage: json.usage });
  } catch (e: unknown) {
    if (!signal?.aborted) onState({ state: "failed", message: e instanceof Error ? e.message : String(e) });
  }
}

/**
 * Store access with a module-level fallback: renders outside a provider
 * (flowstep-restyle markup tests, non-provider embeds) get a standalone
 * store and narration enabled — provider-gated semantics apply only inside
 * Screen 3.
 */
/** Module-level fallback store — eager (tiny, inert until used). */
const fallbackStoreSingleton: NarrativeStore = createNarrativeStore();

/** Test seam: prime the fallback store (pipeline-status-bar markup tests). */
export function __getFallbackStoreForTests(): NarrativeStore {
  return fallbackStoreSingleton;
}

export function useReasoning(): ReasoningContextValue {
  const ctx = useContext(ReasoningContext);
  if (ctx) return ctx;
  return {
    store: fallbackStoreSingleton,
    extraction: { state: "disabled" },
    aiMode: "automatic",
    allowNarration: true,
    historyFor: () => null,
    metadataUnit: "mm",
  };
}
