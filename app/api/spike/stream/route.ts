import { SPIKE_BODY_MAX_BYTES, bodyErrorResponse, readJsonBody } from "@/lib/api/request-body";

export const runtime = "nodejs";

/** Retained reference URL, retired paid generation. No provider client is
 * imported or reachable in any configuration. Keep the original body bound. */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await readJsonBody(req, SPIKE_BODY_MAX_BYTES);
  } catch (error) {
    return bodyErrorResponse(error);
  }
  const prompt = (body as { prompt?: unknown } | null)?.prompt;
  if (typeof prompt !== "string" || prompt.trim().length === 0) {
    return Response.json({ error: "prompt must be a non-empty string" }, { status: 400 });
  }
  return Response.json(
    { error: "Reference generation is retired. Use the inspection workspace." },
    { status: 410, headers: { "Cache-Control": "no-store" } },
  );
}
