/**
 * Bounded JSON body reader for the API routes (Phase 15).
 *
 * `req.json()` and `req.text()` buffer the WHOLE body before any schema or
 * size check, so an oversized payload can allocate memory before Zod sees it.
 * This reader enforces a per-route ceiling twice: on the declared
 * Content-Length (cheap reject) and on the bytes actually streamed (covers a
 * missing or lying header).
 */

export const REASONING_BODY_MAX_BYTES = 512 * 1024;
// The ingest cap is 50,000 rows; a full report snapshot at ~512 bytes per row
// is about 26 MB, so this ceiling is sized to the row cap rather than the old
// 25 MB budget.
export const REPORT_BODY_MAX_BYTES = 64 * 1024 * 1024;
export const SPIKE_BODY_MAX_BYTES = 64 * 1024;

export class RequestBodyTooLargeError extends Error {
  readonly maxBytes: number;

  constructor(maxBytes: number) {
    super(`request body exceeds ${formatLimit(maxBytes)}`);
    this.name = "RequestBodyTooLargeError";
    this.maxBytes = maxBytes;
  }
}

function formatLimit(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${bytes / (1024 * 1024)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} bytes`;
}

export async function readJsonBody(req: Pick<Request, "headers" | "body">, maxBytes: number): Promise<unknown> {
  const declared = req.headers.get("content-length");
  if (declared !== null) {
    const length = Number(declared);
    if (Number.isFinite(length) && length > maxBytes) {
      await req.body?.cancel().catch(() => {});
      throw new RequestBodyTooLargeError(maxBytes);
    }
  }
  if (!req.body) throw new SyntaxError("request body is empty");

  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let total = 0;
  let text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new RequestBodyTooLargeError(maxBytes);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // the stream was already cancelled/released
    }
  }
  return JSON.parse(text);
}

/** One error response for the three failure modes: 413 for size, 400 for
 * malformed JSON, and 400 with an honest message for a stream read failure. */
export function bodyErrorResponse(error: unknown): Response {
  if (error instanceof RequestBodyTooLargeError) {
    return Response.json({ error: error.message }, { status: 413 });
  }
  if (error instanceof SyntaxError) {
    return Response.json({ error: "request body must be valid JSON" }, { status: 400 });
  }
  return Response.json({ error: "could not read request body" }, { status: 400 });
}
