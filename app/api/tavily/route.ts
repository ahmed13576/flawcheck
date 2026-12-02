/**
 * GET /api/tavily — 05-01 (PLAT-03): post-acceptance code-edition/errata
 * lookup for the /report screen. Normalized design queries share a bounded
 * ten-minute cache and concurrent request. The three-second deadline includes
 * the response body; missing keys and failures degrade to results:null.
 * evaluatedAt remains a validated compatibility parameter.
 * Results link out to sources; code text is never re-served.
 */
import { tavilyCodeEditionLookup } from "@/lib/tavily/lookup";
import { checkRateLimit, clientIp, rateLimitedResponse } from "@/lib/api/rate-limit";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const rl = checkRateLimit(clientIp(req));
  if (!rl.allowed) return rateLimitedResponse(rl.retryAfterSeconds);

  const url = new URL(req.url);
  const designCode = (url.searchParams.get("designCode") ?? "").trim();
  const evaluatedAt = (url.searchParams.get("evaluatedAt") ?? "").trim();
  if (
    designCode.length === 0 ||
    designCode.length > 64 ||
    evaluatedAt.length === 0 ||
    evaluatedAt.length > 40
  ) {
    return Response.json(
      { error: "designCode and evaluatedAt are required" },
      { status: 400 },
    );
  }

  const result = await tavilyCodeEditionLookup(designCode);
  return Response.json(result);
}

