import { AiPreferenceControl } from "@/components/wizard/ai-preference-control";
import { ChevronRight, ShieldCheck, Sparkles, Zap } from "lucide-react";
import { MAX_FILE_BYTES } from "@/lib/ingest/validate";
import { useWizard } from "@/components/wizard/wizard-context";
import { Dropzone } from "@/components/wizard/dropzone";
import { PipelineGraph } from "@/components/ui/pipeline-graph";
import { ConfirmDialog } from "@/components/wizard/confirm-dialog";
import { MODEL_TRANSFER_COPY, EXPORT_TRANSFER_COPY, MODEL_DISABLE_SCOPE_COPY } from "@/lib/report/content";

function isCsvFile(file: File): boolean {
  return file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv";
}

export function StageIngest() {
  const { state, dispatch } = useWizard();
  const { ui } = state;
  const parsing = ui.parsing;
  const error = ui.ingestError;
  const rowsLoaded = state.csv.rowCount > 0;

  const handleFile = (file: File) => {
    if (!isCsvFile(file)) {
      dispatch({ type: "parse-invalid", filename: file.name });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      dispatch({ type: "parse-too-large", filename: file.name, sizeBytes: file.size });
      return;
    }
    dispatch({ type: "start-parse", filename: file.name });
    file
      .text()
      .then((content) => dispatch({ type: "parse-file", filename: file.name, content }))
      .catch(() => dispatch({ type: "cancel-parse" }));
  };

  const handleFileChosen = (file: File) => {
    if (!isCsvFile(file)) {
      dispatch({ type: "parse-invalid", filename: file.name });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      dispatch({ type: "parse-too-large", filename: file.name, sizeBytes: file.size });
      return;
    }
    if (rowsLoaded) {
      file
        .text()
        .then((content) =>
          dispatch({ type: "stage-replace", pending: { filename: file.name, content } }),
        )
        .catch(() => undefined);
      return;
    }
    handleFile(file);
  };

  const panelError = error && error.kind !== "invalid-file" ? error : null;

  return (
    <section
      aria-label="Screen 1 — Ingestion"
      className="spread spread--hero spread--spined"
    >
      <div className="spread-container">
        {ui.legacyDemoNeedsReload && <p role="alert" className="mb-4 border-2 border-[var(--vermilion-ink)] bg-[var(--paper-raised)] p-4 text-sm">{ui.evaluationError}</p>}
        <div className="spread-grid">
          <div className="hero-masthead">
            <span className="logotype logotype--hero">
              <span className="logotype-brand">FlawCheck</span>
              <span className="logotype-rule" aria-hidden="true" />
              <span className="logotype-title">Ultrasonic Thickness &amp; PT/MT Inspection Workspace</span>
            </span>
            <span className="mono-meta">STAGE 01 OF 04 · INGESTION &amp; PRESET SELECTION</span>
          </div>

          <div className="page-left">
            <p className="kicker">01 · CALCULATION AND AI WORKFLOW</p>
            <h1 tabIndex={-1} data-screen-heading className="headline-display">
              Start with your inspection data.
            </h1>
            <hr className="rule-strong" />
            <p className="lede">
              Upload a UT thickness register or explore a guided Zenodo benchmark. Deterministic
              engineering formulas govern every thickness verdict while Nemotron synthesizes damage
              morphology under citation guardrails.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2" aria-label="Technology and Standards Credentials">
              <div className="border border-[var(--rule)] bg-[var(--paper-raised)] p-4">
                <div className="flex items-center gap-2">
                  <Zap className="size-4 text-[var(--violet-ink)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--ink)]">Nebius Token Factory</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
                  Server-side Nemotron inference for extraction and per-CML reasoning narratives with automatic deterministic fallback.
                </p>
              </div>
              <div className="border border-[var(--rule)] bg-[var(--paper-raised)] p-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="size-4 text-[var(--violet-ink)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--ink)]">NVIDIA Nemotron 3.5 Super VL</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
                  Explains damage mechanisms and anomalies cleanly without altering engineering math or code thresholds.
                </p>
              </div>
              <div className="border border-[var(--rule)] bg-[var(--paper-raised)] p-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-[var(--violet-ink)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--ink)]">ASME &amp; API Standards</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
                  ASME B31.3 (2024 Edition) · API 570 (5th Edition) · API 574 Annex D structural minimum.
                </p>
              </div>
              <div className="border border-[var(--rule)] bg-[var(--paper-raised)] p-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="size-4 text-[var(--violet-ink)]" aria-hidden="true" />
                  <span className="text-xs font-semibold text-[var(--ink)]">SHA-256 Register Seal</span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--ink-2)]">
                  Browser-local CSV parsing and canonical SHA-256 seal pairing across PDF and CSV exports.
                </p>
              </div>
            </div>

            <PipelineGraph className="mt-6" />
          </div>

          <div className="page-right">
            <p className="kicker">UPLOAD UT REGISTER OR LAUNCH BENCHMARK</p>

            <div className="flex flex-col gap-5">
              {panelError ? (
                <div
                  role="alert"
                  className="flex flex-col gap-3 border border-[var(--ink)] bg-[var(--paper-raised)] p-6"
                >
                  {panelError.kind === "parse-failure" && (
                    <>
                      <p className="text-sm font-semibold">
                        Could not parse {panelError.filename}.
                      </p>
                      <ul className="flex flex-col gap-1 font-mono text-xs text-fail">
                        {panelError.errors.slice(0, 5).map((parseError, index) => (
                          <li key={`${parseError.line}-${index}`}>
                            line {parseError.line} — {parseError.problem}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {panelError.kind === "zero-rows" && (
                    <p className="text-sm font-semibold">
                      No data rows found in {panelError.filename}. The file has headers but no
                      measurements.
                    </p>
                  )}
                  {(panelError.kind === "too-large" || panelError.kind === "too-many-rows") && (
                    <p className="text-sm font-semibold">{panelError.message}</p>
                  )}
                  <div>
                    <button
                      type="button"
                      onClick={() => dispatch({ type: "dismiss-ingest-error" })}
                      className="folio-btn-secondary"
                    >
                      Try another file
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <Dropzone disabled={parsing !== null} onFile={handleFileChosen} />
                  {error && error.kind === "invalid-file" && (
                    <p role="alert" className="text-sm text-fail">
                      {error.filename} is not a CSV. Upload a .csv file exported from your thickness
                      gauge.
                    </p>
                  )}
                  {parsing && (
                    <p role="status" className="text-sm text-[var(--ink-2)]">
                      Parsing {parsing.filename}…
                    </p>
                  )}
                </>
              )}

              <div className="flex flex-wrap items-center gap-6 border-y border-[var(--rule)] py-3 text-xs text-[var(--ink-2)]" aria-label="Workspace assurances">
                <span>CSV up to 25 MB · Parsed in your browser</span>
                <span>·</span>
                <span>Local calculations</span>
                <span>·</span>
                <span>AI-disabled calculation supported</span>
                <span>·</span>
                <span>Sample data available</span>
              </div>

              <aside aria-label="Data sharing" className="space-y-2 border border-[var(--rule)] bg-[var(--paper-raised)] p-4 text-sm">
                <p>{MODEL_TRANSFER_COPY}</p>
                <p>{EXPORT_TRANSFER_COPY}</p>
                <p>{MODEL_DISABLE_SCOPE_COPY}</p>
                <AiPreferenceControl />
              </aside>
              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  disabled={parsing !== null}
                  onClick={() => dispatch({ type: "load-demo" })}
                  className="folio-btn-primary w-full bg-primary text-primary-foreground disabled:opacity-50"
                  style={{ height: "48px" }}
                >
                  Explore a sample inspection
                </button>
                <p className="font-mono text-xs text-[var(--ink-2)]">
                  Zenodo record 16780668 — WBT-S6 tank section, 420 historical readings. Calculations work with AI disabled.
                </p>

                <button
                  type="button"
                  disabled={parsing !== null}
                  onClick={() => dispatch({ type: "load-demo-full" })}
                  className="folio-btn-secondary w-full bg-secondary text-secondary-foreground disabled:opacity-50"
                  style={{ height: "44px" }}
                >
                  Load full register (scale demo)
                </button>
                <p className="font-mono text-xs text-[var(--ink-2)]">
                  4,912 readings — full Zenodo register.
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--rule)] pt-4 text-sm">
                <div className="flex flex-wrap items-center gap-4">
                  <a
                    href="/sample-ut-register.csv"
                    download
                    className="font-medium text-[var(--violet-ink)] underline underline-offset-4"
                  >
                    Download sample CSV
                  </a>
                  <details className="text-sm">
                    <summary className="flex cursor-pointer list-none items-center gap-1 font-medium text-[var(--violet-ink)] underline underline-offset-4">
                      <ChevronRight className="size-4" aria-hidden="true" />
                      <span>View format guide</span>
                    </summary>
                    <div className="mt-3 max-w-lg border border-[var(--rule)] bg-[var(--paper-raised)] p-4 text-xs text-[var(--ink-2)]">
                      <p className="font-semibold text-[var(--ink)]">Expected columns</p>
                      <p className="mt-1">
                        Reading_ID, Tank, Grid_Position, Original_Scantling_mm, Measured_Thickness_mm,
                        Measurement_Date — aliases auto-map cleanly.
                      </p>
                      <p className="mt-2 font-semibold text-[var(--ink)]">Example row</p>
                      <p className="mt-1 font-mono">A01-2015,A01,N-3,20,9.5,2015-01-15</p>
                    </div>
                  </details>
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled
                    className="folio-btn-secondary"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={!rowsLoaded || parsing !== null}
                    onClick={() => dispatch({ type: "set-screen", screen: 2 })}
                    className="folio-btn-primary"
                  >
                    Continue to review
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={ui.replaceConfirm !== null}
        filename={ui.replaceConfirm?.pending.filename ?? null}
        onCancel={() => dispatch({ type: "cancel-replace" })}
        onReplace={() => dispatch({ type: "confirm-replace" })}
      />
    </section>
  );
}
