import { useState } from "react";
import { ReportPreview } from "@/components/report/report-preview";
import { useWizard } from "@/components/wizard/wizard-context";
import {
  buildCurrentReportSnapshot,
  matchesReportEvaluation,
  readReportSnapshot,
} from "@/lib/report/session-snapshot";

export function StageReport({ onBackToResults }: { onBackToResults: () => void }) {
  const { state } = useWizard();
  const current = buildCurrentReportSnapshot(state, state.ui.evaluatedAt);
  const [saved] = useState(readReportSnapshot);
  const snapshot = matchesReportEvaluation(saved, current) ? saved : current ?? saved;

  if (!snapshot) {
    return (
      <section className="spread spread--hero" aria-label="Stage 04 — Report">
        <div className="spread-container">
          <h1 tabIndex={-1} data-screen-heading className="headline-h2">
            No report preview is available
          </h1>
          <p className="lede mt-3">Run an inspection evaluation to open a report.</p>
          <button type="button" onClick={onBackToResults} className="folio-btn-primary mt-6">
            Return to Results
          </button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label="Stage 04 — Report" className="spread spread--hero print:p-0">
      <div className="spread-container print:max-w-none print:p-0">
        <ReportPreview
          key={snapshot.evaluatedAt}
          snapshot={snapshot}
          exportEnabled={current !== null}
          focusHeading
          onBack={onBackToResults}
        />
      </div>
    </section>
  );
}
