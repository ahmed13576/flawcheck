/**
 * POST /api/report/pdf — 04-02 Task 2: validate the full snapshot with the
 * WR-10 strict schema (no casts), gate on the complete four-field sign-off,
 * and render a genuine selectable-text PDF via @react-pdf/renderer.
 *
 * 413 for an oversized body (enforced while streaming, before buffering the
 * whole payload); 400 for malformed JSON or schema violations (including an
 * absent snapshot and incomplete sign-off); 422 for characters outside the
 * bundled PDF font coverage, with browser printing offered as an alternative.
 * Never a 500 for bad input. The only
 * 500 path is an unexpected render failure. (UI-50)
 */
import { renderToBuffer } from "@react-pdf/renderer";
import { buildPdfDocument } from "@/components/report/pdf-document";
import { isSignOffComplete } from "@/lib/report/session-snapshot";
import { ReportPdfRequestSchema } from "@/lib/report/snapshot-schema";
import { sha256HexFromCanonicalCsv, snapshotToCanonicalCsv } from "@/lib/report/canonical-csv";
import { assertReportPdfGlyphCoverage, UnsupportedPdfCharactersError } from "@/lib/report/pdf-fonts";
import { PDF_UNSUPPORTED_CHARACTERS_CODE, PDF_UNSUPPORTED_CHARACTERS_MESSAGE } from "@/lib/report/pdf-export-error";

import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/api/rate-limit";
import {
  REPORT_BODY_MAX_BYTES,
  bodyErrorResponse,
  readJsonBody,
} from "@/lib/api/request-body";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function errorJson(message: string, status: number): Response {
  return Response.json({ error: message }, { status });
}

export async function POST(req: Request) {
  const rl = checkRateLimit(clientIp(req));
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSeconds);
  let body: unknown;
  try {
    body = await readJsonBody(req, REPORT_BODY_MAX_BYTES);
  } catch (e) {
    return bodyErrorResponse(e);
  }

  const parsed = ReportPdfRequestSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const path = first?.path?.length ? first.path.join(".") : "(root)";
    return errorJson(`invalid report payload: ${path}: ${first?.message ?? "unknown issue"}`, 400);
  }

  const { snapshot, audit } = parsed.data;
  if (!isSignOffComplete(snapshot.signOff)) {
    return errorJson(
      "report requires a complete inspector sign-off (name, certification, date, signature)",
      400,
    );
  }

  try {
    await assertReportPdfGlyphCoverage(snapshot, audit);
    const canonicalCsv = snapshotToCanonicalCsv(snapshot);
    const serverSeal = sha256HexFromCanonicalCsv(canonicalCsv);
    const sealedAudit = { ...(audit ?? { evaluatedAt: snapshot.evaluatedAt, steps: [
      { step: "extraction" as const, model: null, promptTokens: null, completionTokens: null, latencyMs: null },
      { step: "narrative" as const, model: null, promptTokens: null, completionTokens: null, latencyMs: null },
    ] as const }), inputHash: serverSeal };
    const buffer = await renderToBuffer(buildPdfDocument(snapshot, sealedAudit));
    const sourceSafe = snapshot.sourceName.replace(/[^a-zA-Z0-9._-]/g, "_");
    return new Response(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="flawcheck-report-${dateOnly(snapshot.evaluatedAt)}-${sourceSafe}.pdf"`,
      },
    });
  } catch (e) {
    if (e instanceof UnsupportedPdfCharactersError) {
      return Response.json({ code: PDF_UNSUPPORTED_CHARACTERS_CODE, error: PDF_UNSUPPORTED_CHARACTERS_MESSAGE }, { status: 422 });
    }
    console.error("[api/report/pdf] render failure:", e instanceof Error ? e.message : String(e));
    return errorJson("PDF render failed", 500);
  }
}

function dateOnly(iso: string): string {
  return iso.slice(0, 10);
}
