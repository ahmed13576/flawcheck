import { isIP, isIPv4, SocketAddress } from "node:net";

/** Per-process request limits. Only an operator-configured, proxy-overwritten
 * header supplies client identity. Unconfigured callers share one quota.
 * Counters reset on restart and do not enforce a monetary spending budget. */
const WINDOW_MS = 60_000;
const MAX_REQUESTS = 20;
/** Ceiling across every key in this process, so spoofed keys cannot add up. */
export const RATE_LIMIT_GLOBAL_MAX = 200;
/** Cap on distinct keys held in memory. */
export const RATE_LIMIT_MAX_BUCKETS = 10_000;

const UNKNOWN_KEY = "unknown";
const OVERFLOW_KEY = "overflow";

type Bucket = { count: number; windowStart: number };

const buckets = new Map<string, Bucket>();
let globalBucket: Bucket = { count: 0, windowStart: 0 };

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

/** Test helper: clear all counters. Not used by the routes. */
export function resetRateLimitForTests(): void {
  buckets.clear();
  globalBucket = { count: 0, windowStart: 0 };
}

/** Test helper: how many keys are held in memory. Not used by the routes. */
export function rateLimitKeyCountForTests(): number {
  return buckets.size;
}

function retryAfter(bucket: Bucket, now: number): number {
  return Math.max(1, Math.ceil((WINDOW_MS - (now - bucket.windowStart)) / 1000));
}

/** Drop windows that have already ended so the map cannot grow without bound. */
function sweepExpired(now: number): void {
  for (const [key, bucket] of buckets) {
    if (now - bucket.windowStart >= WINDOW_MS) buckets.delete(key);
  }
}

export function checkRateLimit(key: string): RateLimitResult {
  const now = Date.now();

  if (now - globalBucket.windowStart >= WINDOW_MS) {
    globalBucket = { count: 0, windowStart: now };
  }

  if (globalBucket.count >= RATE_LIMIT_GLOBAL_MAX) {
    return { allowed: false, retryAfterSeconds: retryAfter(globalBucket, now) };
  }

  let bucketKey = key;
  if (!buckets.has(bucketKey) && buckets.size >= RATE_LIMIT_MAX_BUCKETS) {
    sweepExpired(now);
    // Still full of live windows: new keys share one bucket instead of growing the map.
    if (buckets.size >= RATE_LIMIT_MAX_BUCKETS) bucketKey = OVERFLOW_KEY;
  }

  let bucket = buckets.get(bucketKey);
  if (!bucket || now - bucket.windowStart >= WINDOW_MS) {
    bucket = { count: 0, windowStart: now };
    buckets.set(bucketKey, bucket);
  }

  bucket.count++;
  if (bucket.count > MAX_REQUESTS) {
    // Already refused for this key: do not let one noisy caller use up the
    // ceiling that protects everyone else.
    return { allowed: false, retryAfterSeconds: retryAfter(bucket, now) };
  }

  globalBucket.count++;
  return { allowed: true, retryAfterSeconds: 0 };
}

/** A header name is a plain token: letters, digits and hyphens. */
const HEADER_NAME = /^[a-z0-9-]{1,64}$/;

/**
 * The client key for rate limiting. Reads only the one header the operator
 * named in FLAWCHECK_CLIENT_IP_HEADER; otherwise returns "unknown".
 */
export function clientIp(req: Request): string {
  const name = process.env.FLAWCHECK_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!name || !HEADER_NAME.test(name)) return UNKNOWN_KEY;
  const first = req.headers.get(name)?.split(",", 1)[0].trim();
  if (!first || first.length > 45 || first.includes("%")) return UNKNOWN_KEY;
  const family = isIP(first);
  if (family === 4) return first;
  if (family !== 6) return UNKNOWN_KEY;
  const canonical = new SocketAddress({ address: first, family: "ipv6" }).address;
  // An IPv4-mapped IPv6 address belongs to the same client as its dotted IPv4 form.
  const mapped = canonical.startsWith("::ffff:") ? canonical.slice(7) : "";
  return isIPv4(mapped) ? mapped : canonical;
}

/** Rate-limit response helper: 429 with the Retry-After header. */
export function rateLimitedResponse(retryAfterSeconds: number): Response {
  return Response.json(
    { error: "rate limited — try again shortly" },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}
