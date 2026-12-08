"use client";

/**
 * PipelineStatusBar — 03-04 Task 1 (Pattern R7): one row per pipeline step
 * with runtime-resolved model badges (never hardcoded — PLAT-05) and honest
 * metrics. Cost renders `—` ALWAYS (open-question resolution 2: no price map
 * in .ts, no NEBIUS_PRICE_* env — tokens·seconds is the honest metric).
 * Placement: between the sticky summary strip and the results table (03-00b
 * region order).
 */
import { useReasoning, type ExtractionStatus } from "@/components/wizard/reasoning-context";
import type { NarrativeStore } from "@/hooks/use-narrative-stream";
import { Loader2 } from "lucide-react";
import { useSyncExternalStore } from "react";

const BADGE =
  "inline-flex h-6 items-center rounded border border-border px-2 text-xs font-semibold text-muted-foreground";
const FAILED_BADGE =
  "inline-flex h-6 items-center rounded border border-destructive/30 bg-destructive/10 px-2 text-xs font-semibold uppercase tracking-wide text-destructive";
const FALLBACK_CHIP =
  "inline-flex h-6 items-center rounded border border-border bg-secondary px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground";
const METRICS = "text-xs text-muted-foreground font-mono tabular-nums whitespace-nowrap";
const ROLE = "text-sm";
const HEADING = "text-xs font-semibold uppercase tracking-[1.5px] text-muted-foreground";

function metricsText(promptTokens: number, completionTokens: number, latencyMs: number): string {
  const tokens = (promptTokens + completionTokens).toLocaleString("en-US");
  return `tokens ${tokens} · ${(latencyMs / 1000).toFixed(1)} s · —`;
}

