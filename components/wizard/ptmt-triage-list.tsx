"use client";

/**
 * PT/MT triage list — Screen 3 region 4 (ING-04 carried into results), restyled
 * per the Flowstep mock's "Recommended next step" pattern (03-00b Task 1,
 * Screen 3.png): one card per indication with the arrow icon in an
 * orange-tinted circle, the [PT]/[MT] method tag, morphology + dimensions
 * line, verdict chip right, and the mono clause line from the existing engine
 * data (ASME B31.3 §344.3.2 MT / §344.4.2 PT — auto-selected by method).
 * Empty state per the Copywriting Contract (UI-20).
 *
 * 03-04 Task 2: each card gains the CML toggle contract (View/Hide reasoning,
 * chevron rotate + motion-reduce, aria-expanded/aria-controls) and expands to
 * a ReasoningPane instance fed by the shared provider store — kind "ptmt"
 * payloads, identical five states, fallback from fallbackNarrativeForIndication.
 */
import { useEffect, useState } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import type { EvaluationResults, PtmIndicationResult } from "@/lib/ingest/session";
import { VerdictChip } from "@/components/wizard/verdict-chip";
import { FlagBadge } from "@/components/wizard/flag-badge";
import { ReasoningPane } from "@/components/wizard/reasoning-pane";
import { retryBlockedReason, useReasoning } from "@/components/wizard/reasoning-context";
import { RetryNarrativeButton, retrySkippedEntries } from "@/components/wizard/narrative-retry";
import {
  narrativeKey,
  useNarrativeStream,
  type NarrativeStore,
} from "@/hooks/use-narrative-stream";
import type { NarrativeRequest } from "@/lib/reasoning/schemas";
import { criteria } from "@/lib/calc/criteria";
import { indicationMorphology } from "@/lib/calc/ptmt";
import { CRACK_SUSPECT_REVIEW_COPY } from "@/lib/wizard/format";

function clauseRefForMethod(method: "PT" | "MT"): string {
  return method === "MT" ? "ASME B31.3 §344.3.2" : "ASME B31.3 §344.4.2";
}

/**
 * WR-05: the engine re-derives morphology from the criteria definition
 * (lib/calc/ptmt: linear iff L > 3W, strictly) and the verdict comes from THAT
 * classification — the user-declared value is not an input. When the declared
 * value disagrees with the dimensions, labeling it as fact next to the derived
 * verdict is contradictory on a safety triage surface, so it renders as
 * 'declared: X (informational)' and names the classification that governed.
 * Exported pure for the node test-suite.
 */
export function dimensionsLine(
  ind: Pick<PtmIndicationResult, "morphology" | "lengthMm" | "widthMm">,
): string {
  const dims = `L ${ind.lengthMm.toFixed(1)} × W ${ind.widthMm.toFixed(1)} mm`;
  const derived = indicationMorphology(ind);
  if (ind.morphology === derived) {
    const morphology = derived === "linear" ? "Linear" : "Rounded";
    return `${morphology} indication ${dims}`;
  }
  return `declared: ${ind.morphology} (informational) — ${dims} classifies ${derived} per ASME B31.3 (L > 3W governs the verdict)`;
}

const TOGGLE =
  "inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-secondary";
const CHEVRON =
  "transition-transform motion-reduce:transition-none";

/**
 * F-03 for PT/MT cards: retry every pre-extraction skipped indication once
 * through the shared FIFO queue. Idempotent like the CML scan — retry() moves
 * the entry to `loading` immediately, so a second pass cannot duplicate it.
 */
export function retrySkippedIndicationNarratives(args: {
  store: NarrativeStore;
  indications: EvaluationResults["indications"];
  evaluatedAt: string;
  allowNarration: boolean;
}): number {
  return retrySkippedEntries({
    store: args.store,
    items: args.indications,
    allowNarration: args.allowNarration,
    keyOf: (indication) => narrativeKey(args.evaluatedAt, "ptmt", indication.id),
    payloadOf: (indication): NarrativeRequest => ({
      kind: "ptmt",
      evaluatedAt: args.evaluatedAt,
      indication,
    }),
  });
}

