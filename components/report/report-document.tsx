"use client";

/**
 * ReportDocument — the locked Screen 4 preview (03-00b Task 2, Screen 4.png
 * binding layout): a pure presentational component ({ snapshot }) rendering a
 * `data-appearance="light"` subtree so the light token block applies — the
 * warm paper document on the dark chrome. It renders ONLY serialized session
 * slices (metadata, summary, readings, indications) plus citations.json
 * record fields (T-03-21: zero LLM content, zero newly computed values — the
 * only derivations are presentation-level: earliest next-inspection date and
 * the render date). Every numeric cell goes through lib/wizard/format
 * (formatFixed: null/non-finite renders "—" — never Infinity/NaN). Verdict
 * TEXT reuses the repo's ACCEPT/RE-CHECK/FAIL strings via verdictLabel().
 */
import { publisherSources } from "@/lib/tavily/publishers";
import { useState } from "react";
import { LockKeyhole } from "lucide-react";
import { CRACK_SUSPECT_REVIEW_COPY, formatFixed, formatFlagLabel, formatIndicationMorphology } from "@/lib/wizard/format";
import { verdictLabel } from "@/components/wizard/verdict-chip";
import type { ReadingResult, Verdict } from "@/lib/ingest/session";
import { isSignOffComplete, type ReportSnapshot, type ReportSignOff } from "@/lib/report/session-snapshot";
import type { ReportAudit } from "@/lib/report/audit";
import { ASSESSMENT_SCOPE_COPY, ENTERED_SIGN_OFF_COPY, FROZEN_FULL_BENCHMARK_COPY, governingRateForDisplay, REPORT_UNIT_ASSUMPTION_COPY, SAVED_REPORT_COPY, UNKNOWN_RATE_COPY } from "@/lib/report/content";
// 04-01: the pure presentation derivations moved to the shared content seam
// (lib/report/content.ts — one source of truth, two renderers: this HTML
// document and the plan 04-02 server PDF renderer). Re-exported here so the
// existing test imports keep resolving (a move plus re-export — no deletions).
import {
  REINSPECTION_CITATION_ID,
  buildConclusions,
  citationRef,
  earliestNextInspection,
  VERDICT_GLOSSARY,
  VERDICT_GLOSSARY_ORDER,
} from "@/lib/report/content";

export {
  buildConclusions,
  citationRef,
  earliestNextInspection,
} from "@/lib/report/content";

/** Verdict tone in the light document — token classes, never raw hex. */
function verdictTextClass(verdict: Verdict): string {
  if (verdict === "accept") return "text-accept";
  if (verdict === "re_check") return "text-recheck";
  return "text-fail";
}

function cmlName(reading: ReadingResult): string {
  return reading.cml
    ? `${reading.cml} — ${reading.location}`
    : reading.location;
}

const PAPER_TD = "border-t border-border px-2 py-3 align-top";
const PAPER_TH = "px-2 py-3 text-left font-normal";

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}

const TODAY = new Date().toISOString().slice(0, 10);

/** Empty sign-off base for controlled-field merges. */
const EMPTY_SIGN_OFF: ReportSignOff = { name: "", certification: "", date: "", signature: "" };
const PRINT_SIGN_OFF_FIELDS = [
  ["name", "Name"],
  ["certification", "Certification"],
  ["date", "Date"],
  ["signature", "Signature"],
] as const;

