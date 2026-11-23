import { buildCmlSummaries, topCriticalCmls, type CmlSummaryRow } from "@/lib/calc/cml-summary";
import { roundTo } from "@/lib/calc/round";
import { toMm, type Unit } from "@/lib/calc/units";
import {
  buildGoverningTrendPoints,
  buildLatestPerCml,
  buildLimitingSeries,
  cmlIdentity,
} from "@/lib/analytics/adapters";
import {
  calcFanPlotGeometry,
  calcTrendCurveGeometry,
  type CmlHeatmapItem,
  type FanPlotGeometry,
  type TrendCurveGeometry,
} from "@/lib/analytics/geometry";
import type {
  ComponentMetadata,
  EvaluationResults,
  ReadingFlag,
  ReadingResult,
  Verdict,
} from "@/lib/ingest/session";
import { earliestNextInspection, governingRateForDisplay } from "@/lib/report/content";

export interface FolioHeroMetrics {
  totalReadings: number;
  locationsCount: number;
  cmlCount: number;
  acceptCount: number;
  reCheckCount: number;
  failCount: number;
  compliancePct: number;
  governingCmlId: string;
  minObservedMm: number;
  maxCrMmYr: number | null;
  earliestNextInspectionDate: string | null;
}

export function extractTankName(location: string, cmlId: string): string {
  if (location.trim().length > 0) return location.trim();
  const slashIdx = cmlId.indexOf("/");
  return slashIdx > 0 ? cmlId.slice(0, slashIdx).trim() : "Component";
}

export function buildHeroMetrics(
  results: EvaluationResults,
  metadata: ComponentMetadata,
  metadataUnit: Unit = "mm",
): FolioHeroMetrics {
  const summaries = buildCmlSummaries(results.readings, toMm(metadata.gaugeUncertainty, metadataUnit));
  const total = results.summary.total;
  const acceptCount = results.summary.accept;
  const compliancePct = total > 0 ? roundTo((acceptCount / total) * 100, 1) : 0;

  let minObservedMm = 0;
  let governingCmlId = "—";
  let maxCr: number | null = null;

  if (summaries.length > 0) {
    const worstByMin = [...summaries].sort(
      (a, b) => a.historicalMinimumMm - b.historicalMinimumMm,
    )[0];
    minObservedMm = worstByMin.historicalMinimumMm;
    governingCmlId = worstByMin.cmlId;
    const governingRates = summaries.map((s) => s.governingRateMmYr);
    if (governingRates.length > 0) {
      maxCr = governingRateForDisplay(Math.max(...governingRates));
    }
  }

  const nextDate = earliestNextInspection({
    evaluatedAt: "",
    sourceName: "",
    units: { csvThickness: "mm", metadata: "mm" },
    metadata,
    summary: results.summary,
    readings: results.readings,
    indications: results.indications,
    notes: "",
  });

  return {
    totalReadings: results.summary.total,
    locationsCount: results.summary.locations,
    cmlCount: summaries.length,
    acceptCount,
    reCheckCount: results.summary.reCheck,
    failCount: results.summary.fail,
    compliancePct,
    governingCmlId,
    minObservedMm,
    maxCrMmYr: maxCr,
    earliestNextInspectionDate: nextDate,
  };
}

export interface UnitMatrixEntry {
  cmlId: string;
  tank: string;
  disposition: Verdict;
  historicalMinimumMm: number;
  latestMm: number;
  tRequiredMm: number;
  governingRateMmYr: number | null;
  remainingLifeYears: number | null;
  flags: ReadingFlag[];
  hasFlags: boolean;
  scanCount: number;
}

export function buildUnitMatrixEntries(
  readings: ReadingResult[],
  gaugeUncertaintyMm: number,
): UnitMatrixEntry[] {
  const locationByCml = new Map<string, string>();
  for (const r of readings) {
    const id = cmlIdentity(r);
    if (!locationByCml.has(id)) {
      locationByCml.set(id, extractTankName(r.location, id));
    }
  }
  return buildCmlSummaries(readings, gaugeUncertaintyMm).map((s) => ({
    cmlId: s.cmlId,
    tank: locationByCml.get(s.cmlId) ?? "Component",
    disposition: s.disposition,
    historicalMinimumMm: s.historicalMinimumMm,
    latestMm: s.latestMm,
    tRequiredMm: s.tRequiredMm,
    governingRateMmYr: governingRateForDisplay(s.governingRateMmYr),
    remainingLifeYears: s.remainingLifeYears,
    flags: s.flags,
    hasFlags: s.flags.length > 0,
    scanCount: s.scanCount,
  }));
}

