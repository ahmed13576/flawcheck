"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { Download, FileText, Search } from "lucide-react";
import { useWizard } from "@/components/wizard/wizard-context";
import { ReasoningProvider, useReasoning } from "@/components/wizard/reasoning-context";
import { PipelineStatusBar } from "@/components/wizard/pipeline-status-bar";
import { SummaryStrip } from "@/components/wizard/summary-strip";
import { FindingsBrief } from "@/components/wizard/findings-brief";
import { ResultsTable, RESULTS_PAGE_SIZE } from "@/components/wizard/results-table";
import { PtmtTriageList } from "@/components/wizard/ptmt-triage-list";
import { verdictLabel } from "@/components/wizard/verdict-chip";
import { filterReadings, FILTER_RESET_PAGE, type ResultsTab } from "@/components/wizard/screen-results";
import { formatEvaluatedAt } from "@/lib/wizard/format";
import {
  buildReportSnapshot,
  readReportSnapshot,
  withSignOff,
  writeReportSnapshot,
} from "@/lib/report/session-snapshot";
import { buildAuditSteps, computeInputHash, writeReportAudit } from "@/lib/report/audit";
import {
  REPORT_UNIT_ASSUMPTION_COPY,
  VERDICT_GLOSSARY,
  VERDICT_GLOSSARY_ORDER,
  citationRef,
} from "@/lib/report/content";
import type { ParsedRow, TargetField, Unit } from "@/lib/ingest/session";
import {
  buildCampaignTrendPackage,
  buildDumbbellItems,
  buildHeatmapMatrix,
  buildHeroMetrics,
  buildLimitingFanPackage,
  buildScatterRegression,
  buildTankSummaries,
  buildUnitMatrixEntries,
  buildWaffleAndFlags,
} from "@/lib/analytics/folio";
import { Spread01Overview } from "@/components/folio/spreads/Spread01Overview";
import { Spread02Disposition } from "@/components/folio/spreads/Spread02Disposition";

// The chart-heavy spreads are split into their own chunks. The register and
// the first two spreads stay in the initial results chunk.
const Spread03Dumbbell = dynamic(
  () =>
    import("@/components/folio/spreads/Spread03Dumbbell").then(
      (mod) => mod.Spread03Dumbbell,
    ),
  { ssr: false },
);
const Spread04RotatedBars = dynamic(
  () =>
    import("@/components/folio/spreads/Spread04RotatedBars").then(
      (mod) => mod.Spread04RotatedBars,
    ),
  { ssr: false },
);
const Spread05Timeline = dynamic(
  () =>
    import("@/components/folio/spreads/Spread05Timeline").then(
      (mod) => mod.Spread05Timeline,
    ),
  { ssr: false },
);
const Spread06ScrollyFan = dynamic(
  () =>
    import("@/components/folio/spreads/Spread06ScrollyFan").then(
      (mod) => mod.Spread06ScrollyFan,
    ),
  { ssr: false },
);
const Spread07Heatmap = dynamic(
  () =>
    import("@/components/folio/spreads/Spread07Heatmap").then(
      (mod) => mod.Spread07Heatmap,
    ),
  { ssr: false },
);
const Spread08WaffleFlags = dynamic(
  () =>
    import("@/components/folio/spreads/Spread08WaffleFlags").then(
      (mod) => mod.Spread08WaffleFlags,
    ),
  { ssr: false },
);
const Spread09Scatter = dynamic(
  () =>
    import("@/components/folio/spreads/Spread09Scatter").then(
      (mod) => mod.Spread09Scatter,
    ),
  { ssr: false },
);

