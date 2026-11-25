import { describe, expect, it } from "vitest";
import type { ReadingResult } from "@/lib/ingest/session";
import { governingRateForDisplay } from "@/lib/report/content";
import { buildGoverningTrendPoints } from "@/lib/analytics/adapters";
import { buildCampaignTrendPackage, buildLimitingFanPackage, buildScatterRegression } from "@/lib/analytics/folio";

const unknown: ReadingResult = {
  readingId: "synthetic-one", location: "Synthetic / A", cml: "Synthetic / A", date: "2026-01-01",
  tActualMm: 8, tPressureMm: 1, tStructuralMm: 2, tRequiredMm: 2,
  crLtMmYr: null, crStMmYr: null, rawCrLtMmYr: null, rawCrStMmYr: null,
  crGoverningMmYr: 0, rlYears: null, nextInspection: null,
  flags: ["insufficient_history"], verdict: "re_check", citations: [],
};

describe("unknown governing rates are not measured zero", () => {
  it("keeps the engine sentinel out of presentation while preserving positive validated values", () => {
    expect(governingRateForDisplay(0)).toBeNull();
    expect(governingRateForDisplay(null)).toBeNull();
    expect(governingRateForDisplay(Number.NaN)).toBeNull();
    expect(governingRateForDisplay(0.125)).toBe(0.125);
    expect(unknown.crGoverningMmYr).toBe(0);
  });

  it("omits unknown rates from a rate regression and does not draw a zero-rate future projection", () => {
    expect(buildScatterRegression([unknown], 0.1).points).toEqual([]);
    expect(buildGoverningTrendPoints([unknown]).crGoverningMmYr).toBeNull();
    const trend = buildCampaignTrendPackage([unknown], 0.1);
    expect(trend.crGoverningMmYr).toBeNull();
    expect(trend.geometry.trajectoryPath).toBe("");
    expect(trend.geometry.dataPoints).toHaveLength(1);
    const fan = buildLimitingFanPackage([unknown], 0.1);
    expect(fan.series[0].governingRateMmYr).toBeNull();
    expect(fan.geometry.series[0].trajectoryPath).toBe("");
    expect(fan.geometry.series[0].dataPoints).toHaveLength(1);
  });
});