export function ReportDocument({
  snapshot,
  onBack,
  generatedAt,
  signOff = null,
  onSignOffChange,
  audit = null,
  codeEditionSources = null,
  sourcesPending = false,
  onDownloadPdf,
  onDownloadCsv,
  onPrint,
  pdfPending = false,
  pdfError = null,
  csvPending = false,
  csvError = null,
  exportEnabled = true,
  focusHeading = false,
  variant = "preview",
}: {
  snapshot: ReportSnapshot;
  onBack?: () => void;
  /** ISO timestamp override (tests); defaults to the render wall clock. */
  generatedAt?: string;
  /** 04-03: session sign-off (null → pending chip + empty form). */
  signOff?: ReportSignOff | null;
  onSignOffChange?: (next: ReportSignOff) => void;
  audit?: ReportAudit | null;
  codeEditionSources?: unknown;
  sourcesPending?: boolean;
  onDownloadPdf?: () => void;
  onDownloadCsv?: () => void;
  onPrint?: () => void;
  pdfPending?: boolean;
  pdfError?: string | null;
  csvPending?: boolean;
  csvError?: string | null;
  exportEnabled?: boolean;
  focusHeading?: boolean;
  /** "print" omits the preview banner + action footer (browser supplies chrome). */
  variant?: "preview" | "print";
}) {
  const sources = publisherSources(snapshot.metadata.designCode, codeEditionSources);
  const generated = dateOnly(generatedAt ?? new Date().toISOString());
  const gateOpen = exportEnabled && isSignOffComplete(signOff);
  const signOffName = signOff?.name ?? "";
  const unit = snapshot.units.metadata;
  const conclusions = buildConclusions(snapshot);
  const nextInspection = earliestNextInspection(snapshot);
  const ruleRef = citationRef(REINSPECTION_CITATION_ID);

  const [tablePage, setTablePage] = useState(1);
  const REPORT_PAGE_SIZE = 50;
  const totalReadings = snapshot.readings.length;
  const totalPages = Math.max(1, Math.ceil(totalReadings / REPORT_PAGE_SIZE));
  const safeTablePage = Math.min(Math.max(1, tablePage), totalPages);
  const pageReadings =
    variant === "print"
      ? snapshot.readings.slice(0, 100)
      : snapshot.readings.slice(
          (safeTablePage - 1) * REPORT_PAGE_SIZE,
          safeTablePage * REPORT_PAGE_SIZE,
        );
  const pageStart = (safeTablePage - 1) * REPORT_PAGE_SIZE + 1;
  const pageEnd = Math.min(safeTablePage * REPORT_PAGE_SIZE, totalReadings);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 print:max-w-none">
      {/* Top banner — on the dark chrome, per the mock. */}
      {variant === "preview" ? (
        <section
          className="flex items-start gap-3 rounded-lg border border-primary/30 bg-primary/10 px-4 py-3 text-primary print:hidden"
          aria-label="Report preview ready"
        >
          <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="text-sm font-medium">
              {!exportEnabled ? "Saved report" : gateOpen ? "Sign-off recorded" : "Draft report"}
            </p>
            <p className="text-xs text-muted-foreground">
              {!exportEnabled ? SAVED_REPORT_COPY : gateOpen
                ? "Download the PDF or CSV, or print the report."
                : "You can print a draft now. Complete all four sign-off fields to download the PDF or CSV here."}
            </p>
          </div>
        </section>
      ) : null}

      {/* The warm paper document — light tokens under data-appearance="light". */}
      <article
        data-appearance="light"
        aria-label="Printable inspection report"
        className="report-paper flex min-w-0 flex-col gap-6 rounded-xl border border-border bg-background p-4 text-foreground shadow-[0px_18px_45px_rgba(0,_0,_0,_0.28)] sm:p-8 print:block print:space-y-4 print:border-0 print:p-0 print:shadow-none"
      >
        <header className="flex flex-col gap-4 border-b border-border pb-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="size-3 rounded-full bg-accept" aria-hidden="true" />
              <h1 tabIndex={focusHeading ? -1 : undefined} data-screen-heading={focusHeading ? true : undefined} className="text-2xl font-semibold tracking-tight">
                FlawCheck Inspection Report
              </h1>
            </div>
            <span className={`max-w-full break-words rounded-xl border px-3 py-1.5 text-[11px] uppercase tracking-wide ${gateOpen ? "border-accept/40 bg-card text-accept" : "border-recheck/40 bg-card text-recheck"}`}>
              {!exportEnabled ? "Saved preview only" : gateOpen ? `Sign-off entered by ${signOffName}` : "Draft · Pending inspector sign-off"}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-4 break-words font-mono text-xs text-muted-foreground sm:grid-cols-4">
            <div>
              <span className="block text-[10px] uppercase tracking-wide">Generated</span>
              <span>{generated}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase tracking-wide">Source</span>
              <span>{snapshot.sourceName}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase tracking-wide">Evaluation date</span>
              <span>{dateOnly(snapshot.evaluatedAt)}</span>
            </div>
            <div>
              <span className="block text-[10px] uppercase tracking-wide">Revision</span>
              <span>Rev 0</span>
            </div>
          </div>
          <p className="font-mono text-[10px] text-muted-foreground">
            {REPORT_UNIT_ASSUMPTION_COPY.replace("{csv}", snapshot.units.csvThickness).replace(
              "{meta}",
              snapshot.units.metadata,
            )}
          </p>
          <p className="border border-border bg-card p-3 text-sm">{ASSESSMENT_SCOPE_COPY} {UNKNOWN_RATE_COPY}</p>
          {snapshot.frozenFullBenchmark && (
            <p className="border-2 border-border bg-card p-3 text-sm">{FROZEN_FULL_BENCHMARK_COPY}</p>
          )}
        </header>

        <section className="flex flex-col gap-4 border-b border-border pb-6">
          <h2 className="text-xl font-semibold tracking-tight">Component context</h2>
          <dl className="grid grid-cols-2 gap-4 rounded-lg border border-border bg-card p-4 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">OD</dt>
              <dd className="font-mono">{`${formatFixed(snapshot.metadata.od, 1)} ${unit}`}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">t-nom</dt>
              <dd className="font-mono">{`${formatFixed(snapshot.metadata.tNominal, 2)} ${unit}`}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Design code</dt>
              <dd>{snapshot.metadata.designCode}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Piping class</dt>
              <dd>{`Class ${snapshot.metadata.pipeClass}`}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">FCA</dt>
              <dd className="font-mono">{`${formatFixed(snapshot.metadata.fca, 1)} ${unit}`}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Evaluation date</dt>
              <dd className="font-mono">{dateOnly(snapshot.evaluatedAt)}</dd>
            </div>
          </dl>
        </section>

        {/* Inspector sign-off prominently located near the top for accessible workflow */}
        <section className="flex flex-col gap-4 border-b border-border pb-6 print:break-inside-avoid">
          <h2 className="text-xl font-semibold tracking-tight">Inspector sign-off</h2>
          <p className="text-sm text-muted-foreground">{ENTERED_SIGN_OFF_COPY}</p>
          <fieldset disabled={!exportEnabled} className="grid min-w-0 gap-4 print:hidden">
            <div className="flex flex-col gap-2">
              <label htmlFor="inspector-name" className="text-xs">
                Name <span aria-hidden="true" className="text-destructive">*</span>
                <span className="sr-only">required</span>
              </label>
              <input
                id="inspector-name"
                placeholder="Full name"
                maxLength={200}
                value={signOff?.name ?? ""}
                onChange={(e) =>
                  onSignOffChange?.({ ...(signOff ?? EMPTY_SIGN_OFF), name: e.target.value })
                }
                className="h-12 rounded-lg border border-input bg-card px-3 outline-none"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="certification" className="text-xs">
                Certification <span aria-hidden="true" className="text-destructive">*</span>
                <span className="sr-only">required</span>
              </label>
              <input
                id="certification"
                placeholder="Certification or license"
                maxLength={200}
                value={signOff?.certification ?? ""}
                onChange={(e) =>
                  onSignOffChange?.({ ...(signOff ?? EMPTY_SIGN_OFF), certification: e.target.value })
                }
                className="h-12 rounded-lg border border-input bg-card px-3 outline-none"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="signoff-date" className="text-xs">
                Date <span aria-hidden="true" className="text-destructive">*</span>
                <span className="sr-only">required</span>
              </label>
              <input
                id="signoff-date"
                type="date"
                placeholder="YYYY-MM-DD"
                value={signOff?.date ?? ""}
                onChange={(e) =>
                  onSignOffChange?.({ ...(signOff ?? EMPTY_SIGN_OFF), date: e.target.value })
                }
                className="h-12 rounded-lg border border-input bg-card px-3 outline-none"
              />
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="signoff-signature" className="text-xs">
                Signature <span aria-hidden="true" className="text-destructive">*</span>
                <span className="sr-only">required</span>
              </label>
              <textarea
                id="signoff-signature"
                placeholder="Sign after reviewing the findings."
                rows={2}
                maxLength={200}
                value={signOff?.signature ?? ""}
                onChange={(e) =>
                  onSignOffChange?.({ ...(signOff ?? EMPTY_SIGN_OFF), signature: e.target.value })
                }
                className="rounded-lg border border-input bg-card px-3 py-2 outline-none"
              />
            </div>
          </fieldset>
          <dl className="hidden grid-cols-2 gap-x-4 gap-y-2 text-sm print:grid">
            {PRINT_SIGN_OFF_FIELDS.map(([field, label]) => (
              <div key={field} className="min-w-0">
                <dt className="font-medium">{label}</dt>
                <dd className="whitespace-pre-wrap [overflow-wrap:anywhere]">{signOff?.[field].trim() || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="flex flex-col gap-3 border-b border-border pb-6 print:block print:space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold tracking-tight">CML measurements</h2>
            {totalReadings > REPORT_PAGE_SIZE && (
              <span className="text-xs text-muted-foreground">
                {`Showing ${pageStart.toLocaleString("en-US")}–${pageEnd.toLocaleString("en-US")} of ${totalReadings.toLocaleString("en-US")}`}
              </span>
            )}
          </div>
          {variant === "preview" && totalReadings > REPORT_PAGE_SIZE && (
            <p className="text-xs text-muted-foreground">
              The browser prints this page of measurements. Download the PDF or CSV for the complete inspection-point register.
            </p>
          )}
          <div tabIndex={0} role="region" aria-label="Measurements table" className="overflow-x-auto rounded-lg border border-border print:overflow-visible">
            <table className="w-full min-w-[42rem] table-fixed text-left text-xs print:min-w-0">
              <thead className="bg-card text-muted-foreground">
                <tr>
                  <th className={PAPER_TH} scope="col">CML / Location</th>
                  <th className={PAPER_TH} scope="col">t-actual</th>
                  <th className={PAPER_TH} scope="col">t-required</th>
                  <th className={PAPER_TH} scope="col">CR gov.</th>
                  <th className={PAPER_TH} scope="col">RL</th>
                  <th className={PAPER_TH} scope="col">Next inspection</th>
                  <th className={`${PAPER_TH} print:w-[18%]`} scope="col">Flags</th>
                  <th className={PAPER_TH} scope="col">Verdict</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {pageReadings.map((reading) => (
                  <tr key={reading.readingId} className="border-t border-border print:break-inside-avoid">
                    <td className={`${PAPER_TD} font-sans [overflow-wrap:anywhere]`}>{cmlName(reading)}</td>
                    <td className={PAPER_TD}>{formatFixed(reading.tActualMm, 2)}</td>
                    <td className={PAPER_TD}>{formatFixed(reading.tRequiredMm, 2)}</td>
                    <td className={PAPER_TD} title={governingRateForDisplay(reading.crGoverningMmYr) === null ? UNKNOWN_RATE_COPY : undefined}>{formatFixed(governingRateForDisplay(reading.crGoverningMmYr), 3)}</td>
                    <td className={PAPER_TD}>
                      {reading.rlYears === null
                        ? "—"
                        : reading.rlYears <= 0
                          ? "0.0 yr — immediate action"
                          : `${formatFixed(reading.rlYears, 1)} yr`}
                    </td>
                    <td className={PAPER_TD}>
                      {reading.nextInspection ? (
                        <>
                          {reading.nextInspection.date}
                          {reading.nextInspection.date < TODAY && (
                            <span className="text-xs text-recheck ml-1 font-normal">
                              (historical data — verify current inspection status)
                            </span>
                          )}
                        </>
                      ) : reading.flags.includes("immediate_inspection") ? (
                        "Immediate inspection required"
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${PAPER_TD} font-sans print:[overflow-wrap:anywhere]`}>
                      {reading.flags.length === 0
                        ? "—"
                        : reading.flags
                            .map((flag) => formatFlagLabel(flag))
                            .join(", ")}
                    </td>
                    <td className={`${PAPER_TD} font-sans font-semibold ${verdictTextClass(reading.verdict)}`}>
                      {verdictLabel(reading.verdict)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {totalReadings > REPORT_PAGE_SIZE && variant === "preview" && (
            <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground print:hidden">
              <span>{`Page ${safeTablePage} of ${totalPages}`}</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeTablePage <= 1}
                  onClick={() => setTablePage(safeTablePage - 1)}
                  className="rounded border border-border px-2.5 py-1 hover:bg-secondary disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={safeTablePage >= totalPages}
                  onClick={() => setTablePage(safeTablePage + 1)}
                  className="rounded border border-border px-2.5 py-1 hover:bg-secondary disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3 border-b border-border pb-6">
          <h2 className="text-xl font-semibold tracking-tight">PT/MT indication</h2>
          {snapshot.indications.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No PT/MT indications recorded for this evaluation.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-border print:overflow-visible">
              <table className="w-full text-left text-sm">
                <thead className="bg-card text-xs text-muted-foreground">
                  <tr>
                    <th className={PAPER_TH} scope="col">Method</th>
                    <th className={PAPER_TH} scope="col">Assessed shape</th>
                    <th className={PAPER_TH} scope="col">Dimensions</th>
                    <th className={PAPER_TH} scope="col">Verdict</th>
                    <th className={PAPER_TH} scope="col">Clause reference</th>
                  </tr>
                </thead>
                <tbody>
                  {snapshot.indications.map((indication) => (
                    <tr key={indication.id} className="border-t border-border print:break-inside-avoid">
                      <td className={PAPER_TD}>{indication.method}</td>
                      <td className={PAPER_TD}>
                        {formatIndicationMorphology(indication)}
                      </td>
                      <td className={`${PAPER_TD} font-mono`}>
                        {`${formatFixed(indication.lengthMm, 1)} × ${formatFixed(indication.widthMm, 1)} mm`}
                        {indication.crackSuspect && (
                          <p className="mt-1 max-w-44 font-sans">{CRACK_SUSPECT_REVIEW_COPY}</p>
                        )}
                      </td>
                      <td className={`${PAPER_TD} font-semibold ${verdictTextClass(indication.verdict)}`}>
                        {verdictLabel(indication.verdict)}
                      </td>
                      {/* Cite-don't-quote: record fields only; unknown id → zero glyphs. */}
                      <td className={PAPER_TD}>{citationRef(indication.citationId)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-3 border-b border-border pb-6">
          <h2 className="text-xl font-semibold tracking-tight">Clause-cited conclusions</h2>
          {conclusions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {snapshot.indications.some((indication) => indication.crackSuspect)
                ? "All calculated checks meet the criteria. Suspected cracks still require qualified inspector review."
                : "All readings and indications accept — no clause-cited exceptions in this evaluation."}
            </p>
          ) : (
            <ol className="report-conclusions flex list-decimal flex-col gap-3 pl-6 text-sm leading-6 print:block print:space-y-1 print:pl-14 print:leading-snug">
              {conclusions.map((line, i) => (
                <li
                  key={`${i}-${line.citationId ?? "nocite"}`}
                  className="rounded-sm border-l-2 border-l-primary border-y border-r border-y-primary/40 border-r-primary/40 bg-card px-4 py-3 print:break-inside-avoid print:border-0 print:px-0 print:py-0"
                >
                  {line.text}
                  {line.citationId && (
                    <span className="text-muted-foreground">{` (${citationRef(line.citationId)})`}</span>
                  )}
                </li>
              ))}
            </ol>
          )}
          {/* 06-01 verdict glossary (REPT-06 / UI-6.11): the same three entries as
              the PDF page-1 footer and the Screen 3 footer — one constant, every
              renderer. Real text (never a tooltip/title), clause sub-lines composed
              ONLY via citationRef — cite-don't-quote, zero hardcoded clause strings. */}
          <div aria-label="Verdict glossary" className="mt-1 flex flex-col gap-2 rounded-lg border border-border bg-card p-4 print:break-inside-avoid">
            {VERDICT_GLOSSARY_ORDER.map((verdict) => {
              const entry = VERDICT_GLOSSARY[verdict];
              return (
                <div key={verdict} className="flex flex-col gap-0.5 print:break-inside-avoid">
                  <p className="text-xs">
                    <span className="font-semibold">{verdictLabel(verdict)}</span>
                    <span className="text-muted-foreground">{` — ${entry.plain}`}</span>
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {entry.citationId ? citationRef(entry.citationId) : ""}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {nextInspection && (
          <section className="rounded-lg border border-recheck/40 bg-recheck/10 p-5">
            <p className="text-xl font-semibold tracking-tight text-recheck">
              {`Next inspection: ${nextInspection}`}
              {nextInspection < TODAY && (
                <span className="text-xs text-recheck ml-1 font-normal">
                  (historical data — verify current inspection status)
                </span>
              )}
            </p>
            {ruleRef && (
              <p className="mt-2 font-mono text-xs text-muted-foreground">
                {`Rule applied: ${ruleRef}`}
              </p>
            )}
          </section>
        )}


        <div className="contents print:block print:break-inside-avoid">
        <section className="flex flex-col gap-3 border-b border-border pb-6">
          <h2 className="text-xl font-semibold tracking-tight">Audit appendix</h2>
          <p className="font-mono text-xs break-all text-muted-foreground">
            {`input hash: ${audit?.inputHash ?? "\u2014"}`}
          </p>
          {(audit?.steps ?? [
            { step: "extraction", model: null, promptTokens: null, completionTokens: null, latencyMs: null },
            { step: "narrative", model: null, promptTokens: null, completionTokens: null, latencyMs: null },
          ]).map((step) => (
            <p key={step.step} className="font-mono text-xs break-all text-muted-foreground">
              {`${step.step}: ${step.model ?? "\u2014"} \u00b7 tokens ${step.promptTokens ?? "\u2014"}/${step.completionTokens ?? "\u2014"} \u00b7 ${step.latencyMs === null ? "\u2014" : `${(step.latencyMs / 1000).toFixed(1)} s`}`}
            </p>
          ))}
          <div role="status" className="mt-2 flex flex-col gap-1.5 text-sm">
            <p className="font-mono text-[10px] uppercase tracking-wide">
              Code edition sources (post-acceptance lookup)
            </p>
            {sourcesPending ? (
              <p>Checking for publisher links…</p>
            ) : sources.length ? (
              <>
                <p>Confirm the applicable edition and errata with the publisher. These links do not verify either.</p>
                <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
                  {sources.map((source) => (
                    <li key={source.url}>
                      <a
                        href={source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="break-words text-primary underline underline-offset-2"
                      >
                        {source.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p>Official publisher links unavailable. Check the applicable edition and errata directly with the publisher.</p>
            )}
          </div>
        </section>

        <footer className="border-t border-border pt-4 font-mono text-xs leading-5 text-muted-foreground">
          This report is an engineering aid based on supplied measurements and
          stated assumptions. Confirm findings, calculations, and disposition
          through the responsible inspector and applicable procedures.
        </footer>
        </div>
      </article>

      {/* Action footer — omitted in print variant (browser supplies chrome). */}
      {variant === "preview" ? (
      <div className="flex flex-wrap items-center justify-between gap-4 print:hidden">
        <button
          type="button"
          onClick={onBack}
          className="h-10 rounded-lg border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground hover:bg-secondary/80"
        >
          Back to results
        </button>
        <div className="flex flex-wrap items-center gap-3">
          {pdfError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {pdfError}
            </p>
          ) : null}
          {csvError ? (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {csvError}
            </p>
          ) : null}
          <button
            type="button"
            disabled={!gateOpen || pdfPending}
            aria-busy={pdfPending || undefined}
            onClick={onDownloadPdf}
            className="h-10 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pdfPending ? "Preparing PDF…" : pdfError ? "Retry PDF download" : "Download PDF"}
          </button>
          <button
            type="button"
            disabled={!gateOpen || csvPending}
            aria-busy={csvPending || undefined}
            onClick={onDownloadCsv}
            className="h-10 rounded-lg border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground hover:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {csvPending ? "Preparing CSV…" : csvError ? "Retry CSV download" : "Download CSV"}
          </button>
          <button
            type="button"
            disabled={!exportEnabled || !onPrint}
            onClick={onPrint}
            className="h-10 rounded-lg border border-border bg-secondary px-4 text-sm font-medium text-secondary-foreground hover:bg-secondary/80 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Print report
          </button>
          {exportEnabled && !gateOpen ? (
            <span className="text-xs text-muted-foreground">
              PDF and CSV downloads are available after inspector sign-off.
            </span>
          ) : null}
        </div>
      </div>
      ) : null}
    </div>
  );
}
