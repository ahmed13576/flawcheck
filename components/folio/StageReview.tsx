import { AiPreferenceControl } from "@/components/wizard/ai-preference-control";
import { useCallback } from "react";
import { blockingChecks, hasBlockers, metadataProblems, unchangedWizardDemoScope } from "@/lib/wizard/reducer";
import { useWizard } from "@/components/wizard/wizard-context";
import { ColumnMappingPanel } from "@/components/wizard/column-mapping-panel";
import { ParsedRowTable } from "@/components/wizard/parsed-row-table";
import { MetadataForm } from "@/components/wizard/metadata-form";
import { PtmtEntry } from "@/components/wizard/ptmt-entry";
import { DemoBanner } from "@/components/wizard/demo-banner";
import { ASSESSMENT_SCOPE_COPY, FROZEN_FULL_BENCHMARK_COPY, MODEL_TRANSFER_COPY, MODEL_DISABLE_SCOPE_COPY } from "@/lib/report/content";
import type { TargetField, Unit } from "@/lib/ingest/session";

function blockerSummary(parts: {
  rowErrors: number;
  unmapped: number;
  metadataProblems: number;
  ptmtProblems: number;
  unitsUndeclared: boolean;
}): string {
  const segments: string[] = [];
  if (parts.rowErrors > 0) {
    segments.push(`${parts.rowErrors} row ${parts.rowErrors === 1 ? "error" : "errors"}`);
  }
  if (parts.unmapped > 0) {
    segments.push(`${parts.unmapped} unmapped ${parts.unmapped === 1 ? "column" : "columns"}`);
  }
  if (parts.metadataProblems > 0) {
    segments.push(
      `${parts.metadataProblems} metadata ${parts.metadataProblems === 1 ? "problem" : "problems"}`,
    );
  }
  if (parts.unitsUndeclared) {
    segments.push("units not declared");
  }
  if (parts.ptmtProblems > 0) segments.push(`${parts.ptmtProblems} incomplete PT/MT indications`);
  return segments.length > 0 ? segments.join(" · ") : "All checks passed";
}