export interface TankSummaryRow {
  tank: string;
  total: number;
  accept: number;
  reCheck: number;
  fail: number;
  acceptPct: number;
  reCheckPct: number;
  failPct: number;
  minThicknessMm: number;
  maxCrMmYr: number;
  flaggedCount: number;
}

export function buildTankSummaries(readings: ReadingResult[]): TankSummaryRow[] {
  const byTank = new Map<string, ReadingResult[]>();
  for (const r of readings) {
    const tank = extractTankName(r.location, cmlIdentity(r));
    const list = byTank.get(tank) ?? [];
    list.push(r);
    byTank.set(tank, list);
  }

  return [...byTank.entries()]
    .map(([tank, list]) => {
      let accept = 0;
      let reCheck = 0;
      let fail = 0;
      let minThicknessMm = Number.POSITIVE_INFINITY;
      let maxCrMmYr = 0;
      let flaggedCount = 0;

      for (const r of list) {
        if (r.verdict === "accept") accept += 1;
        else if (r.verdict === "re_check") reCheck += 1;
        else fail += 1;
        if (r.tActualMm < minThicknessMm) minThicknessMm = r.tActualMm;
        if (r.crGoverningMmYr !== null && r.crGoverningMmYr > maxCrMmYr) {
          maxCrMmYr = r.crGoverningMmYr;
        }
        if (r.flags.length > 0) flaggedCount += 1;
      }

      const total = list.length;
      return {
        tank,
        total,
        accept,
        reCheck,
        fail,
        acceptPct: total > 0 ? roundTo((accept / total) * 100, 1) : 0,
        reCheckPct: total > 0 ? roundTo((reCheck / total) * 100, 1) : 0,
        failPct: total > 0 ? roundTo((fail / total) * 100, 1) : 0,
        minThicknessMm: Number.isFinite(minThicknessMm) ? minThicknessMm : 0,
        maxCrMmYr: roundTo(maxCrMmYr, 3),
        flaggedCount,
      };
    })
    .sort((a, b) => b.fail - a.fail || b.reCheck - a.reCheck || a.tank.localeCompare(b.tank));
}

export interface DispositionMix {
  acceptPct: number;
  reCheckPct: number;
  failPct: number;
}

/** Overall verdict percentages for the disposition spread. */
export function buildDispositionMix(summary: {
  total: number;
  accept: number;
  reCheck: number;
  fail: number;
}): DispositionMix {
  const total = Math.max(1, summary.total);
  return {
    acceptPct: (summary.accept / total) * 100,
    reCheckPct: (summary.reCheck / total) * 100,
    failPct: (summary.fail / total) * 100,
  };
}

export interface RotatedBarScope {
  label: string;
  accept: number;
  reCheck: number;
  fail: number;
  total: number;
}

export interface RotatedBar {
  id: "accept" | "re_check" | "fail";
  label: string;
  value: number;
  fill: string;
  onFill: string;
  ratio: number;
  topClipPct: number;
  pctOfScope: number;
}

/**
 * Chart geometry for the rotated-numeral verdict columns. These are display
 * ratios; every verdict count still comes from the evaluation result.
 */
export function buildRotatedBars(active: RotatedBarScope): {
  bars: RotatedBar[];
  maxVal: number;
} {
  const definitions = [
    {
      id: "accept" as const,
      label: "Accepted readings",
      value: active.accept,
      fill: "var(--violet)",
      onFill: "var(--on-violet)",
    },
    {
      id: "re_check" as const,
      label: "Re-check readings",
      value: active.reCheck,
      fill: "var(--magenta)",
      onFill: "var(--on-magenta)",
    },
    {
      id: "fail" as const,
      label: "Fail readings",
      value: active.fail,
      fill: "var(--vermilion)",
      onFill: "var(--on-vermilion)",
    },
  ];
  const maxVal = Math.max(1, ...definitions.map((bar) => bar.value));
  const bars = definitions.map((bar) => {
    const ratio = Math.max(0.02, bar.value / maxVal);
    return {
      ...bar,
      ratio,
      topClipPct: Math.round((1 - ratio) * 100),
      pctOfScope: active.total > 0 ? (bar.value / active.total) * 100 : 0,
    };
  });
  return { bars, maxVal };
}

export interface DumbbellItem {
  cmlId: string;
  baselineMm: number;
  latestMm: number;
  historicalMinimumMm: number;
  tRequiredMm: number;
  wallChangeMm: number;
  disposition: Verdict;
  baselineDate: string;
  latestDate: string;
}

