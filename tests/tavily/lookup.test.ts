import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let lookup: typeof import("@/lib/tavily/lookup").tavilyCodeEditionLookup;

function success(title = "Code edition") {
  return new Response(JSON.stringify({
    results: [{ title, url: "https://example.com/edition" }],
  }));
}

beforeEach(async () => {
  vi.resetModules();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
  vi.stubEnv("TAVILY_API_KEY", "test-key");
  lookup = (await import("@/lib/tavily/lookup")).tavilyCodeEditionLookup;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Tavily query cache", () => {
  it("keeps different design queries separate when evaluation timestamps match", async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(success("ASME edition"))
      .mockResolvedValueOnce(success("API edition"));
    vi.stubGlobal("fetch", fetchSpy);
    const { GET } = await import("@/app/api/tavily/route");
    const request = (code: string) => new Request(
      `http://localhost/api/tavily?designCode=${encodeURIComponent(code)}&evaluatedAt=same-time`,
    );

    const first = await GET(request("ASME B31.3"));
    const second = await GET(request("API 570"));

    expect((await first.json()).results[0].title).toBe("ASME edition");
    expect((await second.json()).results[0].title).toBe("API edition");
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("reuses a normalized query across different evaluation timestamps", async () => {
    const fetchSpy = vi.fn().mockImplementation(async () => success());
    vi.stubGlobal("fetch", fetchSpy);
    const { GET } = await import("@/app/api/tavily/route");
    const request = (code: string, time: string) => new Request(
      `http://localhost/api/tavily?designCode=${encodeURIComponent(code)}&evaluatedAt=${time}`,
    );

    const first = await GET(request("ASME B31.3", "first-time"));
    const second = await GET(request(" asme   b31.3 ", "another-time"));

    expect((await first.json()).cached).toBe(false);
    expect((await second.json()).cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("expires a completed query after ten minutes", async () => {
    const fetchSpy = vi.fn().mockImplementation(async () => success());
    vi.stubGlobal("fetch", fetchSpy);
    await lookup("API 570");
    vi.advanceTimersByTime(10 * 60_000 - 1);
    expect((await lookup("API 570")).cached).toBe(true);
    vi.advanceTimersByTime(1);
    expect((await lookup("API 570")).cached).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("evicts the oldest result when a 129th distinct query completes", async () => {
    const fetchSpy = vi.fn().mockImplementation(async () => success());
    vi.stubGlobal("fetch", fetchSpy);
    for (let index = 0; index < 129; index++) await lookup(`code-${index}`);

    expect((await lookup("code-128")).cached).toBe(true);
    expect((await lookup("code-0")).cached).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(130);
  });

  it("coalesces concurrent queries and releases a failed request for retry", async () => {
    let rejectFetch!: (reason: Error) => void;
    const fetchSpy = vi.fn().mockImplementationOnce(() => new Promise<Response>((_resolve, reject) => {
      rejectFetch = reject;
    }));
    vi.stubGlobal("fetch", fetchSpy);
    const first = lookup("API 570");
    const second = lookup(" api   570 ");
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    rejectFetch(new Error("offline"));
    expect(await Promise.all([first, second])).toEqual([
      { results: null, cached: false },
      { results: null, cached: false },
    ]);
    expect(vi.getTimerCount()).toBe(0);

    fetchSpy.mockImplementation(async () => success());
    expect((await lookup("API 570")).cached).toBe(false);
    expect((await lookup("API 570")).cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps the deadline active while reading the response body", async () => {
    const fetchSpy = vi.fn().mockImplementation(async (_url: string, options: RequestInit) => {
      return new Response(new ReadableStream({
        start(controller) {
          options.signal!.addEventListener("abort", () => controller.error(new Error("aborted")), { once: true });
        },
      }));
    });
    vi.stubGlobal("fetch", fetchSpy);
    const result = lookup("API 570");
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toEqual({ results: null, cached: false });
    expect(vi.getTimerCount()).toBe(0);

    fetchSpy.mockImplementation(async () => success());
    expect((await lookup("API 570")).cached).toBe(false);
  });

  it("abandons a streaming HTTP error immediately and allows a fresh retry", async () => {
    let signal!: AbortSignal;
    const fetchSpy = vi.fn().mockImplementationOnce(async (_url: string, options: RequestInit) => {
      signal = options.signal!;
      return new Response(new ReadableStream(), { status: 503 });
    }).mockResolvedValueOnce(success());
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookup("API 570")).toEqual({ results: null, cached: false });
    expect(signal.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
    expect((await lookup("API 570")).results).toHaveLength(1);
  });

  it("retains only usable bounded source records in a shared query", async () => {
    const usable = { title: "Valid edition", url: "https://example.com/code" };
    const fetchSpy = vi.fn().mockResolvedValue(Response.json({ results: [
      { title: { text: "upstream shape change" }, url: usable.url },
      usable,
      { title: "Local file", url: "file:///fixture" },
    ] }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookup("API 570")).toEqual({ results: [usable], cached: false });
    expect(await lookup("api 570")).toEqual({ results: [usable], cached: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("does not cache oversize or empty source fields", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ results: [
      { title: "t".repeat(513), url: "https://example.com/code" },
      { title: "Long URL", url: "https://example.com/" + "x".repeat(2048) },
      { title: "     ", url: "https://example.com/code" },
    ] })));
    expect(await lookup("API 570")).toEqual({ results: null, cached: false });
  });

  it("retries malformed-only responses and reuses a legitimate empty result", async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(Response.json({ results: [{ title: "missing address" }] }))
      .mockResolvedValueOnce(Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookup("API 570")).toEqual({ results: null, cached: false });
    expect(await lookup("API 570")).toEqual({ results: null, cached: false });
    expect(await lookup("API 570")).toEqual({ results: null, cached: true });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("refuses an oversized streamed response without caching its sources", async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(Response.json({ results: [{ title: "A", url: "https://example.com/a" }], padding: "x".repeat(256 * 1024) }))
      .mockResolvedValueOnce(success());
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookup("API 570")).toEqual({ results: null, cached: false });
    expect((await lookup("API 570")).cached).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

