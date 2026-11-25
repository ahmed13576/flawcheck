import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/spike/stream/route";
import { SPIKE_BODY_MAX_BYTES } from "@/lib/api/request-body";

const upstream = vi.hoisted(() => vi.fn(async () => ({ async *[Symbol.asyncIterator]() {} })));
vi.mock("@/lib/llm/client", () => ({ getClient: () => ({ chat: { completions: { create: upstream } } }) }));
vi.mock("@/lib/llm/config", () => ({ getReasoningModel: () => "synthetic-model" }));
afterEach(() => { vi.unstubAllEnvs(); upstream.mockClear(); });

describe("retired reference generation", () => {
  it.each(["0", "1", ""])("never calls the provider with disable control %s", async (disabled) => {
    vi.stubEnv("FLAWCHECK_DISABLE_LLM", disabled);
    vi.stubEnv("NEBIUS_API_KEY", "synthetic-not-a-credential");
    const response = await POST(new Request("http://localhost/api/spike/stream", { method: "POST", body: JSON.stringify({ prompt: "Synthetic test only" }) }));
    expect(response.status).toBe(410);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("stays unavailable with missing configuration", async () => {
    vi.stubEnv("NEBIUS_API_KEY", "");
    const response = await POST(new Request("http://localhost/api/spike/stream", { method: "POST", body: JSON.stringify({ prompt: "Synthetic test only" }) }));
    expect(response.status).toBe(410);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("retains invalid and oversized request rejection without upstream calls", async () => {
    const invalid = await POST(new Request("http://localhost/api/spike/stream", { method: "POST", body: "{" }));
    expect(invalid.status).toBe(400);
    const oversized = await POST(new Request("http://localhost/api/spike/stream", { method: "POST", body: JSON.stringify({ prompt: "x".repeat(SPIKE_BODY_MAX_BYTES + 1) }) }));
    expect(oversized.status).toBe(413);
    expect(upstream).not.toHaveBeenCalled();
  });
});
