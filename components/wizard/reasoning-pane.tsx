"use client";

/**
 * ReasoningPane — 03-01 Task 2 (03-UI-SPEC "Reasoning-Pane Layout Contract").
 * Region order: (a) the deterministic chain — INPUTS / CLAUSE / LIMIT /
 * VERDICT rendered from the session's ReadingResult, visible in EVERY state
 * including error and fallback (UI-26); (b) the narrative region in one of
 * five states (loading / streaming / complete / error / fallback); (c) the
 * badge line — model badge + `tokens {n} · {s} s · —` (cost renders `—`
 * always: no price map exists, open-question resolution 2) and audit-stamp
 * lines.
 *
 * Citation rendering is renderer-enforced (UI-34/35): the pane tokenizes
 * narrative text itself; a resolved id renders a CitationChip labeled from
 * citations.json record fields; an UNRESOLVED id renders ZERO glyphs at its
 * position and gains an amber audit-stamp line naming it. An empty citations
 * array renders `—` in the CLAUSE segment (UI-48).
 *
 * Narrative region: `max-h-96 overflow-y-auto` (UI-46); prose wraps
 * (`whitespace-pre-wrap break-words`), metrics and chip labels never wrap
 * (UI-47). Model badges/caret never use the primary orange (03-00 accent
 * reserve: orange is primary-action only). entry shape = Plan 03-03's store
 * output — NarrativeEntryState is the contract between this pane and the
 * future hook.
 */
import { useEffect, useState, type ReactNode } from "react";
import { criteria } from "@/lib/calc/criteria";
import { toMm } from "@/lib/calc/units";
import { formatFixed } from "@/lib/wizard/format";
import { governingRateForDisplay, UNKNOWN_RATE_COPY } from "@/lib/report/content";
import { computedVerdictBasis, fallbackNarrative, fallbackNarrativeForIndication } from "@/lib/reasoning/fallback";
import { VerdictChip } from "@/components/wizard/verdict-chip";
import { CitationChip, type CitationRecord } from "@/components/wizard/citation-chip";
import { NarrativeDelayNotice } from "@/components/wizard/narrative-delay-notice";
import { tokenize } from "@/lib/reasoning/tokenizer";
import type {
  ComponentMetadata,
  PtmIndicationResult,
  ReadingResult,
  Unit,
} from "@/lib/ingest/session";

import type { NarrativeEntryState } from "@/hooks/use-narrative-stream";
export type { NarrativeEntryState } from "@/hooks/use-narrative-stream";

const CITATION_RECORDS = criteria.citations as readonly CitationRecord[];

function recordFor(id: string): CitationRecord | null {
  return CITATION_RECORDS.find((c) => c.id === id) ?? null;
}

const STEP_LABEL = "text-xs uppercase tracking-wide text-muted-foreground";
const CHAIN_VALUE = "font-mono text-sm tabular-nums";
const METRICS = "font-mono text-xs tabular-nums whitespace-nowrap text-muted-foreground";
const NO_METRICS = "— · — · —";

/** Verdict basis text restating the verdicts.ts band comparison (locked order).
 * CR-03: the gauge uncertainty is converted from the declared metadata unit to
 * canonical mm BEFORE display — the engine band-compared the converted value. */
function verdictBasis(
  reading: ReadingResult,
  metadata: ComponentMetadata,
  metadataUnit: Unit,
): string {
  return computedVerdictBasis(reading, metadata, metadataUnit);
}

/** Chip-or-nothing renderer for tokenized narrative text (zero-glyph rule). */
function NarrativeText({
  text,
  openCitation,
  onCitationToggle,
}: {
  text: string;
  openCitation: string | null;
  onCitationToggle: (id: string) => void;
}) {
  const segments = tokenize(text);
  const chunks: ReactNode[] = [];
  segments.forEach((segment, i) => {
    if (segment.kind === "text") {
      if (segment.value.length > 0) chunks.push(<span key={`t-${i}`}>{segment.value}</span>);
      return;
    }
    if (segment.kind === "incomplete") return; // zero glyphs (truncation case)
    const record = segment.resolved ? recordFor(segment.id) : null;
    if (!record) {
      // UI-35: zero glyphs at position; the id surfaces via the audit stamp
      // (the pane derives the unresolved list synchronously from the text).
      return;
    }
    chunks.push(
      <CitationChip
        key={`c-${i}-${segment.id}`}
        record={record}
        expanded={openCitation === segment.id}
        onToggle={onCitationToggle}
      />,
    );
  });
  return <>{chunks}</>;
}