export function PtmtTriageList({
  indications,
  evaluatedAt,
  onUnresolvedCitation,
}: {
  indications: EvaluationResults["indications"];
  evaluatedAt: string | null;
  onUnresolvedCitation?: (id: string) => void;
}) {
  const { store, extraction, aiMode, allowNarration } = useReasoning();
  const { getEntry } = useNarrativeStream(store);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const toggle = (id: string) => setOpen((prev) => ({ ...prev, [id]: !prev[id] }));
  const blockedReason = retryBlockedReason(extraction, aiMode);

  // F-03: heal cards the user opened before extraction finished. The scan is
  // idempotent, so filter or StrictMode re-runs cannot duplicate a request.
  useEffect(() => {
    if (evaluatedAt === null) return;
    retrySkippedIndicationNarratives({ store, indications, evaluatedAt, allowNarration });
  }, [allowNarration, evaluatedAt, indications, store]);

  if (indications.length === 0) {
    return (
      <section aria-label="PT/MT triage" className="rounded-xl border border-border bg-card p-6">
        <h2 className="text-xl font-semibold">PT/MT triage</h2>
        <p className="mt-2 text-sm font-semibold">No PT/MT indications recorded</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Add structured indications or notes in the metadata form to triage surface flaws.
        </p>
      </section>
    );
  }

  return (
    <section aria-label="PT/MT triage" className="flex flex-col gap-4">
      <h2 className="text-xl font-semibold">PT/MT triage</h2>
      {indications.map((indication) => {
        const isOpen = Boolean(open[indication.id]);
        const key = evaluatedAt !== null ? narrativeKey(evaluatedAt, "ptmt", indication.id) : null;
        const entry = key !== null ? getEntry(key) : undefined;
        const payload: NarrativeRequest | null =
          evaluatedAt !== null
            ? { kind: "ptmt", evaluatedAt, indication }
            : null;
        return (
          <article
            key={indication.id}
            className="flex gap-4 rounded-xl border border-border bg-card p-6"
          >
            <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-400">
              <ArrowRight className="size-5" aria-hidden="true" />
            </div>
            <div className="flex flex-1 flex-col gap-3">
              <h3 className="font-semibold">Recommended next step</h3>
              <div className="flex flex-wrap items-center gap-2">
                <FlagBadge label={`[${indication.method}]`} tone="neutral" />
                <span className="text-sm text-muted-foreground">{dimensionsLine(indication)}</span>
              </div>
              <p className="text-sm text-muted-foreground">{indication.detail}</p>
              {indication.crackSuspect && (
                <p className="text-sm font-medium">{CRACK_SUSPECT_REVIEW_COPY}</p>
              )}
              <p className="font-mono text-xs text-muted-foreground">
                {clauseRefForMethod(indication.method)}
              </p>
              <button
                type="button"
                className={TOGGLE}
                aria-expanded={isOpen}
                aria-controls={`reasoning-ptmt-${indication.id}`}
                onClick={() => {
                  toggle(indication.id);
                  // First open fetches; re-opening an errored pane retries
                  // once narration is allowed. The store owns the UI-41 gate.
                  if (!isOpen && key !== null && payload !== null) {
                    const current = getEntry(key);
                    if (current === undefined || current.status === "error") {
                      store.open(key, payload, { allowNarration });
                    }
                  }
                }}
              >
                <ChevronDown
                  className={`size-4 ${CHEVRON} ${isOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                />
                {isOpen ? "Hide reasoning" : "View reasoning"}
              </button>
              {isOpen ? (
                <>
                  <div
                    id={`reasoning-ptmt-${indication.id}`}
                    aria-label={`Reasoning for ${indication.id}`}
                  >
                    <ReasoningPane
                      indication={indication}
                      metadata={undefined}
                      entry={
                        entry ?? { status: "error", text: "", errorReason: "narrative request unavailable in this render context" }
                      }
                      onUnresolvedCitation={onUnresolvedCitation}
                    />
                  </div>
                  {entry?.status === "error" && key !== null && payload !== null ? (
                    <RetryNarrativeButton
                      blockedMessage={blockedReason}
                      onRetry={() => store.retry(key, payload)}
                    />
                  ) : null}
                </>
              ) : null}
            </div>
            <VerdictChip verdict={indication.verdict} />
          </article>
        );
      })}
      {/* criteria.ptmt referenced for the chain thresholds — keep the import
          meaningful for the pane's per-method threshold block. */}
      <span className="hidden">{typeof criteria.ptmt.relevance_threshold_mm}</span>
    </section>
  );
}
