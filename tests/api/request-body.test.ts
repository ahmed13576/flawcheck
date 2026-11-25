/**
 * Phase 15 — bounded JSON body reader. The cap must hold for both a declared
 * Content-Length and a streamed body that omits or lies about it.
 */
import { describe, it, expect } from "vitest";
import {
  RequestBodyTooLargeError,
  bodyErrorResponse,
  readJsonBody,
} from "@/lib/api/request-body";

const URL = "http://localhost/api/test";
const LIMIT = 1024;

function post(body: BodyInit, headers: Record<string, string> = {}): Request {
  return new Request(URL, { method: "POST", body, headers });
}

function streamOf(bytes: number): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("x".repeat(bytes)));
      controller.close();
    },
  });
}

describe("readJsonBody", () => {
  it("parses a body under the limit", async () => {
    const body = await readJsonBody(post(JSON.stringify({ ok: true })), LIMIT);
    expect(body).toEqual({ ok: true });
  });

  it("rejects a declared Content-Length over the limit without buffering", async () => {
    const req = post("{}", { "content-length": String(LIMIT + 1) });
    await expect(readJsonBody(req, LIMIT)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
  });

  it("rejects a streamed body over the limit when no Content-Length is present", async () => {
    const req = new Request(URL, {
      method: "POST",
      body: streamOf(LIMIT + 1),
      duplex: "half",
    } as RequestInit);
    await expect(readJsonBody(req, LIMIT)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
  });

  it("accepts a body exactly at the limit", async () => {
    const raw = JSON.stringify({ ok: true });
    const body = await readJsonBody(post(raw), new TextEncoder().encode(raw).byteLength);
    expect(body).toEqual({ ok: true });
  });

  it("rejects a body that lies about a smaller Content-Length", async () => {
    const req = post(JSON.stringify({ data: "x".repeat(2000) }), {
      "content-length": "2",
    });
    await expect(readJsonBody(req, LIMIT)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
  });

  it("decodes a multi-byte character split across chunks", async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ text: "€" }));
    const split = bytes.indexOf(0xe2) + 1; // inside the 3-byte euro sign
    const req = new Request(URL, {
      method: "POST",
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, split));
          controller.enqueue(bytes.slice(split));
          controller.close();
        },
      }),
      duplex: "half",
    } as RequestInit);
    const body = await readJsonBody(req, LIMIT);
    expect(body).toEqual({ text: "€" });
  });

  it("rejects malformed JSON with a SyntaxError", async () => {
    await expect(readJsonBody(post("{ not json"), LIMIT)).rejects.toBeInstanceOf(SyntaxError);
  });

  it("maps size errors to 413 and JSON errors to 400", async () => {
    const tooLarge = bodyErrorResponse(new RequestBodyTooLargeError(LIMIT));
    expect(tooLarge.status).toBe(413);
    expect((await tooLarge.json()).error).toContain("1 KB");

    const invalid = bodyErrorResponse(new SyntaxError("bad"));
    expect(invalid.status).toBe(400);
    expect((await invalid.json()).error).toContain("valid JSON");
  });
});
