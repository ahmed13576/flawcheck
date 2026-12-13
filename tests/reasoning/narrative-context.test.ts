import { describe, expect, it } from "vitest";
import type { PtmIndicationResult, ReadingResult } from "@/lib/ingest/session";
import { buildNarrativeContext } from "@/lib/reasoning/narrative-context";
import { buildExtractionUserPrompt, buildNarrativeUserPrompt, EXTRACTION_SCHEMA_HINT } from "@/lib/reasoning/prompts";
import { ExtractionResultSchema, type MetadataSlice } from "@/lib/reasoning/schemas";

const reading: ReadingResult = {
  readingId: "READING-3",
  location: "Synthetic / A1",
  date: "2025-01-01",
  tActualMm: 20,
  tPressureMm: 0.04,
  tStructuralMm: 2,
  tRequiredMm: 2,
  crLtMmYr: 0.667,
  crStMmYr: 0.998,
  rawCrLtMmYr: 0.667,
  rawCrStMmYr: 0.998,
  crGoverningMmYr: 0.998,
  rlYears: 18,
  nextInspection: { date: "2034-01-08", intervalYears: 9 },
  flags: [],
  verdict: "accept",
  citations: ["asme_b31_3_304_1_2", "api574_10_5_1_4", "api570_7_2", "api570_6_3_3_halflife"],
};

const metadata: MetadataSlice = {
  od: 219.1,
  tNominal: 25,
  fca: 0,
  tStructural: 2,
  designCode: "ASME B31.3 — 2024 Edition",
  pipeClass: 2,
  gaugeUncertainty: 0.1,
  metadataUnit: "mm",
  pressureUnit: "MPa",
  designPressure: 0.05,
  allowableStress: 138,
  e: 1,
  w: 1,
  y: 0.4,
  formula: "asme_b31_3_straight_pipe",
};

describe("qualitative narrative context", () => {
  it("supplies classifications and relevant citation tokens without exposing engineering quantities", () => {
    const withUnknownCitation = { ...reading, citations: [...reading.citations, "not_registered"] };
    const context = buildNarrativeContext({ kind: "cml", reading: withUnknownCitation, metadata, extraction: null });
    expect(JSON.parse(context.payload)).toEqual({ reading: {
      governing_requirements: ["structural minimum thickness"],
      thickness_band: "accept",
      validated_corrosion_history: true,
      remaining_life_available: true,
      inspection_interval_available: true,
      quality_flags: [],
    } });
    expect(context.allowedCitationIds).toEqual(reading.citations);
    const prompt = buildNarrativeUserPrompt(context, "ACCEPT");
    expect(prompt).toContain("[[cite:api574_10_5_1_4]]");
    expect(prompt).toContain("[[cite:api570_6_3_3_halflife]]");
    expect(prompt).not.toContain("Half Remaining Life Rule");
    expect(prompt.replace(/\[\[cite:[a-z0-9_]+\]\]/g, "")).not.toMatch(/\p{N}/u);
    expect(prompt).toMatch(/\nVerdict: ACCEPT\.$/);
  });

  it("uses the engine uncertainty band in canonical units, independently of the final verdict", () => {
    const flaggedReading: ReadingResult = { ...reading, tActualMm: 4, verdict: "re_check", flags: ["outlier"] };
    const metric = buildNarrativeContext({ kind: "cml", reading: flaggedReading, metadata, extraction: null });
    const imperial = buildNarrativeContext({ kind: "cml", reading: flaggedReading, metadata: { ...metadata, metadataUnit: "in" }, extraction: null });
    expect(JSON.parse(metric.payload).reading).toMatchObject({ thickness_band: "accept", quality_flags: ["outlier"] });
    expect(JSON.parse(imperial.payload).reading.thickness_band).toBe("re_check");
  });

  it("does not present the missing-history sentinel as a validated corrosion rate", () => {
    const missingHistory = { ...reading, crGoverningMmYr: 0, rlYears: null, nextInspection: null };
    const context = buildNarrativeContext({ kind: "cml", reading: missingHistory, metadata, extraction: null });
    expect(JSON.parse(context.payload).reading).toMatchObject({
      validated_corrosion_history: false,
      remaining_life_available: false,
      inspection_interval_available: false,
    });
  });

  it("retains qualitative context and omits extracted quantities and identifiers", () => {
    const context = buildNarrativeContext({ kind: "cml", reading, metadata, extraction: {
      componentContext: { serviceDescription: "Cooling water line" },
      notableFacts: ["Coating intact", "Line A1", "Most inspected locations met acceptance criteria"],
      ptmtNotesSummary: { relevant: true, points: ["Surface cleaned", "Two indications"] },
      cautions: ["No service-change record", "Watch for 12 mm wall loss"],
    } });
    expect(JSON.parse(context.payload).evaluation_context).toEqual({
      service_description: "Cooling water line",
      notable_facts: ["Coating intact"],
      surface_inspection_notes: ["Surface cleaned"],
      cautions: ["No service-change record"],
    });
  });

  it("distinguishes aligned-cluster and size-limit failures without forwarding dimensions or counts", () => {
    const indication: PtmIndicationResult = {
      id: "IND-7", method: "MT", morphology: "rounded", lengthMm: 2.1, widthMm: 2,
      count: 4, edgeSeparationMm: 1.5, crackSuspect: false, verdict: "reject",
      detail: "Aligned rounded cluster: 4 indications within 1.5 mm separation.",
      citationId: "asme_b31_3_344_3_2",
    };
    const context = buildNarrativeContext({ kind: "ptmt", indication });
    expect(JSON.parse(context.payload).indication).toMatchObject({
      method: "MT", crack_suspect: false,
      assessment_basis: "The rounded indications fail the aligned-cluster rule.",
    });
    const oversized = buildNarrativeContext({ kind: "ptmt", indication: { ...indication, lengthMm: 6, count: 1 } });
    expect(JSON.parse(oversized.payload).indication.assessment_basis).toBe("The relevant rounded indication exceeds the size limit.");
    expect(context.payload).not.toMatch(/\p{N}/u);
    expect(oversized.payload).not.toMatch(/\p{N}/u);
    expect(context.allowedCitationIds).toEqual([indication.citationId]);
    const wrongMethodCitation = { ...indication, citationId: "asme_b31_3_344_4_2" };
    expect(buildNarrativeContext({ kind: "ptmt", indication: wrongMethodCitation }).allowedCitationIds).toEqual([]);
  });
});

describe("extraction schema hint", () => {
  it.each([["in", 1], ["mils", 1000]] as const)("converts %s dimensions to the declared prompt units", (metadataUnit, value) => {
    const prompt = buildExtractionUserPrompt({
      ...metadata, metadataUnit, od: value, tNominal: value, fca: value, tStructural: value, gaugeUncertainty: value,
    }, "", []);
    for (const key of ["od_mm", "t_nominal_mm", "fca_mm", "t_structural_min_mm", "gauge_uncertainty_mm"]) {
      expect(prompt).toContain(`"${key}": 25.4`);
    }
  });

  it("mentions all top-level and nested extraction fields", () => {
    const schema = ExtractionResultSchema.shape;
    const shapes = [schema, schema.componentContext.shape, schema.ptmtNotesSummary.unwrap().shape];
    for (const shape of shapes) {
      for (const key of Object.keys(shape)) expect(EXTRACTION_SCHEMA_HINT).toContain(key);
    }
  });
});
