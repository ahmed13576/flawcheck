import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/capabilities/route";

const KEYS = [
  "FLAWCHECK_DISABLE_LLM",
  "NEBIUS_API_KEY",
  "NEBIUS_MODEL_REASONING",
  "NEBIUS_MODEL_EXTRACTION",
  "TAVILY_API_KEY",
] as const;

const saved = new Map<string, string | undefined>();

beforeEach(() => {
  for (const key of KEYS) saved.set(key, process.env[key]);
});

afterEach(() => {
  for (const key of KEYS) {
    const value = saved.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

async function read() {
  const res = await GET();
  expect(res.status).toBe(200);
  return (await res.json()) as {
    llmMode: "live" | "fallback";
    reasoningModel: string;
    extractionModel: string;
    tavilyEnabled: boolean;
  };
}

describe("GET /api/capabilities", () => {
  it("reports live mode when the key and both model IDs are configured", async () => {
    delete process.env.FLAWCHECK_DISABLE_LLM;
    process.env.NEBIUS_API_KEY = "test-key";
    process.env.NEBIUS_MODEL_REASONING = "vendor/reasoning";
    process.env.NEBIUS_MODEL_EXTRACTION = "vendor/extraction";
    process.env.TAVILY_API_KEY = "test-tavily";

    const body = await read();
    expect(body).toEqual({
      llmMode: "live",
      reasoningModel: "vendor/reasoning",
      extractionModel: "vendor/extraction",
      tavilyEnabled: true,
    });
  });

  it("reports deterministic fallback when a model ID is missing", async () => {
    delete process.env.FLAWCHECK_DISABLE_LLM;
    process.env.NEBIUS_API_KEY = "test-key";
    process.env.NEBIUS_MODEL_REASONING = "vendor/reasoning";
    delete process.env.NEBIUS_MODEL_EXTRACTION;
    delete process.env.TAVILY_API_KEY;

    const body = await read();
    expect(body.llmMode).toBe("fallback");
    expect(body.extractionModel).toBe("Not configured");
    expect(body.tavilyEnabled).toBe(false);
  });

  it("reports fallback when the kill switch is set", async () => {
    process.env.FLAWCHECK_DISABLE_LLM = "1";
    process.env.NEBIUS_API_KEY = "test-key";
    process.env.NEBIUS_MODEL_REASONING = "vendor/reasoning";
    process.env.NEBIUS_MODEL_EXTRACTION = "vendor/extraction";

    expect((await read()).llmMode).toBe("fallback");
  });

  it("never returns the API key or the Tavily key", async () => {
    delete process.env.FLAWCHECK_DISABLE_LLM;
    process.env.NEBIUS_API_KEY = "super-secret-nebius-key";
    process.env.NEBIUS_MODEL_REASONING = "vendor/reasoning";
    process.env.NEBIUS_MODEL_EXTRACTION = "vendor/extraction";
    process.env.TAVILY_API_KEY = "super-secret-tavily-key";

    const res = await GET();
    const text = await res.text();
    expect(text).not.toContain("super-secret-nebius-key");
    expect(text).not.toContain("super-secret-tavily-key");
  });
});
