import { isLlmDisabled, isPlaceholderEnv } from "@/lib/reasoning/schemas";

export const dynamic = "force-dynamic";

/**
 * Non-secret runtime summary for the Folio control panel. Never returns the
 * API key or any credential; model IDs are configuration labels, not secrets.
 * A missing or incomplete routing config reports deterministic fallback
 * instead of surfacing a provider error.
 */
function configuredLabel(name: string): string {
  const value = process.env[name];
  return isPlaceholderEnv(value) ? "Not configured" : value!.trim();
}

export async function GET() {
  try {
    return Response.json({
      llmMode: isLlmDisabled() ? "fallback" : "live",
      reasoningModel: configuredLabel("NEBIUS_MODEL_REASONING"),
      extractionModel: configuredLabel("NEBIUS_MODEL_EXTRACTION"),
      tavilyEnabled: !isPlaceholderEnv(process.env.TAVILY_API_KEY),
    });
  } catch {
    return Response.json({
      llmMode: "fallback",
      reasoningModel: "Not configured",
      extractionModel: "Not configured",
      tavilyEnabled: false,
    });
  }
}