function AuditWriter({
  evaluatedAt,
  rows,
  mapping,
  units,
}: {
  evaluatedAt: string | null;
  rows: ParsedRow[];
  mapping: Record<TargetField, string | null>;
  units: { csvThickness: Unit; metadata: Unit };
}) {
  const { store, extraction } = useReasoning();
  useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => store.version(),
    () => store.version(),
  );
  const inputHashRef = useRef<Promise<string> | null>(null);

  useEffect(() => {
    if (!evaluatedAt) return;
    let cancelled = false;
    const extractionTelemetry =
      extraction.state === "complete"
        ? {
            promptTokens: extraction.usage.promptTokens,
            completionTokens: extraction.usage.completionTokens,
            latencyMs: extraction.usage.latencyMs,
            model: extraction.usage.model,
          }
        : null;
    const narrativeTelemetry =
      store.narrativeModel() !== null
        ? {
            model: store.narrativeModel() as string,
            promptTokens: store.totals().promptTokens,
            completionTokens: store.totals().completionTokens,
            latencyMs: store.totals().latencyMs,
          }
        : null;

    if (!inputHashRef.current) {
      inputHashRef.current = computeInputHash(rows, mapping, units);
    }
    inputHashRef.current.then((hash) => {
      if (cancelled) return;
      writeReportAudit({
        evaluatedAt,
        inputHash: hash,
        steps: buildAuditSteps(extractionTelemetry, narrativeTelemetry),
      });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evaluatedAt, extraction, store.version()]);

  return null;
}

function StatusRegion() {
  const { extraction } = useReasoning();
  return (
    <div className="flex flex-col gap-3">
      {extraction.state === "failed" ? (
        <div
          role="alert"
          className="border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          Extraction failed: {extraction.message}. Narrative generation was skipped — deterministic
          verdicts below are unaffected.
        </div>
      ) : null}
      <PipelineStatusBar />
    </div>
  );
}

export function StageResultsFolio({
  onOpenReport,
}: {
  onOpenReport: () => void;
}) {
  const { state, dispatch } = useWizard();
  const results = state.results;
  const [selectedCmlId, setSelectedCmlId] = useState<string | null>(null);
  const [tab, setTab] = useState<ResultsTab>("all");
  const [query, setQuery] = useState("");
  const [savedVisible, setSavedVisible] = useState(false);
  const [csvDownloading, setCsvDownloading] = useState(false);
  const [unresolvedCitations, setUnresolvedCitations] = useState<Set<string>>(new Set());
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const metrics = useMemo(
    () => (results ? buildHeroMetrics(results, state.metadata) : null),
    [results, state.metadata],
  );
  const unitEntries = useMemo(
    () => (results ? buildUnitMatrixEntries(results.readings, state.metadata.gaugeUncertainty) : []),
    [results, state.metadata.gaugeUncertainty],
  );
  const tankRows = useMemo(
    () => (results ? buildTankSummaries(results.readings) : []),
    [results],
  );
  const dumbbellItems = useMemo(
    () => (results ? buildDumbbellItems(results.readings, state.metadata.gaugeUncertainty, 12) : []),
    [results, state.metadata.gaugeUncertainty],
  );
  const trendPackage = useMemo(
    () => (results ? buildCampaignTrendPackage(results.readings, state.metadata.gaugeUncertainty) : null),
    [results, state.metadata.gaugeUncertainty],
  );
  const fanPackage = useMemo(
    () => (results ? buildLimitingFanPackage(results.readings, state.metadata.gaugeUncertainty) : null),
    [results, state.metadata.gaugeUncertainty],
  );
  const heatmapMatrix = useMemo(
    () => (results ? buildHeatmapMatrix(results.readings) : null),
    [results],
  );
  const waffleData = useMemo(
    () => (results ? buildWaffleAndFlags(results.readings, state.metadata.gaugeUncertainty) : null),
    [results, state.metadata.gaugeUncertainty],
  );
  const scatterData = useMemo(
    () => (results ? buildScatterRegression(results.readings, state.metadata.gaugeUncertainty) : null),
    [results, state.metadata.gaugeUncertainty],
  );

  const visibleReadings = useMemo(
    () => (results ? filterReadings(results.readings, tab, query) : []),
    [results, tab, query],
  );
  const readingIndex = useMemo(
    () =>
      results
        ? new Map(results.readings.map((reading, index) => [reading, index]))
        : new Map(),
    [results],
  );
  const register = useMemo(
    () => (results ? { readings: results.readings, indexByReading: readingIndex } : undefined),
    [results, readingIndex],
  );

  if (!results || results.readings.length === 0 || !metrics || !trendPackage || !fanPackage || !heatmapMatrix || !waffleData || !scatterData) {
    return (
      <section className="spread spread--hero" aria-label="Screen 3 — Results">
        <div className="spread-container">
          <h1 tabIndex={-1} data-screen-heading className="headline-h2">
            No evaluation yet.
          </h1>
          <p className="lede mt-3">
            Ingest a CSV register and confirm component metadata, then run the evaluation to
            populate all ten analytics spreads.
          </p>
          <button
            type="button"
            className="folio-btn-primary mt-6"
            onClick={() => dispatch({ type: "set-screen", screen: 1 })}
          >
            Return to Stage 01
          </button>
        </div>
      </section>
    );
  }

  const handleSaveReview = () => {
    const snapshot = buildReportSnapshot(state, state.ui.evaluatedAt);
    if (snapshot) {
      // Keep a sign-off that belongs to this evaluation; a new evaluation
      // starts unsigned so the inspector has to sign the new numbers.
      const stored = readReportSnapshot();
      const signed =
        stored?.evaluatedAt === snapshot.evaluatedAt && stored.signOff
          ? withSignOff(snapshot, stored.signOff)
          : snapshot;
      writeReportSnapshot(signed);
    }
    setSavedVisible(true);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => setSavedVisible(false), 2500);
  };

  const handleDownloadCanonicalCsv = async () => {
    const snapshot = buildReportSnapshot(state, state.ui.evaluatedAt);
    if (!snapshot) return;
    setCsvDownloading(true);
    try {
      const res = await fetch("/api/report/csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshot }),
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `flawcheck-canonical-${(state.ui.evaluatedAt ?? new Date().toISOString()).slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setCsvDownloading(false);
    }
  };

  const jumpAndHighlightCml = (cmlId: string) => {
    setSelectedCmlId(cmlId);
    setQuery(cmlId);
    setTab("all");
    dispatch({ type: "set-page", page: FILTER_RESET_PAGE });
    const el = document.getElementById("spread-10");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  };

  const selectCmlInTable = (cmlId: string | null) => {
    setSelectedCmlId(cmlId);
    if (!cmlId) return;
    setTab("all");
    setQuery("");
    const idx = results.readings.findIndex((r) => (r.cml ?? r.location) === cmlId);
    if (idx >= 0) {
      const targetPage = Math.floor(idx / RESULTS_PAGE_SIZE) + 1;
      dispatch({ type: "set-page", page: targetPage });
    }
  };

  return (
    <ReasoningProvider
      key={state.ui.evaluatedAt ?? "none"}
      results={results}
      metadata={state.metadata}
      notes={state.ptmt.notes}
      indications={results.indications}
      units={state.units}
      evaluatedAt={state.ui.evaluatedAt ?? ""}
      rows={state.rows}
      mapping={state.mapping}
    >
      <AuditWriter
        evaluatedAt={state.ui.evaluatedAt}
        rows={state.rows}
        mapping={state.mapping}
        units={state.units}
      />

      {/* Spreads 01..09 */}
      <Spread01Overview
        metrics={metrics}
        entries={unitEntries}
        sourceFilename={state.source.filename}
        demoScope={state.ui.demoScope}
        selectedCmlId={selectedCmlId}
        onSelectCml={selectCmlInTable}
      />

      <Spread02Disposition rows={tankRows} totalSummary={results.summary} />

      <Spread03Dumbbell
        items={dumbbellItems}
        tNominalMm={state.metadata.tNominal}
        onSelectCml={jumpAndHighlightCml}
      />

      <Spread04RotatedBars tankRows={tankRows} totalSummary={results.summary} />

      <Spread05Timeline trendPackage={trendPackage} />

      <Spread06ScrollyFan
        fanPackage={fanPackage}
        gaugeUncertaintyMm={state.metadata.gaugeUncertainty}
        onSelectCml={jumpAndHighlightCml}
      />

      <Spread07Heatmap
        matrix={heatmapMatrix}
        selectedCmlId={selectedCmlId}
        onSelectCml={selectCmlInTable}
      />

      <Spread08WaffleFlags data={waffleData} />

      <Spread09Scatter
        points={scatterData.points}
        regression={scatterData.regression}
        selectedCmlId={selectedCmlId}
        onSelectCml={jumpAndHighlightCml}
      />

      {/* Spread 10: Full Findings Register, Nemotron Reasoning, PT/MT Triage & Export */}
      <section
        id="spread-10"
        className="spread"
        aria-labelledby="spread-10-title"
      >
        <div className="spread-container flex flex-col gap-6">
          <div className="border-b border-[var(--ink)] pb-4">
            <p className="kicker">SPREAD 10 · FULL REGISTER, NEMOTRON REASONING &amp; AUDIT CONSOLE</p>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <h2 id="spread-10-title" className="headline-h2" style={{ maxWidth: "24ch" }}>
                Searchable CML register &amp; AI reasoning.
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={csvDownloading}
                  onClick={handleDownloadCanonicalCsv}
                  className="folio-btn-secondary"
                >
                  <Download className="size-4" aria-hidden="true" />
                  <span>{csvDownloading ? "Exporting CSV…" : "Download Canonical CSV"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleSaveReview();
                    onOpenReport();
                  }}
                  className="folio-btn-primary"
                >
                  <FileText className="size-4" aria-hidden="true" />
                  <span>Open report preview</span>
                </button>
              </div>
            </div>
          </div>

          <StatusRegion />

          <SummaryStrip summary={results.summary} />

          <FindingsBrief summary={results.summary} readings={results.readings} />

          {/* Tabs + Search + Selected CML indicator */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-y border-[var(--rule)] py-3">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Findings filter">
              <button
                type="button"
                aria-pressed={tab === "all"}
                onClick={() => {
                  setTab("all");
                  dispatch({ type: "set-page", page: FILTER_RESET_PAGE });
                }}
                className="seg-btn"
              >
                All findings
              </button>
              <button
                type="button"
                aria-pressed={tab === "attention"}
                onClick={() => {
                  setTab("attention");
                  dispatch({ type: "set-page", page: FILTER_RESET_PAGE });
                }}
                className="seg-btn"
              >
                Needs attention
              </button>
              {selectedCmlId ? (
                <button
                  type="button"
                  onClick={() => setSelectedCmlId(null)}
                  className="seg-btn"
                >
                  Highlighted: {selectedCmlId} ×
                </button>
              ) : null}
            </div>

            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 size-4 text-[var(--ink-3)]" aria-hidden="true" />
              <input
                type="text"
                aria-label="Search CML or location"
                placeholder="Search CML or location"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  dispatch({ type: "set-page", page: FILTER_RESET_PAGE });
                }}
                className="text-input pl-9"
              />
            </div>
          </div>

          {visibleReadings.length === 0 ? (
            <p className="border border-[var(--rule)] bg-[var(--paper-raised)] p-6 text-sm text-[var(--ink-2)]">
              No readings match the current filters.
            </p>
          ) : (
            <ResultsTable
              readings={visibleReadings}
              register={register}
              page={state.ui.page}
              onPageChange={(page) => dispatch({ type: "set-page", page })}
              metadata={state.metadata}
              evaluatedAt={state.ui.evaluatedAt ?? undefined}
              highlightedCmlId={selectedCmlId}
            />
          )}

          {/* Verdict Glossary */}
          <div aria-label="Verdict glossary" className="grid grid-cols-1 gap-3 border-t border-[var(--rule)] pt-4 md:grid-cols-3">
            {VERDICT_GLOSSARY_ORDER.map((verdict) => {
              const entry = VERDICT_GLOSSARY[verdict];
              return (
                <div key={verdict} className="border border-[var(--rule)] bg-[var(--paper-raised)] p-3">
                  <p className="text-xs font-semibold">{verdictLabel(verdict)}</p>
                  <p className="mt-1 text-xs text-[var(--ink-2)]">{entry.plain}</p>
                  <p className="mt-1 font-mono text-[11px] text-[var(--ink-3)]">
                    {citationRef(entry.citationId ?? "")}
                  </p>
                </div>
              );
            })}
          </div>

          <PtmtTriageList
            indications={results.indications}
            evaluatedAt={state.ui.evaluatedAt}
            onUnresolvedCitation={(id) =>
              setUnresolvedCitations((prev) => {
                if (prev.has(id)) return prev;
                const next = new Set(prev);
                next.add(id);
                return next;
              })
            }
          />
          {unresolvedCitations.size > 0 ? (
            <p className="font-mono text-xs text-[var(--ink-2)]">
              {`Citation audit: ${unresolvedCitations.size} unresolved citation(s) blocked at renderer.`}
            </p>
          ) : null}

          <div
            className="flex flex-col gap-1 border-t border-[var(--rule)] pt-3 font-mono text-xs text-[var(--ink-3)]"
            role="status"
            aria-label="Evaluation completion"
          >
            <span>
              {REPORT_UNIT_ASSUMPTION_COPY.replace("{csv}", state.units.csvThickness).replace(
                "{meta}",
                state.units.metadata,
              )}
            </span>
            <span>
              {`Source: ${state.source.filename} · ${state.csv.rowCount.toLocaleString("en-US")} rows` +
                (state.ui.evaluatedAt ? ` · evaluated ${formatEvaluatedAt(state.ui.evaluatedAt)}` : "")}
            </span>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ink)] pt-4">
            <button
              type="button"
              onClick={() => dispatch({ type: "set-screen", screen: 2 })}
              className="folio-btn-secondary"
            >
              Back to metadata
            </button>

            <div className="flex flex-wrap items-center gap-3">
              {savedVisible ? (
                <span role="status" className="text-xs text-[var(--ink-2)]">
                  Saved — this session only
                </span>
              ) : null}
              <button type="button" onClick={handleSaveReview} className="folio-btn-secondary">
                Save review
              </button>
              <button
                type="button"
                onClick={() => {
                  handleSaveReview();
                  onOpenReport();
                }}
                className="folio-btn-primary"
              >
                Open report preview
              </button>
            </div>
          </footer>
        </div>
      </section>
    </ReasoningProvider>
  );
}
