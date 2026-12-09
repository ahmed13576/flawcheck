/** Server-side PDF renderer for the deterministic FlawCheck report.
 *
 * Four logical landscape A4 sections; tables may continue onto more sheets.
 *   Page 1 — executive triage: component context, population reconciliation,
 *            Priority-1 surface indications,
 *            register-order severity matrix, verdict glossary, report limits.
 *   Page 2 — Top-10 unique CMLs with repeated continuation headers.
 *   Page 3 — Master CML Register with repeated continuation headers.
 *   Page 4 — degradation fan for the limiting CMLs on shared axes (Phase 9),
 *            clause/threshold reference block, PT/MT indication triage,
 *            audit appendix, and the four-field inspector sign-off.
 *
 * This renderer replaced the 20-page reading-by-reading conclusion dump that the
 * technical audit condemned; the per-reading "is below the calculated required
 * thickness" list is deliberately not reproduced here.
 *
 * Every value is a TypeScript-evaluated field. Clause references are composed by
 * citationRef from citations.json — cite-don't-quote, no hardcoded clause text.
 * Thresholds are derived from snapshot metadata, not from demo literals.
 * Styling: Helvetica (body) + Courier (numeric), with a bundled Unicode fallback.
 */
import { Document, Page, View, Text, StyleSheet } from "@react-pdf/renderer";
import type { ReportSnapshot, ReportSignOff } from "@/lib/report/session-snapshot";
import type { ReportAudit } from "@/lib/report/audit";
import type { ReadingResult } from "@/lib/ingest/session";
import type { CmlHeatmapItem } from "@/lib/analytics/geometry";
import {
  buildCodeBreakdown,
  buildCsvPointerLine,
  citationRef,
  REPORT_UNIT_ASSUMPTION_COPY,
  ASSESSMENT_SCOPE_COPY,
  ENTERED_SIGN_OFF_COPY,
  FROZEN_FULL_BENCHMARK_COPY,
  UNKNOWN_RATE_COPY,
  governingRateForDisplay,
  VERDICT_GLOSSARY,
  VERDICT_GLOSSARY_ORDER,
} from "@/lib/report/content";
import { corrosionGaugeDeadbandMm, minimumShortTermIntervalYears } from "@/lib/calc/criteria";
import { CRACK_SUSPECT_REVIEW_COPY, formatFixed, formatFlagLabel, formatIndicationMorphology } from "@/lib/wizard/format";
import { verdictLabel } from "@/components/wizard/verdict-chip";
import { calcFanPlotGeometry } from "@/lib/analytics/geometry";
import { buildLimitingSeries } from "@/lib/analytics/adapters";
import { PdfFanPlot } from "@/components/report/pdf-fan-plot";
import { PdfHeatmap } from "@/components/report/pdf-heatmap";
import { buildCmlSummaries, topCriticalCmls, type CmlSummaryRow } from "@/lib/calc/cml-summary";
import { toMm } from "@/lib/calc/units";
import { roundTo } from "@/lib/calc/round";
import { PDF_BODY_FONTS, PDF_MONO_FONTS } from "@/lib/report/pdf-fonts";

const styles = StyleSheet.create({
  page: { fontFamily: PDF_BODY_FONTS, fontSize: 8, color: "#111111", padding: 24, paddingBottom: 38 },
  title: { fontSize: 16, fontWeight: 700 },
  subtitle: { fontSize: 8, color: "#333333", marginTop: 2 },
  section: { fontSize: 10, fontWeight: 700, marginTop: 8, marginBottom: 4 },
  small: { fontSize: 8, lineHeight: 1.25 },
  metaRowSmall: { fontSize: 8, color: "#333333", marginTop: 3 },
  mono: { fontFamily: PDF_MONO_FONTS, fontSize: 7 },
  monoSmall: { fontFamily: PDF_MONO_FONTS, fontSize: 7, color: "#444444" },
  card: { borderWidth: 0.6, borderColor: "#b8c4d6", padding: 4, marginTop: 3, backgroundColor: "#f6f8fb" },
  alert: { borderWidth: 0.8, borderColor: "#991b1b", padding: 4, marginTop: 3, backgroundColor: "#fff1f2" },
  grid: { flexDirection: "row", flexWrap: "wrap", marginTop: 2 },
  gridCell: { width: "33.33%", paddingRight: 4, marginBottom: 1.5 },
  gridLabel: { fontSize: 8, color: "#444444" },
  gridValue: { fontSize: 9, lineHeight: 1.25 },
  row: { flexDirection: "row", borderBottomWidth: 0.35, borderBottomColor: "#d1d5db", minHeight: 13, alignItems: "stretch" },
  headRow: { flexDirection: "row", borderBottomWidth: 0.6, borderBottomColor: "#111111", backgroundColor: "#e8eef8", minHeight: 20, alignItems: "center" },
  c: { paddingHorizontal: 3, paddingVertical: 3, fontSize: 7, lineHeight: 1.2 },
  h: { paddingHorizontal: 3, paddingVertical: 4, fontSize: 7, fontWeight: 700, lineHeight: 1.02 },
  footer: { position: "absolute", bottom: 12, left: 24, right: 24, textAlign: "center", fontSize: 7, color: "#555555" },
});