/**
 * Distinct unresolved citation ids in a narrative text — resolved= false
 * cites plus incomplete (truncated) tokens. Pure, so the audit stamp renders
 * synchronously (SSR included).
 */
export function unresolvedCitationIds(text: string): string[] {
  const ids: string[] = [];
  for (const segment of tokenize(text)) {
    const id =
      segment.kind === "cite"
        ? segment.resolved
          ? null
          : segment.id
        : segment.kind === "incomplete"
          ? "(truncated token)"
          : null;
    if (id !== null && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

function clockStamp(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function ReasoningPane({
  reading,
  metadata,
  metadataUnit = "mm",
  indication,
  entry,
  onUnresolvedCitation,
}: {
  /** CML variant: the full ReadingResult chain (mutually exclusive with indication). */
  reading?: ReadingResult;
  metadata?: ComponentMetadata;
  /** CR-03: declared unit of `metadata`'s numerics (default "mm"). */
  metadataUnit?: Unit;
  /** PT/MT variant (03-04 Task 2): engine-emitted indication chain. */
  indication?: PtmIndicationResult;
  entry: NarrativeEntryState;
  onUnresolvedCitation?: (id: string) => void;
}) {
  if (!reading && !indication) {
    throw new Error("ReasoningPane requires reading or indication");
  }
  const subjectId = indication ? indication.id : (reading as ReadingResult).readingId;
  const [openCitation, setOpenCitation] = useState<string | null>(null);
  const [auditClock] = useState<string>(clockStamp()); // stable per mount

  const toggleCitation = (id: string) =>
    setOpenCitation((prev) => (prev === id ? null : id));

  const ptmtChain = indication ? (
    <div className="flex flex-col gap-3">
      <div>
        <p className={STEP_LABEL}>Inputs</p>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
          <span className={`${CHAIN_VALUE} whitespace-nowrap`}>
            <span className="mr-1 font-sans text-xs text-muted-foreground">Method</span>
            {indication.method}
          </span>
          <span className={`${CHAIN_VALUE} whitespace-nowrap`}>
            <span className="mr-1 font-sans text-xs text-muted-foreground">Dimensions</span>
            {`L ${indication.lengthMm.toFixed(1)} × W ${indication.widthMm.toFixed(1)} mm`}
          </span>
          <span className={`${CHAIN_VALUE} whitespace-nowrap`}>
            <span className="mr-1 font-sans text-xs text-muted-foreground">Count</span>
            {indication.count}
          </span>
          <span className={`${CHAIN_VALUE} whitespace-nowrap`}>
            <span className="mr-1 font-sans text-xs text-muted-foreground">Edge separation</span>
            {indication.edgeSeparationMm === null
              ? "—"
              : `${indication.edgeSeparationMm.toFixed(1)} mm`}
          </span>
          <span className={`${CHAIN_VALUE} whitespace-nowrap`}>
            <span className="mr-1 font-sans text-xs text-muted-foreground">Crack suspect</span>
            {indication.crackSuspect ? "yes" : "no"}
          </span>
          {(
            [
              ["Relevance threshold", criteria.ptmt.relevance_threshold_mm],
              ["Max rounded dimension", criteria.ptmt.limits.max_rounded_dimension_mm],
            ] as const
          ).map(([label, value]) => (
            <span key={label} className={`${CHAIN_VALUE} whitespace-nowrap`}>
              <span className="mr-1 font-sans text-xs text-muted-foreground">{label}</span>
              {value} mm
            </span>
          ))}
        </div>
      </div>
      <div>
        <p className={STEP_LABEL}>Clause</p>
        <div className="mt-1 flex flex-wrap items-start gap-2">
          {(() => {
            const record = recordFor(indication.citationId);
            return record ? (
              <CitationChip
                record={record}
                expanded={openCitation === indication.citationId}
                onToggle={toggleCitation}
              />
            ) : null;
          })()}
        </div>
      </div>
      <div>
        <p className={STEP_LABEL}>Limit</p>
        <p className="mt-1 text-sm">{indication.detail}</p>
      </div>
      <div>
        <p className={STEP_LABEL}>Verdict</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <VerdictChip verdict={indication.verdict} />
        </div>
      </div>
    </div>
  ) : null;

  const chain = reading ? (
    <div className="flex flex-col gap-3">
      <div>
        <p className={STEP_LABEL}>Inputs</p>
        <div className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
          {(
            [
              ["t-actual", formatFixed(reading.tActualMm, 2)],
              ["t-pressure", formatFixed(reading.tPressureMm, 2)],
              ["t-structural", formatFixed(reading.tStructuralMm, 2)],
              ["t-required", formatFixed(reading.tRequiredMm, 2)],
              ["CR_LT", formatFixed(reading.crLtMmYr, 3)],
              ["CR_ST", formatFixed(reading.crStMmYr, 3)],
              ["CR governing", formatFixed(governingRateForDisplay(reading.crGoverningMmYr), 3)],
              ["RL", formatFixed(reading.rlYears, 1)],
            ] as const
          ).map(([label, value]) => (
            <span key={label} className={`${CHAIN_VALUE} whitespace-nowrap`}>
              <span className="mr-1 font-sans text-xs text-muted-foreground">{label}</span>
              {value}
            </span>
          ))}
        </div>
      </div>
      <div>
        <p className={STEP_LABEL}>Clause</p>
        <div className="mt-1 flex flex-wrap items-start gap-2">
          {reading.citations.length === 0 ? (
            <span className={CHAIN_VALUE}>—</span> // UI-48: never a silent gap
          ) : (
            reading.citations.map((id) => {
              const record = recordFor(id);
              return record ? (
                <CitationChip
                  key={id}
                  record={record}
                  expanded={openCitation === id}
                  onToggle={toggleCitation}
                />
              ) : null; // engine ids are always in the allowlist; defensive
            })
          )}
        </div>
      </div>
      <div>
        <p className={STEP_LABEL}>Limit</p>
        <p className={`${CHAIN_VALUE} mt-1 whitespace-nowrap`}>
          {`t-required ${formatFixed(reading.tRequiredMm, 2)} mm ± ${formatFixed(toMm((metadata as ComponentMetadata).gaugeUncertainty, metadataUnit), 2)} mm gauge uncertainty`}
        </p>
        {governingRateForDisplay(reading.crGoverningMmYr) !== null ? (
          <p className={`${CHAIN_VALUE} whitespace-nowrap`}>
            {`CR governing ${formatFixed(reading.crGoverningMmYr, 3)} mm/yr`}
          </p>
        ) : <p className="text-sm text-muted-foreground">{UNKNOWN_RATE_COPY}</p>}
      </div>
      <div>
        <p className={STEP_LABEL}>Verdict</p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <VerdictChip verdict={reading.verdict} />
          <span className="text-sm">
            {verdictBasis(reading, metadata as ComponentMetadata, metadataUnit)}
          </span>
        </div>
      </div>
    </div>
  )
  : ptmtChain;

  const streaming = entry.status === "streaming";
  const narrativeText = entry.status === "fallback" ? (entry.fallbackText ?? "") : entry.text;
  const unresolved = unresolvedCitationIds(narrativeText);
  // Store reasons are complete sentences; the copy below adds its own period.
  const errorReasonText = (entry.errorReason ?? "request failed").replace(/(?:\.|…)+$/, "");

  // Client-side notification hook (the stamp rendering above is synchronous
  // and SSR-safe); reported ids mirror the rendered stamps exactly.
  useEffect(() => {
    if (!onUnresolvedCitation) return;
    for (const id of unresolved) onUnresolvedCitation(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narrativeText]);

  return (
    <div
      className="max-w-3xl rounded-lg border border-border bg-card p-4"
      aria-label={`Reasoning for ${subjectId}`}
    >
      <p className="mb-2 text-xs font-semibold">Computed engineering facts</p>
      {chain}
      {entry.status !== "fallback" && entry.errorCode !== "ai_disabled" && (
        <details className="mt-3 rounded border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">Computed numeric explanation</summary>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm">
            <NarrativeText text={reading
              ? fallbackNarrative(reading, metadata as ComponentMetadata, metadataUnit)
              : fallbackNarrativeForIndication(indication as PtmIndicationResult, criteria.ptmt)}
              openCitation={openCitation} onCitationToggle={toggleCitation} />
          </p>
        </details>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {entry.status === "fallback" ? "Explanation from computed facts." : "AI draft — qualitative explanation, not an approved inspection conclusion. Use the computed facts for quantities and units; a qualified inspector must review the interpretation."}
      </p>

      {/* Migration notice — collapsed by default, outside the narrative scroll
          box so it stays readable while the first token is pending. Constrained
          to a readable measure: the detail row spans the full wide results
          table, so an unconstrained bubble would clip off-screen. */}
      <div className="mt-4 max-w-3xl">
        <NarrativeDelayNotice />
      </div>

      {/* Narrative region — UI-46: internal scroll so a long rationale never
          pushes the PT/MT list and footnotes below the fold. */}
      <div className="mt-3 max-h-96 overflow-y-auto" aria-busy={streaming || undefined}>
        {entry.status === "loading" && (
          <p role="status" className="text-sm text-muted-foreground">
            Requesting narrative…
          </p>
        )}
        {streaming && (
          <>
            <p
              role="status"
              className="text-xs text-muted-foreground"
            >
              Streaming narrative…
            </p>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-normal">
              <NarrativeText
                text={entry.text}
                openCitation={openCitation}
                onCitationToggle={toggleCitation}
                
              />
              <span
                className="ml-0.5 inline-block h-4 w-2 animate-pulse bg-muted-foreground motion-reduce:animate-none"
                aria-hidden="true"
              />
            </p>
          </>
        )}
        {entry.status === "complete" && (
          <p className="whitespace-pre-wrap break-words text-sm leading-normal">
            <NarrativeText
              text={entry.text}
              openCitation={openCitation}
              onCitationToggle={toggleCitation}
              
            />
          </p>
        )}
        {entry.status === "error" && (
          // WR-03: the pane itself never renders a retry control — it has no
          // access to the extraction-pack gate. The one retry affordance lives
          // in the surrounding detail row / triage card, where it can be
          // disabled and explained.
          <p
            role={entry.errorCode === "ai_disabled" ? "status" : "alert"}
            className={entry.errorCode === "ai_disabled" ? "text-sm text-muted-foreground" : "text-sm text-fail"}
          >
            {entry.errorCode === "ai_disabled"
              ? "AI generation is off. The computed facts remain available above."
              : `Narrative unavailable: ${errorReasonText}. The computed verdict is unaffected.`}
          </p>
        )}
        {entry.status === "fallback" && (
          <>
            <span className="inline-flex h-6 items-center rounded border border-border px-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Deterministic fallback
            </span>
            <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-normal">
              <NarrativeText
                text={narrativeText}
                openCitation={openCitation}
                onCitationToggle={toggleCitation}
                
              />
            </p>
            <p className={`mt-2 ${METRICS}`}>{NO_METRICS}</p>
          </>
        )}
      </div>

      {/* Badge line — 12px; model IDs verbatim (never uppercase-transformed);
          cost is always `—` (no price map, no NEBIUS_PRICE_* env). */}
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        {entry.status === "fallback" && (
          <span className="inline-flex h-6 items-center whitespace-nowrap rounded border border-border px-2 font-semibold uppercase tracking-wide text-muted-foreground">
            Deterministic fallback
          </span>
        )}
        {entry.status === "complete" && entry.model && (
          <span className="inline-flex h-6 items-center whitespace-nowrap rounded border border-border px-2 font-semibold text-muted-foreground">
            {entry.model}
          </span>
        )}
        {entry.status === "complete" && (
          <span className={METRICS}>
            {entry.usage
              ? `tokens ${(entry.usage.promptTokens + entry.usage.completionTokens).toLocaleString("en-US")} · ${(entry.usage.latencyMs / 1000).toFixed(1)} s · —`
              : NO_METRICS}
          </span>
        )}
        {unresolved.map((id) => (
          <span key={id} className="w-full text-xs text-[var(--status-recheck,var(--recheck))]">
            {`Unresolved citation blocked: '${id}' — rendered blank (audit ${auditClock}).`}
          </span>
        ))}
      </div>
    </div>
  );
}
