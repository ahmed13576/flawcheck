/**
 * Rate limiter for the paid and export routes.
 *
 * What it is: an in-memory, fixed-window limiter (a window that resets the
 * count, not a token bucket). It allows 20 requests per minute per client key
 * and, as a ceiling that does not depend on knowing the client, 200 requests
 * per minute across all keys. Both counters live in one server process.
 *
 * What it is not: a shared quota. Each server instance keeps its own counts,
 * and a restart clears them. A quota that holds across instances needs a
 * shared store on the host and is a deployment step, not code in this file.
 *
 * Client identity: a request header can be written by the caller, so none is
 * trusted by default. Set FLAWCHECK_CLIENT_IP_HEADER to the name of ONE header
 * that the host or proxy overwrites on every request (for example a header
 * the platform sets with the connecting address). With it unset, every caller
 * shares the "unknown" key, which fails closed: the per-process ceiling still
 * bounds spend, at the cost of callers throttling each other.
 */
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
  if (globalBucket.count > RATE_LIMIT_GLOBAL_MAX) {
    return { allowed: false, retryAfterSeconds: retryAfter(globalBucket, now) };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

/** A header name is a plain token: letters, digits and hyphens. */
const HEADER_NAME = /^[a-z0-9-]{1,64}$/;
/** Characters an IPv4 or IPv6 address can contain, at most 45 long. */
const IP_TEXT = /^[0-9a-fA-F:.]{2,45}$/;

/**
 * The client key for rate limiting. Reads only the one header the operator
 * named in FLAWCHECK_CLIENT_IP_HEADER; otherwise returns "unknown".
 */
export function clientIp(req: Request): string {
  const name = process.env.FLAWCHECK_CLIENT_IP_HEADER?.trim().toLowerCase();
  if (!name || !HEADER_NAME.test(name)) return UNKNOWN_KEY;
  const first = req.headers.get(name)?.split(",")[0]?.trim();
  return first && IP_TEXT.test(first) ? first : UNKNOWN_KEY;
}

/** Rate-limit response helper: 429 with the Retry-After header. */
export function rateLimitedResponse(retryAfterSeconds: number): Response {
  return Response.json(
    { error: "rate limited — try again shortly" },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );
}
