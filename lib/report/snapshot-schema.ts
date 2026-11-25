/**
 * Report snapshot schema — 04-02 Task 1 (WR-10 closure): the complete Zod
 * contract for the PDF POST body. The Phase 3 parseSnapshot only shallow-
 * checked summary and blindly cast metadata/readings; THIS schema validates
 * every field at the server boundary. Strict objects (unknown keys reject —
 * ASVS V5) and finite refinements on every number (NaN/Infinity payloads
 * reject). Mirrors lib/report/session-snapshot.ts + lib/ingest/session.ts
 * field-for-field. Pure boundary module: imports nothing from components/.
 */
import { z } from "zod";
import {
  ALL_READING_FLAGS,
  MAX_NOTES_LENGTH,
  MAX_POINT_ID_LENGTH,
  MAX_PTMT_INDICATIONS,
  MAX_READING_ID_LENGTH,
} from "@/lib/ingest/session";
import { MAX_ROWS } from "@/lib/ingest/validate";

const finite = z.number().refine((n) => Number.isFinite(n), "must be finite");

const UnitSchema = z.enum(["mm", "in", "mils"]);

export const UnitsSchema = z
  .object({
    csvThickness: UnitSchema,
    metadata: UnitSchema,
  })
  .strict();

export const ReportSignOffSchema = z
  .object({
    name: z.string().min(1).max(200),
    certification: z.string().min(1).max(200),
    date: z.string().min(1).max(64),
    signature: z.string().min(1).max(200),
  })
  .strict();

export const ReportMetadataSchema = z
  .object({
    od: finite,
    tNominal: finite,
    fca: finite,
    tStructural: finite,
    designCode: z.literal("ASME B31.3 — 2024 Edition"),
    pipeClass: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    gaugeUncertainty: finite,
    pressureUnit: z.enum(["MPa", "psi"]),
    designPressure: finite,
    allowableStress: finite,
    e: finite,
    w: finite,
    y: finite,
    formula: z.enum(["asme_b31_3_straight_pipe", "barlow_in_service"]),
  })
  .strict();

export const ReadingFlagSchema = z.enum(ALL_READING_FLAGS);

const VerdictSchema = z.enum(["accept", "re_check", "reject"]);

const OutlierSchema = z
  .object({
    z: finite,
    median: finite,
    mad: finite,
  })
  .strict();

const NextInspectionSchema = z
  .object({
    date: z.string().min(1).max(64),
    intervalYears: finite,
  })
  .strict();

export const ReadingResultSchema = z
  .object({
    readingId: z.string().min(1).max(MAX_READING_ID_LENGTH),
    location: z.string().min(1).max(300),
    cml: z.string().min(1).max(MAX_POINT_ID_LENGTH).optional(),
    date: z.string().min(1).max(64),
    tActualMm: finite,
    tPressureMm: finite,
    tStructuralMm: finite,
    tRequiredMm: finite,
    crLtMmYr: finite.nullable(),
    crStMmYr: finite.nullable(),
    rawCrLtMmYr: finite.nullable(),
    rawCrStMmYr: finite.nullable(),
    crGoverningMmYr: finite.nullable(),
    rlYears: finite.nullable(),
    nextInspection: NextInspectionSchema.nullable(),
    flags: z.array(ReadingFlagSchema).max(10),
    outlier: OutlierSchema.optional(),
    verdict: VerdictSchema,
    citations: z.array(z.string().min(1).max(100)).max(20),
  })
  .strict();

export const PtmIndicationResultSchema = z
  .object({
    id: z.string().min(1).max(100),
    method: z.enum(["PT", "MT"]),
    morphology: z.enum(["linear", "rounded"]),
    lengthMm: finite,
    widthMm: finite,
    count: finite,
    edgeSeparationMm: finite.nullable(),
    crackSuspect: z.boolean(),
    description: z.string().max(1000).optional(),
    verdict: VerdictSchema,
    detail: z.string().min(1).max(1000),
    citationId: z.string().min(1).max(100),
  })
  .strict();

export const ReportSummarySchema = z
  .object({
    total: finite,
    locations: finite,
    accept: finite,
    reCheck: finite,
    fail: finite,
  })
  .strict();

export const ReportSnapshotSchema = z
  .object({
    evaluatedAt: z.string().min(1).max(100),
    sourceName: z.string().min(1).max(300),
    units: UnitsSchema,
    metadata: ReportMetadataSchema,
    summary: ReportSummarySchema,
    // Mirrors the ingest row cap: any register the app accepts must be
    // reportable, or the two limits would contradict each other.
    readings: z.array(ReadingResultSchema).max(MAX_ROWS),
    indications: z.array(PtmIndicationResultSchema).max(MAX_PTMT_INDICATIONS),
    notes: z.string().max(MAX_NOTES_LENGTH),
    frozenFullBenchmark: z.literal(true).optional(),
    signOff: ReportSignOffSchema.nullable().optional(),
  })
  .strict();

export const AuditStepSchema = z
  .object({
    step: z.enum(["extraction", "narrative"]),
    model: z.string().min(1).max(200).nullable(),
    promptTokens: z.number().int().nullable(),
    completionTokens: z.number().int().nullable(),
    latencyMs: z.number().int().nullable(),
  })
  .strict();

export const ReportAuditSchema = z
  .object({
    evaluatedAt: z.string().min(1).max(100),
    inputHash: z.string().min(1).max(128),
    steps: z.tuple([AuditStepSchema, AuditStepSchema]), // exactly [extraction, narrative]
  })
  .strict();

export const ReportPdfRequestSchema = z
  .object({
    snapshot: ReportSnapshotSchema,
    audit: ReportAuditSchema.nullable().optional(),
  })
  .strict();

export type ReportPdfRequest = z.infer<typeof ReportPdfRequestSchema>;