export function buildDumbbellItems(
  readings: ReadingResult[],
  gaugeUncertaintyMm: number,
  limit = 14,
): DumbbellItem[] {
  const summaries = buildCmlSummaries(readings, gaugeUncertaintyMm);
  return topCriticalCmls(summaries, limit).map((s) => ({
    cmlId: s.cmlId,
    baselineMm: s.baselineMm,
    latestMm: s.latestMm,
    historicalMinimumMm: s.historicalMinimumMm,
    tRequiredMm: s.tRequiredMm,
    wallChangeMm: roundTo(s.latestMm - s.baselineMm, 3),
    disposition: s.disposition,
    baselineDate: s.baselineDate.slice(0, 10),
    latestDate: s.latestDate.slice(0, 10),
  }));
}

export interface CampaignMilestone {
  dateKey: string;
  label: string;
  readingCount: number;
  meanThicknessMm: number;
  minThicknessMm: number;
  nonAcceptCount: number;
  failCount: number;
}

export interface CampaignTrendPackage {
  governingCmlId: string;
  tRequiredMm: number;
  crGoverningMmYr: number | null;
  geometry: TrendCurveGeometry;
  milestones: CampaignMilestone[];
}

export function buildCampaignTrendPackage(
  readings: ReadingResult[],
  gaugeUncertaintyMm: number,
): CampaignTrendPackage {
  const governing = buildGoverningTrendPoints(readings);
  const geometry = calcTrendCurveGeometry(
    governing.points,
    governing.tRequiredMm,
    governing.crGoverningMmYr ?? 0,
    gaugeUncertaintyMm,
    680,
    270,
  );
  if (governing.crGoverningMmYr === null) {
    geometry.trajectoryPath = "";
    geometry.uncertaintyPath = "";
    geometry.interceptPoint = null;
  }

  // Group readings by campaign YYYY-MM (or YYYY-MM-DD when sparse)
  const byPeriod = new Map<string, ReadingResult[]>();
  for (const r of readings) {
    const key = r.date.slice(0, 7);
    const list = byPeriod.get(key) ?? [];
    list.push(r);
    byPeriod.set(key, list);
  }

  const milestones: CampaignMilestone[] = [...byPeriod.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dateKey, list]) => {
      const sum = list.reduce((acc, r) => acc + r.tActualMm, 0);
      const min = Math.min(...list.map((r) => r.tActualMm));
      const nonAcceptCount = list.filter((r) => r.verdict !== "accept").length;
      const failCount = list.filter((r) => r.verdict === "reject").length;
      return {
        dateKey,
        label: dateKey,
        readingCount: list.length,
        meanThicknessMm: roundTo(sum / list.length, 2),
        minThicknessMm: roundTo(min, 2),
        nonAcceptCount,
        failCount,
      };
    });

  return {
    governingCmlId: governing.cmlId,
    tRequiredMm: governing.tRequiredMm,
    crGoverningMmYr: governing.crGoverningMmYr,
    geometry,
    milestones,
  };
}

export interface LimitingFanPackage {
  series: ReturnType<typeof buildLimitingSeries>;
  geometry: FanPlotGeometry;
}

export function buildLimitingFanPackage(
  readings: ReadingResult[],
  gaugeUncertaintyMm: number,
): LimitingFanPackage {
  const series = buildLimitingSeries(readings, 5);
  const geometry = calcFanPlotGeometry(series, 660, 320, gaugeUncertaintyMm);
  return { series, geometry };
}

export interface HeatmapMatrixCell extends CmlHeatmapItem {
  marginMm: number;
  marginPct: number;
}

export interface HeatmapMatrixData {
  rows: Array<{ rowLabel: string; y: number; cells: (HeatmapMatrixCell | null)[] }>;
  colLabels: string[];
  colIndexes: number[];
  items: HeatmapMatrixCell[];
}

