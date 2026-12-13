import { describe, expect, it } from "vitest";
import { createInitialState, wizardReducer } from "@/lib/wizard/reducer";
import type { EvaluationResults } from "@/lib/ingest/session";
import {
  buildDispositionMix,
  buildDumbbellItems,
  buildHeatmapMatrix,
  buildHeroMetrics,
  buildRotatedBars,
  buildUnitMatrixEntries,
  buildWaffleAndFlags,
  buildScatterRegression,
} from "@/lib/analytics/folio";

/**
 * The Folio adapters are presentation-only: every number must come from the
 * engine's own results. These pins compare the adapter output with the
 * reducer/evaluator output on the committed 420-row demo.
 */
function evaluatedDemo() {
  const loaded = wizardReducer(createInitialState(), { type: "load-demo" });
  const evaluated = wizardReducer(loaded, { type: "run-evaluation" });
  return { session: evaluated, results: evaluated.results as EvaluationResults };
}

describe("Folio adapters — engine parity", () => {
  it("hero metrics mirror the evaluation summary", () => {
    const { session, results } = evaluatedDemo();
    const metrics = buildHeroMetrics(results, session.metadata);

    expect(metrics.totalReadings).toBe(results.summary.total);
    expect(metrics.locationsCount).toBe(results.summary.locations);
    expect(metrics.acceptCount).toBe(results.summary.accept);
    expect(metrics.reCheckCount).toBe(results.summary.reCheck);
    expect(metrics.failCount).toBe(results.summary.fail);
    expect(metrics.acceptCount + metrics.reCheckCount + metrics.failCount).toBe(
      results.summary.total,
    );
  });

  it("pins the observed 420-row demo disposition counts", () => {
    const { session, results } = evaluatedDemo();
    const metrics = buildHeroMetrics(results, session.metadata);
    expect(metrics.totalReadings).toBe(420);
    expect(metrics.acceptCount).toBe(4);
    expect(metrics.reCheckCount).toBe(71);
    expect(metrics.failCount).toBe(345);
    expect(metrics.pointCounts).toEqual({ accept: 0, reCheck: 0, fail: 40 });
  });

  it("counts each point once using historical minimum even when its latest reading passes", () => {
    const { session, results } = evaluatedDemo();
    const readings = [1, 12, 10, 11].map((tActualMm, index) => ({
      ...results.readings[0], location: "Pipe", cml: index === 3 ? "Pipe / B" : "Pipe / A",
      date: `${2020 + index}-01-01`, tActualMm, tRequiredMm: 2, flags: [],
      verdict: tActualMm < 2 ? "reject" as const : "accept" as const,
    }));
    const summary = { total: 4, locations: 1, accept: 3, reCheck: 0, fail: 1 };
    expect(buildHeroMetrics({ ...results, summary, readings }, session.metadata)).toMatchObject({
      totalReadings: 4, locationsCount: 1, acceptCount: 3, failCount: 1,
      cmlCount: 2, pointCounts: { accept: 1, fail: 1, reCheck: 0 },
    });
  });

  it("unit matrix t-required matches the governing demo wall", () => {
    const { session, results } = evaluatedDemo();
    const metrics = buildHeroMetrics(results, session.metadata);
    const entries = buildUnitMatrixEntries(
      results.readings,
      session.metadata.gaugeUncertainty,
    );
    const governing = entries.find((entry) => entry.cmlId === metrics.governingCmlId);
    expect(governing?.tRequiredMm).toBe(19.85);
    expect(entries.every((entry) => Number.isFinite(entry.tRequiredMm))).toBe(true);
  });

  it("keeps every full-benchmark point reachable despite repeated tank grid positions", () => {
    const full = wizardReducer(createInitialState(), { type: "load-demo-full" });
    const { results } = wizardReducer(full, { type: "run-evaluation" });
    const matrix = buildHeatmapMatrix(results!.readings);
    const visible = matrix.rows.flatMap(({ cells }) => cells.flatMap((cell) => cell ? [cell.cmlId] : []));
    expect(visible).toHaveLength(480);
    expect(new Set(visible)).toEqual(new Set(matrix.items.map((item) => item.cmlId)));
  });

  it("renders no validated governing rate as unavailable in the unit matrix", () => {
    const { results } = evaluatedDemo();
    const reading = { ...results.readings[0], crGoverningMmYr: 0, crStMmYr: null, crLtMmYr: null };
    expect(buildUnitMatrixEntries([reading], 0.1)[0].governingRateMmYr).toBeNull();
  });

  it("supporting chart datasets stay internally consistent", () => {
    const { session, results } = evaluatedDemo();
    const waffle = buildWaffleAndFlags(
      results.readings,
      session.metadata.gaugeUncertainty,
    );
    expect(waffle.cells).toHaveLength(100);
    expect(waffle.segments.reduce((sum, segment) => sum + segment.count, 0)).toBe(
      waffle.totalCmls,
    );
    expect(waffle.nonAcceptPct).toBeGreaterThanOrEqual(0);
    expect(waffle.nonAcceptPct).toBeLessThanOrEqual(100);
    expect(waffle.maxFlagCount).toBeGreaterThanOrEqual(1);

    const mix = buildDispositionMix(results.summary);
    expect(mix.acceptPct + mix.reCheckPct + mix.failPct).toBeCloseTo(100, 3);

    const rotated = buildRotatedBars({
      label: "All",
      accept: results.summary.accept,
      reCheck: results.summary.reCheck,
      fail: results.summary.fail,
      total: results.summary.total,
    });
    for (const bar of rotated.bars) {
      expect(bar.ratio).toBeGreaterThanOrEqual(0.02);
      expect(bar.ratio).toBeLessThanOrEqual(1);
      expect(bar.topClipPct).toBeGreaterThanOrEqual(0);
      expect(bar.topClipPct).toBeLessThanOrEqual(100);
    }

    const heatmap = buildHeatmapMatrix(results.readings);
    expect(heatmap.items.length).toBeGreaterThan(0);
    expect(heatmap.rows.length).toBeGreaterThan(0);

    const scatter = buildScatterRegression(
      results.readings,
      session.metadata.gaugeUncertainty,
    );
    expect(scatter.points.length).toBeGreaterThan(0);
    expect(scatter.regression === null || Number.isFinite(scatter.regression.r2)).toBe(
      true,
    );

    const dumbbells = buildDumbbellItems(
      results.readings,
      session.metadata.gaugeUncertainty,
    );
    expect(dumbbells.length).toBeGreaterThan(0);
    expect(dumbbells.length).toBeLessThanOrEqual(14);
  });
});
