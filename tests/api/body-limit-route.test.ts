/**
 * Phase 15 — the route boundary returns 413 before parsing or any paid call.
 */
import { describe, it, expect } from "vitest";
import { POST as narrativePOST } from "@/app/api/reasoning/narrative/route";
import { POST as extractPOST } from "@/app/api/reasoning/extract/route";
import { POST as spikePOST } from "@/app/api/spike/stream/route";
import { POST as csvPOST } from "@/app/api/report/csv/route";
import { POST as pdfPOST } from "@/app/api/report/pdf/route";
import {
  REASONING_BODY_MAX_BYTES,
  REPORT_BODY_MAX_BYTES,
  SPIKE_BODY_MAX_BYTES,
} from "@/lib/api/request-body";

/** A tiny body with a header that claims an oversized payload: the cheap
 * declared-length path must reject before anything is read. */
function declaredOversizedPost(
  url: string,
  handler: (req: Request) => Promise<Response>,
  maxBytes: number,
) {
  return handler(
    new Request(url, {
      method: "POST",
      body: "{}",
      headers: {
        "Content-Type": "application/json",
        "content-length": String(maxBytes + 1),
      },
    }),
  );
}

function oversizedPost(url: string, handler: (req: Request) => Promise<Response>) {
  return handler(
    new Request(url, {
      method: "POST",
      body: "x".repeat(REASONING_BODY_MAX_BYTES + 1),
      headers: { "Content-Type": "application/json" },
    }),
  );
}

describe("reasoning route body limit", () => {
  it("narrative returns 413 for an oversized body", async () => {
    const res = await oversizedPost("http://localhost/api/reasoning/narrative", narrativePOST);
    expect(res.status).toBe(413);
  });

  it("extract returns 413 for an oversized body", async () => {
    const res = await oversizedPost("http://localhost/api/reasoning/extract", extractPOST);
    expect(res.status).toBe(413);
  });

  it("spike returns 413 above its 64 KB cap", async () => {
    const res = await declaredOversizedPost(
      "http://localhost/api/spike/stream",
      spikePOST,
      SPIKE_BODY_MAX_BYTES,
    );
    expect(res.status).toBe(413);
  });

  it("report CSV returns 413 above its 64 MB cap", async () => {
    const res = await declaredOversizedPost(
      "http://localhost/api/report/csv",
      csvPOST,
      REPORT_BODY_MAX_BYTES,
    );
    expect(res.status).toBe(413);
  });

  it("report PDF returns 413 above its 64 MB cap", async () => {
    const res = await declaredOversizedPost(
      "http://localhost/api/report/pdf",
      pdfPOST,
      REPORT_BODY_MAX_BYTES,
    );
    expect(res.status).toBe(413);
  });
});