export function buildHeatmapMatrix(readings: ReadingResult[], gaugeUncertaintyMm?: number): HeatmapMatrixData {
  const items = buildLatestPerCml(readings, gaugeUncertaintyMm).map((item) => ({
    ...item,
    marginMm: roundTo(item.tActualMm - item.tRequiredMm, 2),
    marginPct:
      item.tRequiredMm > 0
        ? roundTo(((item.tActualMm - item.tRequiredMm) / item.tRequiredMm) * 100, 1)
        : 0,
  }));

  if (items.length === 0) {
    return { rows: [], colLabels: [], colIndexes: [], items: [] };
  }

  const uniqueY = [...new Set(items.map((i) => i.y))].sort((a, b) => a - b);
  const uniqueX = [...new Set(items.map((i) => i.x))].sort((a, b) => a - b);

  const isLetterGrid = items.every(({ cmlId, x, y }) => {
    const suffix = /^([A-D])(\d{1,2})$/.exec(cmlId.split("/").pop()?.trim() ?? "");
    return suffix !== null && suffix[1] === "ABCD"[y - 1] && Number(suffix[2]) === x;
  });
  const lookup = new Map<string, HeatmapMatrixCell>();
  for (const item of items) {
    lookup.set(`${item.y}:${item.x}`, item);
  }

  const colLabels = uniqueX.map((x) => (isLetterGrid ? String(x).padStart(2, "0") : `C${x}`));
  const rows = uniqueY.map((y) => {
    const rowLabel = isLetterGrid && y >= 1 && y <= 4 ? `Grid ${"ABCD"[y - 1]}` : `Row ${y}`;
    return {
      rowLabel,
      y,
      cells: uniqueX.map((x) => lookup.get(`${y}:${x}`) ?? null),
    };
  });

  return { rows, colLabels, colIndexes: uniqueX, items };
}

export interface WaffleSegment {
  id: "nominal" | "recheck" | "fail";
  label: string;
  count: number;
  pct: number;
  cellsCount: number;
}

export interface FlagDistributionRow {
  flag: ReadingFlag;
  label: string;
  count: number;
  pct: number;
  severity: "critical" | "warning" | "info";
}

export interface WaffleAndFlagsData {
  segments: WaffleSegment[];
  cells: Array<"nominal" | "recheck" | "fail">;
  totalCmls: number;
  flags: FlagDistributionRow[];
  totalReadings: number;
  nonAcceptPct: number;
  maxFlagCount: number;
}

const FLAG_META: Record<ReadingFlag, { label: string; severity: "critical" | "warning" | "info" }> = {
  immediate_inspection: { label: "Immediate Inspection Required", severity: "critical" },
  outlier: { label: "Statistical Outlier (MAD)", severity: "warning" },
  measurement_inconsistency: { label: "Measurement Inconsistency", severity: "warning" },
  gauge_deadband: { label: "Within Gauge Deadband", severity: "info" },
  insufficient_interval: { label: "Insufficient Time Interval", severity: "info" },
  insufficient_history: { label: "Insufficient Survey History", severity: "info" },
  long_term_fallback: { label: "Long-Term Rate Fallback", severity: "info" },
};

