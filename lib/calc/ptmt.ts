/**
 * PT/MT surface-indication triage per ASME B31.3 — every threshold loads from
 * lib/criteria/ptmt-criteria.json (relevance_threshold_mm, morphology
 * definitions, limits, cluster rule) and clause ids from its clauses map
 * keyed by method (MT -> asme_b31_3_344_3_2, PT -> asme_b31_3_344_4_2).
 *
 * Locked semantics:
 * - relevance: any dimension strictly > the loaded relevance threshold
 *   (P4: a max dimension exactly at the threshold is non-relevant)
 * - linear: length strictly > 3 * width (P7a: L == 3W is rounded)
 * - aligned cluster: count >= count_threshold AND separation <= max
 *   (strict <= — separation at the loaded maximum IS a cluster; null
 *   separation with count 1 can never cluster)
 * - oversized rounded: max dimension strictly > the loaded rounded limit
 * - crack-suspect non-relevant maps to re_check — the only inferred mapping,
 *   declared by the UI-SPEC (the criteria config has no amber band)
 *
 * Detail strings follow the UI-SPEC PT/MT chip detail lines; the numeric
 * values inside them render from the loaded criteria, never literals.
 */
import type { PtmIndication, Verdict } from "../ingest/session";
import { criteria } from "./criteria";

export interface IndicationResult {
  verdict: Verdict;
  detail: string;
  qualitativeBasis: string;
  citationId: string;
}

function citationForMethod(method: PtmIndication["method"]): string {
  return method === "MT" ? "asme_b31_3_344_3_2" : "asme_b31_3_344_4_2";
}

function isRelevant(indication: PtmIndication): boolean {
  return Math.max(indication.lengthMm, indication.widthMm) > criteria.ptmt.relevance_threshold_mm;
}

export function indicationMorphology(
  indication: Pick<PtmIndication, "lengthMm" | "widthMm">,
): PtmIndication["morphology"] {
  return indication.lengthMm > 3 * indication.widthMm ? "linear" : "rounded";
}

export function requiresIndicationSpacing(indication: PtmIndication): boolean {
  return isRelevant(indication) && indicationMorphology(indication) === "rounded" &&
    indication.count >= criteria.ptmt.limits.aligned_rounded_cluster.count_threshold;
}

export function indicationProblem(indication: PtmIndication): string | null {
  if (![indication.lengthMm, indication.widthMm].every((dimension) => Number.isFinite(dimension) && dimension > 0)) {
    return "Enter a positive length and width or remove this indication.";
  }
  if (!Number.isInteger(indication.count) || indication.count < 1) return "Enter a positive whole-number count.";
  if (requiresIndicationSpacing(indication) && (indication.edgeSeparationMm === null || !Number.isFinite(indication.edgeSeparationMm) || indication.edgeSeparationMm < 0)) {
    return "Enter edge separation to check this rounded group against the cluster rule.";
  }
  return null;
}

export function evaluateIndication(ind: PtmIndication): IndicationResult {
  const c = criteria.ptmt;
  const citationId = citationForMethod(ind.method);
  const maxDim = Math.max(ind.lengthMm, ind.widthMm);

  if (!isRelevant(ind)) {
    if (ind.crackSuspect) {
      return {
        verdict: "re_check",
        detail: "Verify crack-suspect indication with Level 2/3 inspector.",
        qualitativeBasis: "The indication meets the non-relevance criterion, but suspected cracking requires review by a qualified inspector.",
        citationId,
      };
    }
    return {
      verdict: "accept",
      detail: `Non-relevant per relevance threshold (${c.relevance_threshold_mm} mm).`,
      qualitativeBasis: "The indication meets the non-relevance criterion.",
      citationId,
    };
  }

  if (indicationMorphology(ind) === "linear") {
    return {
      verdict: "reject",
      detail:
        "Relevant linear indications are rejected — escalate to Level 2/3 inspector evaluation.",
      qualitativeBasis: "The indication is relevant and fails the linear-indication rule. Refer it to a qualified inspector.",
      citationId,
    };
  }

  const cluster = c.limits.aligned_rounded_cluster;
  const isCluster =
    ind.count >= cluster.count_threshold &&
    (ind.edgeSeparationMm ?? Number.POSITIVE_INFINITY) <=
      cluster.max_separation_edge_to_edge_mm;
  if (isCluster) {
    return {
      verdict: "reject",
      detail: `Aligned rounded cluster: ${ind.count} indications within ${cluster.max_separation_edge_to_edge_mm} mm separation.`,
      qualitativeBasis: "The rounded indications fail the aligned-cluster rule.",
      citationId,
    };
  }

  if (maxDim > c.limits.max_rounded_dimension_mm) {
    // strict > (P2/P3 boundary: exactly 5.0 is acceptable)
    return {
      verdict: "reject",
      detail: `Rounded indication exceeds ${c.limits.max_rounded_dimension_mm.toFixed(1)} mm limit.`,
      qualitativeBasis: "The relevant rounded indication exceeds the size limit.",
      citationId,
    };
  }

  return {
    verdict: "accept",
    detail: "Relevant rounded within limit.",
    qualitativeBasis: "The relevant rounded indication is within the applicable limits.",
    citationId,
  };
}