function dateOnly(iso: string): string { return iso.slice(0, 10); }
function n(v: number | null, dp: 1 | 2 | 3 = 2): string {
  return v === null || !Number.isFinite(v) ? "N/A" : v.toFixed(dp);
}
function dash(v: string | number | null): string { return v === null || v === "" ? "N/A" : String(v); }
function flags(flagList: readonly string[]): string {
  if (!flagList.length) return "OK";
  const compact: Record<string, string> = {
    immediate_inspection: "IMM",
    insufficient_history: "NOHIST",
    insufficient_interval: "SHORT",
    gauge_deadband: "DEAD",
    long_term_fallback: "LTFB",
    measurement_inconsistency: "INC",
    outlier: "OUT",
  };
  return flagList.map((flag) => compact[flag] ?? formatFlagLabel(flag)).join(" | ");
}
function rlText(v: number | null): string {
  return v === null ? "N/A — No validated rate" : v <= 0 ? "0.0 — Immediate action" : v.toFixed(1);
}
function sealText(audit: ReportAudit | null | undefined): string {
  return audit?.inputHash ?? "missing-server-seal";
}

function readingSeverity(a: ReadingResult, b: ReadingResult): number {
  const aImm = a.flags.includes("immediate_inspection") ? 0 : 1;
  const bImm = b.flags.includes("immediate_inspection") ? 0 : 1;
  if (aImm !== bImm) return aImm - bImm;
  const rank = (v: ReadingResult["verdict"]) => (v === "reject" ? 0 : v === "re_check" ? 1 : 2);
  const diff = rank(a.verdict) - rank(b.verdict);
  if (diff !== 0) return diff;
  if (a.rlYears === null && b.rlYears === null) return 0;
  if (a.rlYears === null) return 1;
  if (b.rlYears === null) return -1;
  return a.rlYears - b.rlYears;
}

export function getTop10Worst(readings: ReadingResult[]): ReadingResult[] {
  return [...readings].sort(readingSeverity).slice(0, 10);
}

export function getGoverningPdfReadings(readings: ReadingResult[], limit = 100) {
  return {
    governingReadings: getTop10Worst(readings).slice(0, limit),
    isFiltered: readings.length > limit,
    totalCount: readings.length,
  };
}

function cmlCounts(rows: CmlSummaryRow[]) {
  return {
    accept: rows.filter((r) => r.disposition === "accept").length,
    reCheck: rows.filter((r) => r.disposition === "re_check").length,
    fail: rows.filter((r) => r.disposition === "reject").length,
  };
}

const TOP10_WIDTHS = [4, 15, 12, 12, 12, 11, 13, 14, 7];

function tableRow(cells: Array<string | number>, widths: number[], header = false, key?: string | number, allowSplit = false) {
  // A valid identity can contain enough explicit newlines to exceed a sheet.
  // Keep ordinary rows together, but preserve multiline values by continuing.
  const splitMultiline = !header && cells.some(cell => /[\r\n]/.test(String(cell)));
  return (
    <View key={key} wrap={allowSplit || splitMultiline} style={header ? styles.headRow : styles.row}>
      {cells.map((cell, i) => (
        <Text key={i} style={[header ? styles.h : styles.c, { width: `${widths[i]}%` }]}>{String(cell)}</Text>
      ))}
    </View>
  );
}

