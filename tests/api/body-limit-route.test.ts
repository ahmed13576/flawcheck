/**
 * Phase 15 — the route boundary returns 413 before parsing or any paid call.
 */
import { describe, it, expect } from "vitest";
import { POST as narrativePOST } from "@/app/api/reasoning/narrative/route";
import { POST as extractPOST } from "@/app/api/reasoning/extract/route";
import { REASONING_BODY_MAX_BYTES } from "@/lib/api/request-body";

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
});