export function buildWaffleAndFlags(
  readings: ReadingResult[],
  gaugeUncertaintyMm: number,
): WaffleAndFlagsData {
  const summaries = buildCmlSummaries(readings, gaugeUncertaintyMm);
  const totalCmls = summaries.length;

  let nominalCount = 0;
  let recheckCount = 0;
  let failCount = 0;

  for (const s of summaries) {
    if (s.disposition === "reject") failCount += 1;
    else if (s.disposition === "re_check") recheckCount += 1;
    else nominalCount += 1;
  }

  // Build 100 waffle cells matching exact proportions (largest-remainder rounding)
  const rawShares: Array<{ id: "nominal" | "recheck" | "fail"; count: number }> = [
    { id: "nominal", count: nominalCount },
    { id: "recheck", count: recheckCount },
    { id: "fail", count: failCount },
  ];

  const exactCells = rawShares.map((s) =>
    totalCmls > 0 ? (s.count / totalCmls) * 100 : s.id === "nominal" ? 100 : 0,
  );
  const floored = exactCells.map((v) => Math.floor(v));
  const remainder = 100 - floored.reduce((a, b) => a + b, 0);
  const remainders = exactCells
    .map((v, i) => ({ i, rem: v - floored[i] }))
    .sort((a, b) => b.rem - a.rem);
  for (let k = 0; k < remainder && k < remainders.length; k++) {
    floored[remainders[k].i] += 1;
  }

  const cells: Array<"nominal" | "recheck" | "fail"> = [];
  for (let i = 0; i < floored[0]; i++) cells.push("nominal");
  for (let i = 0; i < floored[1]; i++) cells.push("recheck");
  for (let i = 0; i < floored[2]; i++) cells.push("fail");

  const segments: WaffleSegment[] = [
    {
      id: "nominal",
      label: "Accept (Meets Code Min)",
      count: nominalCount,
      pct: totalCmls > 0 ? roundTo((nominalCount / totalCmls) * 100, 1) : 0,
      cellsCount: floored[0],
    },
    {
      id: "recheck",
      label: "Re-check / Guardband",
      count: recheckCount,
      pct: totalCmls > 0 ? roundTo((recheckCount / totalCmls) * 100, 1) : 0,
      cellsCount: floored[1],
    },
    {
      id: "fail",
      label: "Fail (Below t-required)",
      count: failCount,
      pct: totalCmls > 0 ? roundTo((failCount / totalCmls) * 100, 1) : 0,
      cellsCount: floored[2],
    },
  ];

  const flagCounts = new Map<ReadingFlag, number>();
  for (const flag of Object.keys(FLAG_META) as ReadingFlag[]) {
    flagCounts.set(flag, 0);
  }
  for (const r of readings) {
    for (const f of r.flags) {
      flagCounts.set(f, (flagCounts.get(f) ?? 0) + 1);
    }
  }

  const totalReadings = readings.length;
  const flags: FlagDistributionRow[] = ([...flagCounts.entries()] as Array<[ReadingFlag, number]>)
    .map(([flag, count]) => ({
      flag,
      label: FLAG_META[flag].label,
      severity: FLAG_META[flag].severity,
      count,
      pct: totalReadings > 0 ? roundTo((count / totalReadings) * 100, 1) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const nonAcceptPct =
    totalCmls > 0 ? roundTo(((recheckCount + failCount) / totalCmls) * 100, 1) : 0;
  const maxFlagCount = Math.max(1, ...flags.map((flag) => flag.count));

  return {
    segments,
    cells,
    totalCmls,
    flags,
    totalReadings,
    nonAcceptPct,
    maxFlagCount,
  };
}

export interface ScatterPoint {
  cmlId: string;
  xThicknessMm: number;
  yRateMmYr: number;
  disposition: Verdict;
  tRequiredMm: number;
  remainingLifeYears: number | null;
}

export interface OlsRegressionResult {
  slope: number;
  intercept: number;
  r2: number;
  xMin: number;
  xMax: number;
  yStart: number;
  yEnd: number;
}

export function computeOlsRegression(
  points: ReadonlyArray<{ x: number; y: number }>,
): OlsRegressionResult | null {
  if (points.length < 2) return null;
  const n = points.length;
  let sumX = 0;
  let sumY = 0;
  let xMin = Number.POSITIVE_INFINITY;
  let xMax = Number.NEGATIVE_INFINITY;

  for (const p of points) {
    sumX += p.x;
    sumY += p.y;
    if (p.x < xMin) xMin = p.x;
    if (p.x > xMax) xMax = p.x;
  }

  const meanX = sumX / n;
  const meanY = sumY / n;

  let ssXX = 0;
  let ssXY = 0;
  let ssYY = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    ssXX += dx * dx;
    ssXY += dx * dy;
    ssYY += dy * dy;
  }

  if (ssXX <= 1e-12) {
    return {
      slope: 0,
      intercept: meanY,
      r2: 0,
      xMin,
      xMax,
      yStart: meanY,
      yEnd: meanY,
    };
  }

  const slope = ssXY / ssXX;
  const intercept = meanY - slope * meanX;
  const r2 = ssYY > 1e-12 ? Math.min(1, Math.max(0, (ssXY * ssXY) / (ssXX * ssYY))) : 0;

  return {
    slope,
    intercept,
    r2: roundTo(r2, 3),
    xMin,
    xMax,
    yStart: slope * xMin + intercept,
    yEnd: slope * xMax + intercept,
  };
}

export function buildScatterRegression(
  readings: ReadingResult[],
  gaugeUncertaintyMm: number,
): { points: ScatterPoint[]; regression: OlsRegressionResult | null } {
  const summaries: CmlSummaryRow[] = buildCmlSummaries(readings, gaugeUncertaintyMm);
  const points: ScatterPoint[] = summaries.filter((s) => governingRateForDisplay(s.governingRateMmYr) !== null).map((s) => ({
    cmlId: s.cmlId,
    xThicknessMm: s.historicalMinimumMm,
    yRateMmYr: s.governingRateMmYr,
    disposition: s.disposition,
    tRequiredMm: s.tRequiredMm,
    remainingLifeYears: s.remainingLifeYears,
  }));
  const regression = computeOlsRegression(
    points.map((p) => ({ x: p.xThicknessMm, y: p.yRateMmYr })),
  );
  return { points, regression };
}