function telemetryLine(step: ReportAudit["steps"][number]): string {
  const total = (step.promptTokens ?? 0) + (step.completionTokens ?? 0);
  const tokens = total > 0
    ? `${(step.promptTokens ?? 0).toLocaleString("en-US")}/${(step.completionTokens ?? 0).toLocaleString("en-US")}`
    : "—";
  const latency = step.latencyMs === null ? "—" : `${(step.latencyMs / 1000).toFixed(1)} s`;
  return `${step.step}: ${step.model ?? "—"} · tokens ${tokens} · ${latency}`;
}

/**
 * Phase 09 (plan 09-02 Task 2) — the page-3 clause/threshold reference block.
 * Each governing rule is stated ONCE, with its clause reference composed by
 * citationRef() from citations.json — cite-don't-quote: no clause strings are
 * typed here, and every numeric boundary derives from the evaluation's own
 * computed required thickness and canonical gauge uncertainty or from
 * the criteria accessors (lib/calc/criteria reads ut-criteria.json). Pure
 * and deterministic: identical metadata yields identical lines. Exported for
 * the node test-suite, like getTop10Worst/toHeatmapItems.
 */
export interface ClauseReferenceLine {
  /** Short rule label, e.g. "Required thickness". */
  rule: string;
  /** The rule statement with its metadata-derived numbers. */
  text: string;
  /** Composed by citationRef() — empty string for an unknown id. */
  citation: string;
}

function describeVerdictBands(requiredMm: number | null, gaugeMm: number): string {
  if (requiredMm === null) return "Use each reading’s listed required thickness and the evaluation’s gauge uncertainty to apply the verdict bands.";
  const canonicalRequired = roundTo(requiredMm, 6);
  const formatBoundary = (value: number) => value.toFixed(6).replace(/(\.\d{2}\d*?)0+$/, "$1");
  const required = formatBoundary(canonicalRequired);
  const upper = formatBoundary(roundTo(canonicalRequired + gaugeMm, 6));
  return `FAIL below ${required} mm; RE-CHECK ${required} through ${upper} mm inclusive; ACCEPT only above ${upper} mm with no active anomaly. An active anomaly moves an otherwise acceptable reading to RE-CHECK.`;
}

export function buildClauseReferenceLines(requiredMm: number | null, gaugeMm: number): ClauseReferenceLine[] {
  return [
    {
      rule: "Required thickness",
      text: "t_required = max(t_pressure, t_structural) — the greater of the pressure-design thickness and the structural minimum governs.",
      citation: citationRef("api574_10_5_1_4"),
    },
    {
      rule: "Verdict bands",
      text: describeVerdictBands(requiredMm, gaugeMm),
      citation: citationRef("api570_7_6"),
    },
    {
      rule: "Corrosion rate",
      text: `The governing rate is the greater of the validated long-term and short-term rates; short-term intervals under ${minimumShortTermIntervalYears()} yr and losses at or below the ${corrosionGaugeDeadbandMm()} mm gauge deadband are quarantined before selection.`,
      citation: citationRef("api570_7_1_2_governing"),
    },
    {
      rule: "Remaining life",
      text: "RL = (t_actual - t_required) / CR_governing, clamped to 0.0 yr at or below t_required; when no positive validated rate is available, life is N/A. Missing or excluded history is not a measured zero.",
      citation: citationRef("api570_7_2"),
    },
  ];
}

