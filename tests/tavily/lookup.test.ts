import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let lookup: typeof import("@/lib/tavily/lookup").tavilyCodeEditionLookup;

const asme = "https://www.asme.org/codes-standards/find-codes-standards/b31-3-process-piping";
const api = "https://www.api.org/standards/570";

function success(title = "Code edition") {
  return new Response(JSON.stringify({
    results: [{ title, url: title.startsWith("ASME") ? asme : api }],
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

    expect((await first.json()).results[0].url).toBe(asme);
    expect((await second.json()).results[0].url).toBe(api);
    expect(fetchSpy.mock.calls.map(([, init]) => JSON.parse(init.body).include_domains)).toEqual([["asme.org"], ["api.org"]]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("reuses a normalized query across different evaluation timestamps", async () => {
    const fetchSpy = vi.fn().mockImplementation(async () => success("ASME edition"));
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
    for (let index = 0; index < 129; index++) await lookup(`API 570-${1900 + index}`);

    expect((await lookup("API 570-2028")).cached).toBe(true);
    expect((await lookup("API 570-1900")).cached).toBe(false);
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
    const usable = { title: "API 570 · www.api.org", url: api };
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
      { title: "t".repeat(513), url: api },
      { title: "Long URL", url: api + "x".repeat(2048) },
      { title: "     ", url: api },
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
      .mockResolvedValueOnce(Response.json({ results: [{ title: "A", url: api }], padding: "x".repeat(256 * 1024) }))
      .mockResolvedValueOnce(success());
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookup("API 570")).toEqual({ results: null, cached: false });
    expect((await lookup("API 570")).cached).toBe(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});


describe("publisher restrictions", () => {
  it.each([
    ["ASME B31.3 — 2024 Edition", "https://www.asme.org/codes-standards/errata/b31-3-2018-errata.pdf"],
    ["API 570-2024", "https://www.api.org/publications/api-570-2018.pdf"],
  ])("rejects conflicting file years for %s even if the search title claims a match", async (code, old) => {
    const current = old.replace("2018", "2024");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({
      results: [old, current].map(url => ({ title: "2024 edition", url })),
    })));
    expect((await lookup(code)).results?.map(source => source.url)).toEqual([current]);
  });

  it.each(["ASME B31.31", "ASME B31.3 unrelated search", "API 5700", "API 574 / API 570", "unknown"])("does not send unsupported input %s", async code => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookup(code)).toEqual({ results: null, cached: false });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects misleading domains and paths even with a plausible title, and retries", async () => {
    const urls = [
      "https://reddit.com/r/asme", "https://asme.org/", "https://www.asme.org/news/process-piping",
      "https://asme.org/redirect?to=" + asme, api, asme.replace("b31-3", "b31-31"),
      ...["http://asme.org", "https://notasme.org", "https://asme.org.evil.com", "https://blog.asme.org",
        "https://asme.org@evil.com", "https://evil.com@asme.org", "https://asme.org:444", "https://asme.org."].map(origin =>
        asme.replace("https://www.asme.org", origin)),
    ];
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(Response.json({ results: urls.map(url => ({ title: "ASME B31.3 errata", url })) }))
      .mockResolvedValueOnce(Response.json({ results: [asme + "?utm_campaign=a#test", asme.replace("www.", ""), asme + "/"]
        .map(url => ({ title: "Verified edition 2099", url })) }));
    vi.stubGlobal("fetch", fetchSpy);
    const code = "ASME B31.3 — 2024 Edition";
    expect(await lookup(code)).toEqual({ results: null, cached: false });
    expect(await lookup(code)).toEqual({ results: [{ title: "ASME B31.3 · www.asme.org", url: asme }], cached: false });
    expect((await lookup(code)).cached).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("keeps API publications tied to the selected code and caps unique results", async () => {
    const urls = [api, api + "4", "https://api.org/standards/5740", "https://api.org/news/574",
      "https://api.org/standards/574", ...[1, 2, 3, 4].map(n => "https://api.org/publications/api-rp-574-errata-202" + n + ".pdf")];
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ results: urls.map(url => ({ title: "API 574", url })) })));
    expect((await lookup("API 574")).results?.map(source => source.url)).toEqual(urls.slice(4, 7));
  });
});
