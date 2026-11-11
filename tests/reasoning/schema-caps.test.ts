/**
 * Phase 15 — the bounded request surface. Oversized strings and collections
 * must fail the strict schema before they reach a prompt or the report.
 */
import { describe, it, expect } from "vitest";
import {
  ExtractionRequestSchema,
  NarrativeRequestSchema,
} from "@/lib/reasoning/schemas";

const METADATA = {
  od: 219.1,
  tNominal: 10.31,
  fca: 1,
  tStructural: 6.35,
  designCode: "ASME B31.3 — 2024 Edition",
  pipeClass: 2,
  gaugeUncertainty: 0.1,
  metadataUnit: "mm",
  pressureUnit: "MPa",
  designPressure: 3.5,
  allowableStress: 138,
  e: 1,
  w: 1,
  y: 0.4,
  formula: "asme_b31_3_straight_pipe",
} as const;

const READING = {
  readingId: "r-1",
  location: "North header",
  cml: "CML-01",
  date: "2025-01-15T00:00:00Z",
  tActualMm: 6.5,
  tPressureMm: 4.2,
  tStructuralMm: 6.35,
  tRequiredMm: 6.35,
  crLtMmYr: 0.3,
  crStMmYr: 0.25,
  rawCrLtMmYr: 0.3,
  rawCrStMmYr: 0.25,
  crGoverningMmYr: 0.3,
  rlYears: 12.4,
  nextInspection: { date: "2030-01-15", intervalYears: 5 },
  flags: [] as string[],
  verdict: "accept" as const,
  citations: ["api574_10_5_1_4"],
};

const DIGEST = {
  total: 1,
  locations: 1,
  accept: 1,
  reCheck: 0,
  fail: 0,
  dateRange: { from: "2015-01-01", to: "2025-01-01" },
  units: { csvThickness: "mm", metadata: "mm" },
};

function indication(i: number) {
  return {
    id: `ind-${i}`,
    method: "MT",
    morphology: "linear",
    lengthMm: 1,
    widthMm: 0.5,
    count: 1,
    edgeSeparationMm: null,
    crackSuspect: false,
    verdict: "accept",
    detail: "ok",
    citationId: "asme_b31_3_344_3_2",
  };
}

function extraction(overrides: Record<string, unknown> = {}) {
  return {
    metadata: METADATA,
    notes: "note",
    indications: [],
    populationDigest: DIGEST,
    ...overrides,
  };
}

function narrative(overrides: Record<string, unknown> = {}, reading = READING) {
  return {
    kind: "cml",
    evaluatedAt: "2026-09-27T14:32:00Z",
    reading,
    metadata: METADATA,
    extraction: null,
    history: null,
    ...overrides,
  };
}

describe("ExtractionRequestSchema caps", () => {
  it("accepts a normal extraction request", () => {
    expect(ExtractionRequestSchema.safeParse(extraction()).success).toBe(true);
  });

  it("rejects notes over 4,000 characters", () => {
    expect(
      ExtractionRequestSchema.safeParse(extraction({ notes: "x".repeat(4001) })).success,
    ).toBe(false);
  });

  it("accepts exactly 4,000 characters and 50 indications", () => {
    expect(
      ExtractionRequestSchema.safeParse(
        extraction({
          notes: "x".repeat(4000),
          indications: Array.from({ length: 50 }, (_, i) => indication(i)),
        }),
      ).success,
    ).toBe(true);
  });

  it("rejects 51 indications", () => {
    expect(
      ExtractionRequestSchema.safeParse(
        extraction({ indications: Array.from({ length: 51 }, (_, i) => indication(i)) }),
      ).success,
    ).toBe(false);
  });
});

describe("NarrativeRequestSchema caps", () => {
  it("accepts a normal narrative request", () => {
    expect(NarrativeRequestSchema.safeParse(narrative()).success).toBe(true);
  });

  it("rejects an overlong reading id", () => {
    expect(
      NarrativeRequestSchema.safeParse(
        narrative({}, { ...READING, readingId: "x".repeat(201) }),
      ).success,
    ).toBe(false);
  });

  it("rejects more than 20 citations", () => {
    expect(
      NarrativeRequestSchema.safeParse(
        narrative({}, { ...READING, citations: Array.from({ length: 21 }, () => "api570_7_2") }),
      ).success,
    ).toBe(false);
  });

  it("rejects an overlong evaluatedAt", () => {
    expect(
      NarrativeRequestSchema.safeParse(narrative({ evaluatedAt: "x".repeat(101) })).success,
    ).toBe(false);
  });

  it("rejects overlong reading identifiers", () => {
    for (const patch of [
      { location: "x".repeat(301) },
      { cml: "x".repeat(101) },
      { date: "x".repeat(65) },
    ]) {
      expect(
        NarrativeRequestSchema.safeParse(narrative({}, { ...READING, ...patch })).success,
      ).toBe(false);
    }
  });

  it("rejects more than 10 flags and an overlong citation id", () => {
    expect(
      NarrativeRequestSchema.safeParse(
        narrative({}, { ...READING, flags: Array.from({ length: 11 }, () => "outlier") }),
      ).success,
    ).toBe(false);
    expect(
      NarrativeRequestSchema.safeParse(
        narrative({}, { ...READING, citations: ["x".repeat(101)] }),
      ).success,
    ).toBe(false);
  });

  it("rejects an overlong indication description", () => {
    const bad = { ...indication(0), description: "x".repeat(1001) };
    expect(
      ExtractionRequestSchema.safeParse(extraction({ indications: [bad] })).success,
    ).toBe(false);
  });
});