export function buildPdfDocument(snapshot: ReportSnapshot, audit: ReportAudit | null | undefined) {
  const signedOff: ReportSignOff | null = snapshot.signOff ?? null;
  const compactSignOff = Object.values(signedOff ?? {}).every(value => value.length <= 80 && !/[\r\n]/.test(value));
  const chipText = signedOff ? `Sign-off entered by ${signedOff.name}` : "Draft · Pending inspector sign-off";
  const unitLine = REPORT_UNIT_ASSUMPTION_COPY.replace("{csv}", snapshot.units.csvThickness).replace(
    "{meta}",
    snapshot.units.metadata,
  );

  const metadataUnit = snapshot.units.metadata;
  const gauge = toMm(snapshot.metadata.gaugeUncertainty, metadataUnit);
  const cmlRows = buildCmlSummaries(snapshot.readings, gauge);
  const top10 = topCriticalCmls(cmlRows, 10);
  const cml = cmlCounts(cmlRows);
  const breakdown = buildCodeBreakdown(snapshot.summary, snapshot.readings);
  const seal = sealText(audit);
  const ptmtRejects = snapshot.indications.filter((i) => i.verdict === "reject");

  const firstRequiredMm = snapshot.readings[0]?.tRequiredMm;
  const requiredMm = firstRequiredMm !== undefined && snapshot.readings.every((reading) => reading.tRequiredMm === firstRequiredMm)
    ? firstRequiredMm
    : null;
  const boundaryLine = describeVerdictBands(requiredMm, gauge);

  // Analytics: heatmap grid (historical-minimum governed) and the limiting-CML
  // fan (Phase 9). Five CMLs share ONE thickness axis and ONE date axis; the
  // fan mounts only when at least one limiting CML has a positive validated
  // governing rate — the same guard the single-series trend curve used.
  const heatmapItems = toHeatmapItems(snapshot.readings, gauge);
  const rawMaxRates = new Map<string, number>();
  for (const reading of snapshot.readings) {
    const id = reading.cml ?? reading.location;
    for (const rate of [reading.rawCrLtMmYr, reading.rawCrStMmYr]) {
      if (rate !== null && Number.isFinite(rate)) rawMaxRates.set(id, Math.max(rawMaxRates.get(id) ?? -Infinity, rate));
    }
  }
  const fanSeries = buildLimitingSeries(snapshot.readings, 5);
  const fanGeometry =
    fanSeries.some((s) => s.points.length >= 2 && (s.governingRateMmYr ?? 0) > 0)
      ? calcFanPlotGeometry(fanSeries, 700, 185, gauge)
      : null;

  // Both tables fill the printable width; identifier and flag columns may wrap.
  const widths = [13, 3, 5, 5, 5, 10, 10, 9, 5, 6, 10, 13, 6];
  const masterHeader = ["CML", "n", "Base", "Prev", "Latest", "Hist min", "P/S/G req", "ST/LT", "Gov", "Raw max", "RL", "Flags", "Disp"];

  const footer = (
    <Text
      fixed
      style={styles.footer}
      render={({ pageNumber, totalPages }) =>
        `FlawCheck NDT Examination Report · Page ${pageNumber} of ${totalPages} · seal ${seal}`
      }
    />
  );

  return (
    <Document
      title="FlawCheck NDT Examination Report"
      author="FlawCheck deterministic TypeScript report route"
      creator="FlawCheck Next.js app / @react-pdf/renderer"
      producer="FlawCheck Next.js app / @react-pdf/renderer"
    >
      {/* ---------------- Page 1 — executive triage ---------------- */}
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text style={styles.title}>FlawCheck NDT Examination Report</Text>
          <Text style={[styles.small, { maxWidth: "40%", textAlign: "right" }]}>{chipText}</Text>
        </View>
        <Text style={styles.subtitle}>
          Generated {dateOnly(new Date().toISOString())} · Evaluation date {dateOnly(snapshot.evaluatedAt)} · Source {snapshot.sourceName}
        </Text>
        <Text style={styles.mono}>Canonical CSV/server seal: {seal}</Text>
        <Text style={styles.small}>The seal pairs this PDF with the corresponding CSV.</Text>
        <View style={styles.card}>
          <Text style={{ fontSize: 8 }}>{ASSESSMENT_SCOPE_COPY} {UNKNOWN_RATE_COPY}</Text>
          {snapshot.frozenFullBenchmark && (
            <Text style={{ fontSize: 8, marginTop: 3 }}>{FROZEN_FULL_BENCHMARK_COPY}</Text>
          )}
        </View>

        {/* 1) Component context */}
        <Text style={styles.section} minPresenceAhead={28}>Component context</Text>
        <View style={styles.grid}>
          <View style={styles.gridCell}>
            <Text style={styles.gridLabel}>OD</Text>
            <Text style={styles.gridValue}>{formatFixed(toMm(snapshot.metadata.od, metadataUnit), 1)} mm</Text>
          </View>
          <View style={styles.gridCell}>
            <Text style={styles.gridLabel}>t-nom</Text>
            <Text style={styles.gridValue}>{formatFixed(toMm(snapshot.metadata.tNominal, metadataUnit), 2)} mm</Text>
          </View>
          <View style={styles.gridCell}>
            <Text style={styles.gridLabel}>Design code</Text>
            <Text style={styles.gridValue}>{snapshot.metadata.designCode}</Text>
          </View>
          <View style={styles.gridCell}>
            <Text style={styles.gridLabel}>Piping class</Text>
            <Text style={styles.gridValue}>Class {snapshot.metadata.pipeClass}</Text>
          </View>
          <View style={styles.gridCell}>
            <Text style={styles.gridLabel}>FCA</Text>
            <Text style={styles.gridValue}>{formatFixed(toMm(snapshot.metadata.fca, metadataUnit), 1)} mm</Text>
          </View>
          <View style={styles.gridCell}>
            <Text style={styles.gridLabel}>Evaluation date</Text>
            <Text style={styles.gridValue}>{dateOnly(snapshot.evaluatedAt)}</Text>
          </View>
        </View>
        <Text style={styles.metaRowSmall}>{unitLine}</Text>

        {/* 2) Population reconciliation */}
        <View style={styles.card}>
          <Text style={styles.section} minPresenceAhead={28}>Population reconciliation</Text>
          <Text style={styles.small}>
            Reading-level verdicts: {snapshot.summary.accept} ACCEPT · {snapshot.summary.reCheck} RE-CHECK · {snapshot.summary.fail} FAIL · total {snapshot.summary.total} readings.
          </Text>
          <Text style={styles.small}>
            CML-level dispositions (historical minimum governs): {cml.accept} ACCEPT · {cml.reCheck} RE-CHECK · {cml.fail} FAIL · total {cmlRows.length} CMLs.
          </Text>
          <Text style={styles.small}>
            Pressure branch: {breakdown.pressure.pass} pass / {breakdown.pressure.fail} fail. Structural branch: {breakdown.structural.pass} pass / {breakdown.structural.fail} fail. {boundaryLine}
          </Text>
        </View>

        {/* 3) Priority-1 surface indications */}
        <View style={styles.alert}>
          <Text style={styles.section} minPresenceAhead={28}>Priority 1 deterministic surface indication</Text>
          {ptmtRejects.length ? (
            ptmtRejects.map((i) => (
              <Text key={i.id} style={styles.small}>
                Priority 1 · {i.method} indication · {formatIndicationMorphology(i)} · L {n(i.lengthMm, 1)} × W {n(i.widthMm, 1)} mm · {verdictLabel(i.verdict)} · assessed under the ASME B31.3 surface indication rule ({citationRef(i.citationId)}) · NDT examination, API inspection, and engineering/FFS decisions remain separate responsible roles.
              </Text>
            ))
          ) : (
            <Text style={styles.small}>No rejected PT/MT indications recorded.</Text>
          )}
        </View>

        {/* Pair the matrix with its meanings in the otherwise empty right column. */}
        <View style={{ marginTop: 4 }} wrap={false}>
          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            {heatmapItems.length > 0 && <View style={{ width: "50%" }}>
              <Text style={styles.section}>CML severity matrix</Text>
              <PdfHeatmap cmls={heatmapItems} width={360} height={heatmapItems.length > 100 ? 150 : 90} />
            </View>}
            <View style={{ width: heatmapItems.length > 0 ? "50%" : "100%", paddingLeft: heatmapItems.length > 0 ? 12 : 0 }}>
              <Text style={styles.section}>Verdict glossary</Text>
              {VERDICT_GLOSSARY_ORDER.map((verdict) => {
                const entry = VERDICT_GLOSSARY[verdict];
                return (
                  <View key={verdict} style={{ marginBottom: 4 }}>
                    <Text style={styles.small}>{`${verdictLabel(verdict)} — ${entry.plain}`}</Text>
                    <Text style={styles.monoSmall}>{entry.citationId ? citationRef(entry.citationId) : ""}</Text>
                  </View>
                );
              })}
            </View>
          </View>
          {heatmapItems.length > 0 && (
            <Text style={styles.monoSmall}>
              One cell per CML in register order, coloured by historical-minimum disposition; not a physical location map.
            </Text>
          )}
        </View>

        {footer}
      </Page>

      {/* Dedicated table flow repeats column meanings on every continuation. */}
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View fixed>
          <Text style={styles.title}>Top 10 unique CMLs (historical minimum first)</Text>
          <Text style={styles.small}>Thickness: mm; rates: mm/yr; RL: yr. P/S/G: pressure / structural / governing requirement; ST/LT: validated short / long term.</Text>
          {tableRow(["Rank", "CML", "Hist min/latest", "Req P/S/G", "Valid ST/LT", "Gov/raw", "RL", "Flags", "Disposition"], TOP10_WIDTHS, true)}
        </View>
        {top10.map((r, i) => tableRow(
          [
            i + 1,
            r.cmlId,
            `${n(r.historicalMinimumMm)}/${n(r.latestMm)}`,
            `${n(r.tPressureMm)}/${n(r.tStructuralMm)}/${n(r.tRequiredMm)}`,
            `${n(r.validatedShortTermRateMmYr, 3)}/${n(r.validatedLongTermRateMmYr, 3)}`,
            `${n(governingRateForDisplay(r.governingRateMmYr), 3)}/${n(rawMaxRates.get(r.cmlId) ?? null, 3)}`,
            rlText(r.remainingLifeYears),
            flags(r.flags),
            verdictLabel(r.disposition),
          ], TOP10_WIDTHS, false, r.cmlId, true,
        ))}
        {footer}
      </Page>

      {/* ---------------- Master CML Register ---------------- */}
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View fixed>
          <Text style={styles.title}>Master CML Register</Text>
          <Text style={styles.subtitle}>
            {snapshot.summary.total} readings across {cmlRows.length} inspection points. Historical minimum governs disposition.
          </Text>
          <Text style={styles.small}>Thickness: mm; rates: mm/yr; remaining life (RL): yr. P/S/G: pressure / structural / governing requirement; ST/LT: short / long term.</Text>
          <Text style={styles.monoSmall}>Flags: IMM immediate inspection; NOHIST insufficient history; SHORT insufficient interval; DEAD gauge deadband; LTFB long-term fallback; INC measurement inconsistency; OUT outlier.</Text>
          {tableRow(masterHeader, widths, true)}
        </View>
        {cmlRows.map((r) =>
          tableRow(
            [
              r.cmlId,
              r.scanCount,
              n(r.baselineMm),
              dash(r.previousMm === null ? null : n(r.previousMm)),
              n(r.latestMm),
              `${n(r.historicalMinimumMm)} ${r.historicalMinimumDate}`,
              `${n(r.tPressureMm)}/${n(r.tStructuralMm)}/${n(r.tRequiredMm)}`,
              `${n(r.validatedShortTermRateMmYr, 3)}/${n(r.validatedLongTermRateMmYr, 3)}`,
              n(governingRateForDisplay(r.governingRateMmYr), 3),
              n(rawMaxRates.get(r.cmlId) ?? null, 3),
              rlText(r.remainingLifeYears),
              flags(r.flags),
              verdictLabel(r.disposition),
            ],
            widths,
            false,
            r.cmlId,
          ),
        )}
        {footer}
      </Page>

      {/* ---------------- Page 3 — trend, triage, audit, sign-off ---------------- */}
      <Page size="A4" orientation="landscape" style={styles.page}>
        <Text style={styles.title}>Degradation trend, indication triage, audit and sign-off</Text>

        <View>
        <Text style={styles.section} minPresenceAhead={fanGeometry ? 240 : 28}>Degradation fan — limiting CMLs on one scale</Text>
        {fanGeometry ? (
          <PdfFanPlot
            geometry={fanGeometry}
            caption={`${fanSeries.length} limiting CMLs by historical minimum · shared thickness and date axes · amber band = RE-CHECK guard · dark-ringed marker = t_required crossing`}
          />
        ) : (
          <Text style={styles.small}>
            No positive validated corrosion rate is available for any limiting CML, so no projection is plotted: a zero-rate projection would imply a guarantee the measurements do not support.
          </Text>
        )}

        </View>

        {/* Clause/threshold reference — each governing rule stated ONCE with
            its citation composed from citations.json (cite-don't-quote) and
            its numeric boundaries derived from this evaluation's metadata and
            the criteria accessors — never demo literals. */}
        <Text style={styles.section} minPresenceAhead={28}>Clause and threshold reference</Text>
        {buildClauseReferenceLines(requiredMm, gauge).map((line) => (
          <Text key={line.rule} style={styles.small}>
            {`${line.rule}: ${line.text} (${line.citation})`}
          </Text>
        ))}

        <Text style={styles.section} minPresenceAhead={28}>PT/MT indication triage</Text>
        {snapshot.indications.length === 0 ? (
          <Text style={styles.small}>No PT/MT indications recorded for this evaluation.</Text>
        ) : (
          <View>
            {tableRow(["Method", "Assessed shape", "Dimensions", "Verdict", "Clause reference"], [10, 18, 20, 16, 36], true)}
            {snapshot.indications.map((ind) => {
              const dimensions = `L ${n(ind.lengthMm, 1)} × W ${n(ind.widthMm, 1)} mm`;
              return tableRow(
                [
                  ind.method,
                  formatIndicationMorphology(ind),
                  ind.crackSuspect ? `${dimensions}\n${CRACK_SUSPECT_REVIEW_COPY}` : dimensions,
                  verdictLabel(ind.verdict),
                  citationRef(ind.citationId),
                ],
                [10, 18, 20, 16, 36],
                false,
                ind.id,
              );
            })}
          </View>
        )}

        <Text style={styles.section} minPresenceAhead={28}>Audit appendix</Text>
        <Text style={styles.monoSmall}>input hash: {audit?.inputHash ?? "—"}</Text>
        {audit?.steps ? (
          audit.steps.map((step) => (
            <Text key={step.step} style={styles.monoSmall}>
              {telemetryLine(step)}
            </Text>
          ))
        ) : (
          <Text style={styles.monoSmall}>audit: — (no telemetry recorded)</Text>
        )}

        {/* Compact fields travel with their introduction. Long or multiline
            entries remain splittable rather than overflowing the paper. */}
        <View wrap={!compactSignOff}>
        <View wrap={false} minPresenceAhead={40}>
          <Text style={styles.section}>Inspector sign-off</Text>
          <Text style={styles.small}>{ENTERED_SIGN_OFF_COPY}</Text>
        </View>
        <View style={styles.grid}>
          <View style={{ width: "25%", paddingRight: 4 }}>
            <Text style={styles.gridLabel}>Name</Text>
            <Text style={styles.gridValue}>{signedOff?.name ?? ""}</Text>
          </View>
          <View style={{ width: "25%", paddingRight: 4 }}>
            <Text style={styles.gridLabel}>Certification</Text>
            <Text style={styles.gridValue}>{signedOff?.certification ?? ""}</Text>
          </View>
          <View style={{ width: "25%", paddingRight: 4 }}>
            <Text style={styles.gridLabel}>Date</Text>
            <Text style={styles.gridValue}>{signedOff?.date ?? ""}</Text>
          </View>
          <View style={{ width: "25%", paddingRight: 4 }}>
            <Text style={styles.gridLabel}>Signature</Text>
            <Text style={styles.gridValue}>{signedOff?.signature ?? ""}</Text>
          </View>
        </View>
        </View>
        <View wrap={false}>
          <Text style={styles.section} minPresenceAhead={28}>Report limits</Text>
          <Text style={styles.small}>
            This is a deterministic NDT examination aid based on supplied measurements and assumptions. It is not professional engineering certification, guaranteed code compliance, inspector replacement, API 570 interval approval, Fitness-for-Service approval, formal PDF/UA conformance, or final continued-service authorization.
          </Text>
          <Text style={styles.monoSmall}>{buildCsvPointerLine(snapshot.summary.total)}</Text>
        </View>
        {footer}
      </Page>
    </Document>
  );
}

export function toHeatmapItems(readings: ReadingResult[], gaugeUncertaintyMm?: number): CmlHeatmapItem[] {
  return buildCmlSummaries(readings, gaugeUncertaintyMm).map((row, i) => ({
    cmlId: row.cmlId,
    x: (i % 10) + 1,
    y: Math.floor(i / 10) + 1,
    tActualMm: row.historicalMinimumMm,
    tRequiredMm: row.tRequiredMm,
    verdict: row.disposition,
    crMmYr: row.governingRateMmYr,
  }));
}