export function PipelineStatusBar({
  extractionOverride,
  storeOverride,
}: {
  /** Test seam: SSR markup tests cannot run effects, so they inject the
   * extraction state directly (the provider path is exercised by the
   * flowstep-restyle screen tests, which render the pending row). */
  extractionOverride?: ExtractionStatus;
  /** Test seam: a fresh store per case keeps the idle / failed / fallback rows
   * independent of the module-level fallback store's history. */
  storeOverride?: NarrativeStore;
}) {
  const ctx = useReasoning();
  const aiMode = ctx.aiMode;
  const extraction = extractionOverride ?? ctx.extraction;
  const store = storeOverride ?? ctx.store;
  useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => store.version(),
    () => store.version(),
  );

  const paused = !extractionOverride && aiMode !== "automatic";
  const isExtractionRunning = !paused && extraction.state === "running";
  const isNarrativeRunning =
    !paused && extraction.state !== "failed" &&
    extraction.state !== "disabled" &&
    store.streamingCount() > 0;

  const extractionRow = (() => {
    if (paused) return <span className={BADGE}>{aiMode === "off" ? "AI off" : "Checking saved setting"}</span>;
    switch (extraction.state) {
      case "pending":
        return <span className={`${METRICS} animate-pulse`}>pending</span>;
      case "running":
        return (
          <span className={`${METRICS} inline-flex items-center gap-1.5`} role="status">
            <Loader2 className="h-3 w-3 animate-spin text-orange-400" aria-hidden="true" />
            <span>running…</span>
          </span>
        );
      case "complete":
        return (
          <>
            <span className={BADGE}>{extraction.usage.model}</span>
            <span className={METRICS}>
              {metricsText(extraction.usage.promptTokens, extraction.usage.completionTokens, extraction.usage.latencyMs)}
            </span>
          </>
        );
      case "failed":
        return (
          <>
            <span className={FAILED_BADGE}>failed</span>
            <span className={METRICS}>— · — · —</span>
          </>
        );
      case "disabled":
        return (
          <>
            <span className={BADGE}>—</span>
            <span className={METRICS}>fallback mode</span>
          </>
        );
    }
  })();

  // F-02/F-14-04: a pane that is waiting or errored must stay visible in every
  // aggregate state — beside completed metrics, beside a served fallback, and
  // beside a running pane. The counts are additive; they never replace the
  // real usage figures.
  const extractionInFlight =
    extraction.state === "pending" || extraction.state === "running";
  const errors = store.errorCount();
  const skipped = store.skippedCount();
  const waitingPanes = extractionInFlight ? skipped : 0;
  const unavailablePanes = extractionInFlight ? errors - skipped : errors;
  const paneChips = (
    <>
      {waitingPanes > 0 ? (
        <span className={BADGE}>
          {`${waitingPanes} ${waitingPanes === 1 ? "pane" : "panes"} waiting for extraction`}
        </span>
      ) : null}
      {unavailablePanes > 0 ? (
        <span className={FAILED_BADGE}>
          {`${unavailablePanes} ${unavailablePanes === 1 ? "pane" : "panes"} unavailable`}
        </span>
      ) : null}
    </>
  );

  const narrativeRow = (() => {
    if (paused) return <span className={BADGE}>{aiMode === "off" ? "AI off" : "Checking saved setting"}</span>;
    if (extraction.state === "failed") {
      return (
        <>
          <span className={FAILED_BADGE}>skipped</span>
          <span className={METRICS}>— · — · —</span>
          {paneChips}
        </>
      );
    }
    const streaming = store.streamingCount();
    if (streaming > 0) {
      return (
        <>
          <span className={`${METRICS} inline-flex items-center gap-1.5`} role="status">
            <Loader2 className="h-3 w-3 animate-spin text-orange-400" aria-hidden="true" />
            <span>running…</span>
          </span>
          {paneChips}
        </>
      );
    }
    if (extraction.state === "disabled" || store.fallbackServed()) {
      // A served fallback means at least one pane shows the deterministic
      // narrative — the chip replaces the badge and metrics stay dashes
      // (rejected narratives' metrics are never fabricated). Errors are still
      // surfaced beside it rather than being masked by the fallback.
      return (
        <>
          <span className={FALLBACK_CHIP}>deterministic fallback</span>
          <span className={METRICS}>— · — · —</span>
          {paneChips}
        </>
      );
    }

    const totals = store.totals();
    const hasAny = totals.promptTokens > 0 || totals.completionTokens > 0 || totals.latencyMs > 0;
    if (!hasAny) {
      // F-02: "pending" read as a hung request when no narrative had been
      // requested at all. The idle state is now explicit and static.
      if (errors > 0) {
        return (
          <>
            {paneChips}
            <span className={METRICS}>— · — · —</span>
          </>
        );
      }
      return <span className={METRICS}>not requested</span>;
    }
    const model = store.narrativeModel();
    return (
      <>
        {model ? <span className={BADGE}>{model}</span> : null}
        <span className={METRICS}>{metricsText(totals.promptTokens, totals.completionTokens, totals.latencyMs)}</span>
        {paneChips}
      </>
    );
  })();

  return (
    <section aria-label="Pipeline" className="rounded-lg border border-border bg-card p-4">
      <p className={HEADING}>Pipeline</p>
      <dl className="mt-2 flex flex-wrap gap-2">
        <div
          className={`flex flex-wrap items-center gap-2 ${
            isExtractionRunning ? "border-l-2 border-orange-400 pl-2 bg-orange-400/5 animate-pulse" : ""
          }`}
        >
          <dt className={ROLE}>Extraction</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">{extractionRow}</dd>
        </div>
        <div
          className={`flex flex-wrap items-center gap-2 ${
            isNarrativeRunning ? "border-l-2 border-orange-400 pl-2 bg-orange-400/5 animate-pulse" : ""
          }`}
        >
          <dt className={ROLE}>Narrative</dt>
          <dd className="m-0 flex flex-wrap items-center gap-2">{narrativeRow}</dd>
        </div>
      </dl>
    </section>
  );
}
