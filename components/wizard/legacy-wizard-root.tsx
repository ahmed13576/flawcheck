"use client";

import { buildCurrentReportSnapshot } from "@/lib/wizard/report-snapshot";

/**
 * Wizard root — header chrome (FlawCheck / NDT Inspection Copilot), step
 * indicator, demo provenance banner (UI-21: persists on Screens 2-3), and the
 * three screens. Focus moves to the new screen's <h1> after transitions
 * (UI-22, a11y floor 8). 03-00b: auto-writes the session-only report snapshot
 * whenever results exist so /report (Task 2) is reviewable by direct URL.
 */
import { useCallback, useEffect, useMemo } from "react";
import { ShieldCheck } from "lucide-react";
import { StepIndicator } from "@/components/wizard/step-indicator";
import { WizardProvider, useWizard } from "@/components/wizard/wizard-context";
import { ScreenIngest } from "@/components/wizard/screen-ingest";
import { ScreenReview } from "@/components/wizard/screen-review";
import { ScreenResults } from "@/components/wizard/screen-results";
import { MetadataForm } from "@/components/wizard/metadata-form";
import { PtmtEntry } from "@/components/wizard/ptmt-entry";
import { ConfirmDialog } from "@/components/wizard/confirm-dialog";
import { metadataProblems, type MetadataDraftField } from "@/lib/wizard/reducer";
import { DemoBanner } from "@/components/wizard/demo-banner";
import {
  writeReportSnapshot,
} from "@/lib/report/session-snapshot";

function WizardRoot() {
  const { state, dispatch } = useWizard();
  const { ui } = state;

  const metadataProblemsMemo = useMemo(
    () => metadataProblems(ui.metadataDraft),
    [ui.metadataDraft],
  );
  const handleMetadataField = useCallback(
    (field: MetadataDraftField, value: string) =>
      dispatch({ type: "set-metadata-field", field, value }),
    [dispatch],
  );

  // UI-22 / a11y floor 8: after a step transition, focus lands on the
  // new screen's heading.
  useEffect(() => {
    const heading = document.querySelector<HTMLElement>("[data-screen-heading]");
    heading?.focus();
  }, [ui.screen]);

  // Screen 2/3 require a parsed session; if state was lost, fall back to Screen 1.
  useEffect(() => {
    if (ui.screen !== 1 && state.csv.rowCount === 0) {
      dispatch({ type: "set-screen", screen: 1 });
    }
  }, [ui.screen, state.csv.rowCount, dispatch]);

  // 03-00b Task 1: auto-write the report snapshot whenever evaluation results
  // exist, so the locked /report route (Task 2) is reviewable by direct URL
  // (Screen 4 mock: "You can review the full layout now"). Session-only —
  // sessionStorage key flawcheck:report-snapshot:v1; nothing durable, nothing
  // transmitted. The snapshot is rebuilt only when a new evaluation replaces
  // the results object (metadata/notes are frozen by the time results exist).
  const results = state.results;
  useEffect(() => {
    if (!results) return;
    const snapshot = buildCurrentReportSnapshot(state);
    if (snapshot) writeReportSnapshot(snapshot);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results]);

  return (
    <div
      className={`mx-auto w-full px-4 py-8 ${
        ui.screen === 3 ? "max-w-6xl" : "max-w-4xl"
      }`}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/40 pb-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
          <span className="text-base font-semibold">FlawCheck</span>
          <span className="mx-1 text-muted-foreground/50">·</span>
          <span className="text-sm text-muted-foreground">NDT Inspection Copilot</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
            <span className="size-1.5 rounded-full bg-primary animate-pulse" />
            Nebius Token Factory
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
            NVIDIA Nemotron 3.5 Super VL via Nebius
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
            ASME B31.3 · API 570
          </span>
        </div>
      </header>
      <div className="mt-4">
        <StepIndicator current={ui.screen} />
      </div>
      <div className="mt-6">
        {/* 06-02: the banner renders whenever a demo scope is loaded (the
            reducer's demo-creating paths are the only ones that set it) and
            persists on Screens 2-3 with the scope-aware copy. */}
        {ui.screen !== 1 && ui.demoScope !== null && <DemoBanner scope={ui.demoScope} />}
        {ui.screen === 1 && <ScreenIngest />}
        {ui.screen === 2 && (
          <ScreenReview>
            <MetadataForm
              draft={ui.metadataDraft}
              metadataUnit={state.units.metadata}
              problems={metadataProblemsMemo}
              onField={handleMetadataField}
              onMetadataUnit={(unit) => dispatch({ type: "set-metadata-unit", unit })}
            />
            <PtmtEntry
              notes={state.ptmt.notes}
              indications={state.ptmt.indications}
              onNotes={(notes) => dispatch({ type: "set-ptmt-notes", notes })}
            />
          </ScreenReview>
        )}
        {ui.screen === 3 && <ScreenResults />}
      </div>
      <ConfirmDialog
        open={ui.replaceConfirm !== null}
        filename={ui.replaceConfirm?.pending.filename ?? null}
        onCancel={() => dispatch({ type: "cancel-replace" })}
        onReplace={() => dispatch({ type: "confirm-replace" })}
      />
    </div>
  );
}

export default function Home() {
  return (
    <WizardProvider>
      <WizardRoot />
    </WizardProvider>
  );
}
