/**
 * Rate limiter pins — 05-02 (PLAT-04): burst over 20 → 429; recovery after
 * the window; per-key isolation. Added with the trusted-proxy rule: no client
 * header is trusted unless the operator names one, a process-wide ceiling
 * bounds admitted requests, and the key map cannot grow without limit.
 */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import {
  RATE_LIMIT_GLOBAL_MAX,
  RATE_LIMIT_MAX_BUCKETS,
  checkRateLimit,
  clientIp,
  rateLimitKeyCountForTests,
  resetRateLimitForTests,
} from "@/lib/api/rate-limit";

beforeEach(() => {
  resetRateLimitForTests();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const req = (headers: Record<string, string>) => new Request("http://localhost/api/x", { headers });

describe("checkRateLimit", () => {
  it("allows the first 20 requests for a key", () => {
    for (let i = 0; i < 20; i++) {
      expect(checkRateLimit("key-allow").allowed).toBe(true);
    }
  });

  it("returns 429 (not allowed) on request 21 with a Retry-After", () => {
    for (let i = 0; i < 20; i++) checkRateLimit("key-burst");
    const result = checkRateLimit("key-burst");
    expect(result.allowed).toBe(false);
    expect(result.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("isolates keys from each other", () => {
    for (let i = 0; i < 20; i++) checkRateLimit("key-a");
    expect(checkRateLimit("key-a").allowed).toBe(false);
    expect(checkRateLimit("key-b").allowed).toBe(true);
  });

  it("allows the key again after the window ends", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
    for (let i = 0; i < 21; i++) checkRateLimit("key-window");
    expect(checkRateLimit("key-window").allowed).toBe(false);
    vi.setSystemTime(new Date("2026-11-30T10:01:01Z"));
    expect(checkRateLimit("key-window").allowed).toBe(true);
  });
});

describe("process-wide ceiling", () => {
  it("does not retain keys from globally rejected requests", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    for (let i = 0; i < RATE_LIMIT_GLOBAL_MAX; i++) checkRateLimit(`admitted-${i}`);
    const retained = rateLimitKeyCountForTests();
    for (let i = 0; i < 1000; i++) expect(checkRateLimit(`denied-${i}`).allowed).toBe(false);
    expect(rateLimitKeyCountForTests()).toBe(retained);
    vi.advanceTimersByTime(60_000);
    expect(checkRateLimit("after-window").allowed).toBe(true);
  });

  it("stops many different keys once the ceiling is reached", () => {
    for (let i = 0; i < RATE_LIMIT_GLOBAL_MAX; i++) {
      expect(checkRateLimit(`spread-${i}`).allowed).toBe(true);
    }
    const next = checkRateLimit("one-more-key");
    expect(next.allowed).toBe(false);
    expect(next.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("does not count requests that were already refused for a noisy key", () => {
    for (let i = 0; i < 20; i++) checkRateLimit("noisy");
    for (let i = 0; i < 500; i++) expect(checkRateLimit("noisy").allowed).toBe(false);
    expect(checkRateLimit("quiet").allowed).toBe(true);
  });
});

describe("key map size", () => {
  it("never holds more keys than the cap while every window is still live", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
    for (let i = 0; i < RATE_LIMIT_MAX_BUCKETS + 500; i++) checkRateLimit(`live-${i}`);
    expect(rateLimitKeyCountForTests()).toBeLessThanOrEqual(RATE_LIMIT_MAX_BUCKETS + 1);
  });

  it("reclaims expired entries after many quota windows", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T10:00:00Z"));
    const windows = Math.ceil(RATE_LIMIT_MAX_BUCKETS / RATE_LIMIT_GLOBAL_MAX);
    for (let window = 0; window < windows; window++) {
      for (let i = 0; i < RATE_LIMIT_GLOBAL_MAX; i++) {
        expect(checkRateLimit(`window-${window}-${i}`).allowed).toBe(true);
      }
      vi.advanceTimersByTime(60_000);
    }
    expect(rateLimitKeyCountForTests()).toBe(RATE_LIMIT_MAX_BUCKETS);
    expect(checkRateLimit("fresh-key").allowed).toBe(true);
    expect(rateLimitKeyCountForTests()).toBe(1);
  });
});

describe("clientIp", () => {
  it("ignores client-written headers when no trusted header is configured", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9", "x-real-ip": "203.0.113.10" }))).toBe("unknown");
  });

  it("reads only the configured header", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "X-Client-Address");
    const request = req({
      "x-client-address": "198.51.100.7",
      "x-forwarded-for": "203.0.113.9",
    });
    expect(clientIp(request)).toBe("198.51.100.7");
  });

  it("uses the first value when the configured header carries a list", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "x-client-address");
    expect(clientIp(req({ "x-client-address": "198.51.100.7, 10.0.0.1" }))).toBe("198.51.100.7");
  });

  it("accepts an IPv6 address", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "x-client-address");
    expect(clientIp(req({ "x-client-address": "2001:db8::1" }))).toBe("2001:db8::1");
  });

  it("normalizes alternate IPv6 spellings and merges mapped IPv4 with the original IPv4 address", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "x-client-address");
    const key = (value: string) => clientIp(req({ "x-client-address": value }));
    expect(key("2001:0DB8:0000:0000:0000:0000:0000:0001")).toBe(key("2001:db8::1"));
    expect(key("::ffff:c000:0201")).toBe(key("192.0.2.1"));
    expect(key("::ffff:192.0.2.1")).toBe(key("192.0.2.1"));
    expect(key("::ffff:0:c000:201")).toBe("::ffff:0:c000:201");
  });

  it("falls back to unknown when the configured header is missing", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "x-client-address");
    expect(clientIp(req({}))).toBe("unknown");
  });

  it("rejects values that are not an address, including text that could collide with internal keys", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "x-client-address");
    for (const value of ["abcd", "::::", "999.1.1.1", "192.0.2.1:443", "fe80::1%1", "overflow", "unknown", "not an ip", "1.2.3.4<script>", "a".repeat(80)]) {
      expect(clientIp(req({ "x-client-address": value }))).toBe("unknown");
    }
  });

  it("rejects a configured header name that is not a plain token", () => {
    vi.stubEnv("FLAWCHECK_CLIENT_IP_HEADER", "bad name!");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9" }))).toBe("unknown");
  });
});