export function StageReview() {
  const { state, dispatch } = useWizard();
  const blockers = blockingChecks(state);
  const gated = hasBlockers(blockers);
  const attentionItems =
    blockers.rowErrors +
    blockers.unmappedRequired.length +
    blockers.metadataProblems.length +
    blockers.ptmtProblems +
    (blockers.unitsUndeclared ? 1 : 0);

  const handleMap = useCallback(
    (field: TargetField, header: string | null) =>
      dispatch({ type: "set-mapping", field, header }),
    [dispatch],
  );
  const handleEditCell = useCallback(
    (row: number, header: string, value: string) =>
      dispatch({ type: "set-row-cell", row, header, value }),
    [dispatch],
  );
  const handlePage = useCallback(
    (page: number) => dispatch({ type: "set-page", page }),
    [dispatch],
  );
  const handleCsvUnit = useCallback(
    (unit: Unit) => dispatch({ type: "set-csv-thickness-unit", unit }),
    [dispatch],
  );

  return (
    <section
      aria-label="Screen 2 — Review & Metadata"
      className="spread spread--hero"
    >
      <div className="spread-container">
        {state.ui.demoScope ? <DemoBanner scope={state.ui.demoScope} /> : null}
        {unchangedWizardDemoScope(state) === "full" && <p role="note" className="mb-4 border-2 border-[var(--vermilion-ink)] bg-[var(--paper-raised)] p-4 text-sm">{FROZEN_FULL_BENCHMARK_COPY}</p>}

        <div className="mb-8 border-b border-[var(--ink)] pb-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <p className="kicker">STAGE 02 OF 04 · REVIEW &amp; COMPONENT METADATA</p>
              <h1 tabIndex={-1} data-screen-heading className="headline-display">
                Review your inspection setup.
              </h1>
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="border border-[var(--ink)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium num">
                {state.csv.rowCount.toLocaleString("en-US")} readings parsed
              </span>
              {attentionItems > 0 ? (
                <span className="border border-[var(--vermilion-ink)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--vermilion-ink)] num">
                  {attentionItems} attention {attentionItems === 1 ? "item" : "items"}
                </span>
              ) : (
                <span className="border border-[var(--violet-ink)] bg-[var(--paper-raised)] px-3 py-1 text-xs font-medium text-[var(--violet-ink)]">
                  Ready for evaluation
                </span>
              )}
            </div>
          </div>
          <p className="lede mt-3">
            Confirm CSV column mappings, inline row edits, component design conditions, and any
            PT/MT surface indications before invoking the deterministic engine.
          </p>
          {state.source.filename ? (
            <p className="mono-meta mt-3">
              Register: {state.source.filename} · CSV unit: {state.units.csvThickness} · Metadata unit:{" "}
              {state.units.metadata}
            </p>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col gap-6 lg:col-span-7">
            <ColumnMappingPanel
              headers={state.csv.headers}
              mapping={state.mapping}
              units={state.units}
              onMap={handleMap}
              onCsvThicknessUnit={handleCsvUnit}
            />
            <ParsedRowTable
              rows={state.rows}
              rowCount={state.csv.rowCount}
              page={state.ui.page}
              mapping={state.mapping}
              issues={state.ui.rowIssues}
              onEditCell={handleEditCell}
              onPageChange={handlePage}
            />
          </div>

          <div className="flex flex-col gap-6 lg:col-span-5">
            <MetadataForm
              draft={state.ui.metadataDraft}
              metadataUnit={state.units.metadata}
              problems={metadataProblems(state.ui.metadataDraft)}
              onField={(field, value) => dispatch({ type: "set-metadata-field", field, value })}
              onMetadataUnit={(unit) => dispatch({ type: "set-metadata-unit", unit })}
            />
            <PtmtEntry
              notes={state.ptmt.notes}
              indications={state.ptmt.indications}
              onNotes={(notes) => dispatch({ type: "set-ptmt-notes", notes })}
            />
          </div>
        </div>

        <p className="mt-6 border border-[var(--rule)] bg-[var(--paper-raised)] p-4 text-sm">{ASSESSMENT_SCOPE_COPY}</p>
        <aside aria-label="Evaluation data sharing" className="mt-3 space-y-2 border border-[var(--rule)] p-4 text-sm">
          <p>{MODEL_TRANSFER_COPY}</p>
          <p>{MODEL_DISABLE_SCOPE_COPY}</p>
                <AiPreferenceControl />
        </aside>
        <div className="review-actions sticky bottom-0 z-20 mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--ink)] bg-[var(--paper-raised)]/95 px-4 py-3 backdrop-blur-sm">
          <button
            type="button"
            onClick={() => dispatch({ type: "set-screen", screen: 1 })}
            className="folio-btn-secondary"
          >
            Back to ingest
          </button>

          <span className="hidden text-xs text-[var(--ink-2)] lg:inline">
            Step 2 of 4 · Evaluation unlocks when required fields and units pass validation
          </span>

          <div className="flex flex-wrap items-center gap-3">
            <p
              aria-live="polite"
              className="border border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5 font-mono text-xs text-[var(--ink)]"
            >
              {blockerSummary({
                rowErrors: blockers.rowErrors,
                unmapped: blockers.unmappedRequired.length,
                metadataProblems: blockers.metadataProblems.length,
                ptmtProblems: blockers.ptmtProblems,
                unitsUndeclared: blockers.unitsUndeclared,
              })}
            </p>
            <button
              type="button"
              disabled={gated || state.ui.evaluating}
              onClick={() => {
                dispatch({ type: "evaluation-start" });
                setTimeout(() => dispatch({ type: "run-evaluation" }), 20);
              }}
              className="folio-btn-primary"
            >
              {state.ui.evaluating ? "Evaluating…" : "Run evaluation"}
            </button>
          </div>
        </div>

        {state.ui.evaluationError ? (
          <p role="alert" className="mt-3 text-sm text-fail">
            Evaluation failed: {state.ui.evaluationError}. Check the review table and try again.
          </p>
        ) : null}
      </div>
    </section>
  );
}
