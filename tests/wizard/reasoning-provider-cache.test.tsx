// @vitest-environment jsdom
/**
 * Phase 14 Task 6 — the report round-trip must not re-run extraction or drop
 * the narrative cache when ScreenResults unmounts and remounts for the same
 * evaluatedAt (F-14-03).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, StrictMode, useEffect } from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { AI_PREFERENCE_STORAGE_KEY, __resetAiPreferenceForTests, setAiPreference } from "@/hooks/use-ai-preference";
import {
  ReasoningProvider,
  __resetReasoningEvaluationCache,
  __getReasoningEvaluationCacheSizeForTests,
  useReasoning,
  type ReasoningContextValue,
} from "@/components/wizard/reasoning-context";
import type {
  ComponentMetadata,
  EvaluationResults,
  TargetField,
} from "@/lib/ingest/session";
import type { NarrativeRequest } from "@/lib/reasoning/schemas";
import { narrativeKey } from "@/hooks/use-narrative-stream";

const METADATA = {
  od: 219.1,
  tNominal: 10.31,
  fca: 1,
  tStructural: 6.35,
  designCode: "ASME B31.3 — 2024 Edition",
  pipeClass: 2,
  gaugeUncertainty: 0.1,
  metadataUnit: "mm",
  pressureUnit: "MPa",
  designPressure: 3.5,
  allowableStress: 138,
  e: 1,
  w: 1,
  y: 0.4,
  formula: "asme_b31_3_straight_pipe",
} as unknown as ComponentMetadata;

const RESULTS: EvaluationResults = {
  readings: [],
  summary: { total: 0, locations: 0, accept: 0, reCheck: 0, fail: 0 },
  indications: [],
  citationsUsed: [],
};

const MAPPING: Record<TargetField, string | null> = {
  readingId: null,
  measuredThickness: null,
  measurementDate: null,
  tInitial: null,
  tPrevious: null,
  tank: null,
};

const PTMT_PAYLOAD = {
  kind: "ptmt",
  evaluatedAt: "E-cache",
  indication: { id: "kept" },
} as unknown as NarrativeRequest;

let container: HTMLDivElement;
let root: Root;
let captured: ReasoningContextValue | null;
let active = false;

function Probe() {
  const value = useReasoning();
  useEffect(() => {
    captured = value;
  }, [value]);
  return null;
}

function tree(evaluatedAt: string) {
  return (
    <ReasoningProvider
      results={RESULTS}
      metadata={METADATA}
      notes=""
      indications={[]}
      units={{ csvThickness: "mm", metadata: "mm" }}
      evaluatedAt={evaluatedAt}
      rows={[]}
      mapping={MAPPING}
    >
      <Probe />
    </ReasoningProvider>
  );
}

async function mount(evaluatedAt: string, strict = false): Promise<void> {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  active = true;
  await act(async () => {
    root.render(strict ? <StrictMode>{tree(evaluatedAt)}</StrictMode> : tree(evaluatedAt));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

async function unmount(): Promise<void> {
  if (!active) return;
  active = false;
  await act(async () => {
    root.unmount();
  });
  container.remove();
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  __resetReasoningEvaluationCache();
  localStorage.clear();
  __resetAiPreferenceForTests();
  captured = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(JSON.stringify({ disabled: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ),
  );
});

afterEach(async () => {
  await unmount();
  __resetReasoningEvaluationCache();
  __resetAiPreferenceForTests();
  vi.unstubAllGlobals();
  delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
});

describe("ReasoningProvider evaluation cache (F-14-03)", () => {
  it("StrictMode runs one extraction and settles normally", async () => {
    await mount("E-strict", true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(captured?.extraction.state).toBe("disabled");
  });

  it("a late extraction response cannot overwrite a completed replacement", async () => {
    const requests: ((response: Response) => void)[] = [];
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => requests.push(resolve))));
    await mount("E-late");
    await act(async () => { setAiPreference("off"); });
    await act(async () => { setAiPreference("automatic"); });
    expect(requests).toHaveLength(2);
    await act(async () => { requests[1](new Response(JSON.stringify({
      extraction: { componentContext: {}, notableFacts: [], ptmtNotesSummary: null, cautions: [] },
      usage: { promptTokens: 10, completionTokens: 5, latencyMs: 100, model: "replacement" },
    }))); });
    const replacement = captured!.extraction;
    expect(replacement.state).toBe("complete");
    await act(async () => { requests[0](new Response(JSON.stringify({ disabled: true }))); });
    expect(captured?.extraction).toBe(replacement);
  });

  it("does not loop on failed extraction and retains retry-on-remount recovery", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: "down" }), { status: 502 })));
    await mount("E-failed", true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(captured?.extraction.state).toBe("failed");
    await unmount();
    await mount("E-failed");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(captured?.extraction.state).toBe("failed");
  });

  it("bounds idle evaluations created while off without evicting the newest one", async () => {
    setAiPreference("off");
    for (let i = 0; i < 8; i++) {
      await mount(`E-off-${i}`);
      expect(__getReasoningEvaluationCacheSizeForTests()).toBeLessThanOrEqual(2);
      await unmount();
    }
    await mount("E-off-7");
    const newest = captured!.store;
    await unmount();
    await mount("E-off-7");
    expect(captured?.store).toBe(newest);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("retains active narrative sessions above the cache cap so off still cancels them", async () => {
    const narrativeSignals: AbortSignal[] = [];
    vi.stubGlobal("fetch", vi.fn((url, init) => {
      if (url === "/api/reasoning/extract") return Promise.resolve(new Response(JSON.stringify({ disabled: true })));
      narrativeSignals.push(init.signal);
      return new Promise<Response>(() => {});
    }));
    for (let i = 0; i < 4; i++) {
      await mount(`E-active-${i}`);
      await act(async () => { captured!.store.open(`key-${i}`, PTMT_PAYLOAD, { allowNarration: true }); });
      await unmount();
    }
    expect(narrativeSignals).toHaveLength(4);
    expect(__getReasoningEvaluationCacheSizeForTests()).toBe(4);
    setAiPreference("off");
    expect(narrativeSignals.every((signal) => signal.aborted)).toBe(true);
  });

  it("hydrates remembered off without extraction, then starts only once when enabled", async () => {
    localStorage.setItem(AI_PREFERENCE_STORAGE_KEY, "off");
    container = document.createElement("div");
    container.innerHTML = renderToString(tree("E-hydrate"));
    document.body.appendChild(container);
    active = true;
    await act(async () => { root = hydrateRoot(container, <StrictMode>{tree("E-hydrate")}</StrictMode>); });
    expect(captured?.aiMode).toBe("off");
    expect(captured?.allowNarration).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => { setAiPreference("automatic"); });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(captured?.extraction.state).toBe("disabled");
    expect(captured?.allowNarration).toBe(true); // server fallback remains separate
  });

  it("off cancels extraction while unmounted, rejects its late result, and reattaches to one replacement", async () => {
    const requests: { signal: AbortSignal; resolve: (response: Response) => void }[] = [];
    vi.stubGlobal("fetch", vi.fn((_url, init) => new Promise<Response>((resolve) => requests.push({ signal: init.signal, resolve }))));
    await mount("E-interrupted");
    expect(requests).toHaveLength(1);
    const firstStore = captured!.store;
    await unmount();
    setAiPreference("off");
    expect(requests[0].signal.aborted).toBe(true);
    requests[0].resolve(new Response(JSON.stringify({ disabled: true })));
    await mount("E-interrupted");
    expect(captured?.extraction.state).toBe("pending");
    expect(requests).toHaveLength(1);
    await act(async () => { setAiPreference("automatic"); });
    expect(requests).toHaveLength(2);
    await unmount();
    await mount("E-interrupted");
    expect(requests).toHaveLength(2);
    expect(captured?.store).toBe(firstStore);
    await act(async () => { requests[1].resolve(new Response(JSON.stringify({ disabled: true }))); });
    expect(captured?.extraction.state).toBe("disabled");
  });

  it("keeps a valid extraction and its telemetry across off and re-enable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      extraction: { componentContext: {}, notableFacts: [], ptmtNotesSummary: null, cautions: [] },
      usage: { promptTokens: 10, completionTokens: 5, latencyMs: 100, model: "kept" },
    }))));
    await mount("E-keep");
    const completed = captured!.extraction;
    await act(async () => { setAiPreference("off"); });
    expect(captured?.extraction).toBe(completed);
    expect(captured?.allowNarration).toBe(false);
    await unmount();
    await mount("E-keep");
    await act(async () => { setAiPreference("automatic"); });
    expect(captured?.extraction).toBe(completed);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("restarts once after an off/on pair before React renders the intermediate mode", async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal("fetch", vi.fn((_url, init) => { signals.push(init.signal); return new Promise<Response>(() => {}); }));
    await mount("E-fast-toggle");
    await act(async () => { setAiPreference("off"); setAiPreference("automatic"); });
    expect(signals).toHaveLength(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);
  });

  it("reuses the extraction and the narrative store across a remount", async () => {
    await mount("E-cache");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    const first = captured;
    expect(first?.extraction.state).toBe("disabled");

    // A pane the user opened before extraction: the cache must preserve it.
    const key = narrativeKey("E-cache", "ptmt", "kept");
    first!.store.open(key, PTMT_PAYLOAD, { allowNarration: false });
    expect(first!.store.get(key)?.status).toBe("error");

    await unmount();
    await mount("E-cache");

    // No second extraction, same store, same extraction state, same entry.
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(captured?.store).toBe(first!.store);
    expect(captured?.extraction.state).toBe("disabled");
    expect(captured?.store.get(key)?.status).toBe("error");
  });

  it("still extracts once for a new evaluatedAt", async () => {
    await mount("E-cache");
    await unmount();
    await mount("E-cache-2");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
    expect(captured?.extraction.state).toBe("disabled");
  });

  it("reuses a COMPLETE extraction and its store across a remount", async () => {
    const response = {
      extraction: {
        componentContext: { serviceDescription: "Cooling water line." },
        notableFacts: [],
        ptmtNotesSummary: null,
        cautions: [],
      },
      usage: { promptTokens: 10, completionTokens: 5, latencyMs: 100, model: "fixture-model" },
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify(response), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    await mount("E-complete");
    expect(captured?.extraction.state).toBe("complete");
    const firstStore = captured!.store;
    await unmount();
    await mount("E-complete");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    expect(captured?.store).toBe(firstStore);
    expect(captured?.extraction.state).toBe("complete");
  });

  it("re-attaches to an in-flight extraction instead of firing a second one", async () => {
    let resolveResponse: ((response: Response) => void) | undefined;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveResponse = resolve;
          }),
      ),
    );
    await mount("E-inflight");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
    await unmount();
    await mount("E-inflight");
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveResponse?.(
        new Response(JSON.stringify({ disabled: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(captured?.extraction.state).toBe("disabled");
  });
});
