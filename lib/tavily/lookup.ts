/**
 * Tavily post-acceptance code-edition lookup — 05-01 (PLAT-03).
 * Normalized queries share a bounded ten-minute cache and an in-flight request.
 * The three-second deadline includes reading the response body. Missing keys
 * and upstream failures degrade to null without blocking acceptance.
 * Results link out to sources; code text is never re-served.
 */
import { isPlaceholderEnv } from "@/lib/reasoning/schemas";

const TAVILY_BASE = "https://api.tavily.com";
const CACHE_TTL_MS = 10 * 60_000;
const CACHE_MAX_ENTRIES = 128;
const REQUEST_TIMEOUT_MS = 3000;

export interface TavilyResult {
  title: string;
  url: string;
}

export interface TavilyLookupResult {
  results: TavilyResult[] | null;
  cached: boolean;
}

interface CacheEntry {
  results: TavilyResult[] | null;
  expiresAt: number;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<TavilyLookupResult>>();

async function fetchQuery(query: string, apiKey: string): Promise<TavilyLookupResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${TAVILY_BASE}/search`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        max_results: 3,
      }),
      signal: controller.signal,
    });
    if (!res.ok) return { results: null, cached: false };
    const json = (await res.json()) as {
      results?: Array<{ title: string; url: string }>;
    };
    const results = (json.results ?? []).slice(0, 3).map((result) => ({
      title: result.title,
      url: result.url,
    }));
    const result: TavilyLookupResult = {
      results: results.length > 0 ? results : null,
      cached: false,
    };
    if (cache.size >= CACHE_MAX_ENTRIES) {
      const oldestQuery = cache.keys().next().value;
      if (oldestQuery !== undefined) cache.delete(oldestQuery);
    }
    cache.set(query, { results: result.results, expiresAt: Date.now() + CACHE_TTL_MS });
    return result;
  } catch {
    return { results: null, cached: false };
  } finally {
    clearTimeout(timeout);
  }
}

export async function tavilyCodeEditionLookup(designCode: string): Promise<TavilyLookupResult> {
  const apiKey = process.env.TAVILY_API_KEY;
  if (!apiKey || isPlaceholderEnv(apiKey)) return { results: null, cached: false };

  const normalizedCode = designCode.trim().replace(/\s+/g, " ").toLowerCase();
  const query = `${normalizedCode} latest edition errata thickness evaluation requirements`;
  const entry = cache.get(query);
  if (entry && entry.expiresAt > Date.now()) {
    return { results: entry.results, cached: true };
  }
  if (entry) cache.delete(query);

  const pending = inFlight.get(query);
  if (pending) return pending;

  const request = fetchQuery(query, apiKey);
  inFlight.set(query, request);
  try {
    return await request;
  } finally {
    inFlight.delete(query);
  }
}

