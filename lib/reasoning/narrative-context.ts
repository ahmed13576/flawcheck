import { criteria } from "@/lib/calc/criteria";
import { evaluateIndication } from "@/lib/calc/ptmt";
import { toMm } from "@/lib/calc/units";
import { verdictBand } from "@/lib/calc/verdicts";
import type { PtmIndicationResult, ReadingResult } from "@/lib/ingest/session";
import { narrativeQuantityConsistency } from "@/lib/reasoning/lints";
import type { ExtractionResult, MetadataSlice } from "@/lib/reasoning/schemas";
import { governingRateForDisplay } from "@/lib/report/content";

/** Campaign history slice sent by older and current reasoning clients. */
export interface NarrativeHistory {
  tInitialMm: number | null;
  tPreviousMm: number | null;
  dtLtYears: number | null;
  dtStYears: number | null;
}

type NarrativeContextInput =
  | { kind: "cml"; reading: ReadingResult; metadata: MetadataSlice; extraction: ExtractionResult | null }
  | { kind: "ptmt"; indication: PtmIndicationResult };

export interface NarrativeContext {
  payload: string;
  allowedCitationIds: string[];
}

const NO_QUANTITIES = new Set<number>();
const KNOWN_CITATIONS = new Set(criteria.citations.map(({ id }) => id));

export function isQualitativeNarrativeText(text: string): boolean {
  // The output lint permits some numeric standard designators. The prompt
  // carries the citation IDs separately and has no need for those designators.
  return !/\p{N}/u.test(text) && narrativeQuantityConsistency(text, NO_QUANTITIES, true);
}

/** Apply the same scope to new extractions and packs from older clients. */
export function qualitativeExtraction(pack: ExtractionResult): ExtractionResult {
  const service = pack.componentContext.serviceDescription;
  const summary = pack.ptmtNotesSummary;
  const points = summary?.points.filter(isQualitativeNarrativeText);
  return {
    componentContext: {
      serviceDescription: isQualitativeNarrativeText(service) ? service : "Service not specified",
    },
    notableFacts: pack.notableFacts.filter(isQualitativeNarrativeText),
    ptmtNotesSummary: summary && points?.length ? { relevant: summary.relevant, points } : null,
    cautions: pack.cautions.filter(isQualitativeNarrativeText),
  };
}

/** Supply the draft with classifications and context it can safely discuss. */
export function buildNarrativeContext(input: NarrativeContextInput): NarrativeContext {
  if (input.kind === "ptmt") {
    const { method, crackSuspect, verdict, citationId } = input.indication;
    const assessment = evaluateIndication(input.indication);
    return {
      payload: JSON.stringify({
        indication: {
          method,
          crack_suspect: crackSuspect,
          assessment_basis: assessment.verdict === verdict ? assessment.qualitativeBasis : undefined,
        },
      }),
      allowedCitationIds: assessment.citationId === citationId ? [citationId] : [],
    };
  }

  const { reading, metadata } = input;
  const extraction = input.extraction && qualitativeExtraction(input.extraction);
  const uncertainty = toMm(metadata.gaugeUncertainty, metadata.metadataUnit);
  const band = verdictBand(reading.tActualMm, reading.tRequiredMm, uncertainty);
  const requirements = [
    ...(reading.tRequiredMm === reading.tPressureMm ? ["pressure design thickness"] : []),
    ...(reading.tRequiredMm === reading.tStructuralMm ? ["structural minimum thickness"] : []),
  ];

  return {
    payload: JSON.stringify({
      reading: {
        governing_requirements: requirements,
        thickness_band: band,
        validated_corrosion_history: governingRateForDisplay(reading.crGoverningMmYr) !== null,
        remaining_life_available: reading.rlYears !== null,
        inspection_interval_available: reading.nextInspection !== null,
        quality_flags: reading.flags,
      },
      evaluation_context: extraction ? {
        service_description: extraction.componentContext.serviceDescription,
        notable_facts: extraction.notableFacts,
        surface_inspection_notes: extraction.ptmtNotesSummary?.points,
        cautions: extraction.cautions,
      } : undefined,
    }),
    allowedCitationIds: reading.citations.filter((id) => KNOWN_CITATIONS.has(id)),
  };
}
