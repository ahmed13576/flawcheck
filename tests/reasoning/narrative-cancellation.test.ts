import { afterEach, expect, it, vi } from "vitest";
import { createNarrativeStore } from "@/hooks/use-narrative-stream";
import type { NarrativeRequest } from "@/lib/reasoning/schemas";

const payload = { kind: "ptmt", evaluatedAt: "E", indication: { id: "i" } } as unknown as NarrativeRequest;
const usage = { type: "usage", model: "test", promptTokens: 2, completionTokens: 1, latencyMs: 3 };
const response = () => new Response(`data: ${JSON.stringify(usage)}\n\ndata: [DONE]\n\n`);
async function settle() { for (let i = 0; i < 30; i++) await Promise.resolve(); }
afterEach(() => vi.unstubAllGlobals());

it("off cancels active and queued jobs and ignores late callbacks even after re-enable", async () => {
  const pending: { signal: AbortSignal; resolve: (response: Response) => void }[] = [];
  vi.stubGlobal("fetch", vi.fn((_url, init) => new Promise<Response>((resolve) => {
    pending.push({ signal: init.signal, resolve });
  })));
  const store = createNarrativeStore();
  for (let i = 0; i < 5; i++) store.open(`k${i}`, payload, { allowNarration: true });
  expect(pending).toHaveLength(3);
  store.setAiMode("off");
  expect(pending.every(({ signal }) => signal.aborted)).toBe(true);
  expect(store.streamingCount()).toBe(0);
  for (let i = 0; i < 5; i++) expect(store.get(`k${i}`)?.errorCode).toBe("ai_disabled");
  store.retry("k0", payload);
  store.open("another", payload, { allowNarration: true });
  expect(pending).toHaveLength(3);
  store.setAiMode("automatic");
  store.retry("k0", payload);
  expect(pending).toHaveLength(4);
  for (const request of pending.slice(0, 3)) request.resolve(response());
  await settle();
  expect(pending).toHaveLength(4);
  expect(store.get("k0")?.status).toBe("loading");
  expect(store.totals().promptTokens).toBe(0);
  // The old finalizer must not remove ownership of the replacement controller.
  store.setAiMode("off");
  expect(pending[3].signal.aborted).toBe(true);
  pending[3].resolve(response());
  await settle();
  expect(store.get("k0")?.errorCode).toBe("ai_disabled");
});

it("a synchronous retry during terminal publication keeps the replacement controller", async () => {
  const requests: { signal: AbortSignal; resolve: (response: Response) => void }[] = [];
  vi.stubGlobal("fetch", vi.fn((_url, init) => new Promise<Response>((resolve) => requests.push({ signal: init.signal, resolve }))));
  const store = createNarrativeStore();
  let retried = false;
  store.subscribe(() => {
    if (!retried && store.get("key")?.status === "error") {
      retried = true;
      store.retry("key", payload);
    }
  });
  store.open("key", payload, { allowNarration: true });
  requests[0].resolve(new Response('data: {"type":"error","message":"retry"}\n\n'));
  await settle();
  expect(requests).toHaveLength(2);
  store.abort("key");
  expect(requests[1].signal.aborted).toBe(true);
  requests[1].resolve(response());
  await settle();
});

it("off retains completed entries and their real telemetry", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => response()));
  const store = createNarrativeStore();
  store.open("complete", payload, { allowNarration: true });
  await settle();
  store.setAiMode("off");
  store.retry("complete", payload);
  expect(store.get("complete")?.status).toBe("complete");
  expect(store.totals().promptTokens).toBe(2);
  expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1);
});

it.each([
  { ...usage, model: "stale", promptTokens: 999 },
  { type: "fallback", fallback: "stale fallback", reason: "llm_disabled" },
  { type: "rejected", fallback: "stale rejection", reason: "numeric_lint" },
  { type: "error", message: "stale error" },
])("rejects late stream deltas and terminal frames after re-enable: $type", async (terminal) => {
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const encoder = new TextEncoder();
  const oldResponse = new Response(new ReadableStream<Uint8Array>({ start(controller) { stream = controller; } }));
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(oldResponse).mockResolvedValueOnce(response()));
  const store = createNarrativeStore();
  store.open("key", payload, { allowNarration: true });
  stream.enqueue(encoder.encode('data: {"type":"delta","text":"partial"}\n\n'));
  await settle();
  expect(store.get("key")?.status).toBe("streaming");
  store.setAiMode("off");
  store.setAiMode("automatic");
  store.retry("key", payload);
  await settle();
  const replacement = store.get("key");
  expect(replacement?.status).toBe("complete");
  stream.enqueue(encoder.encode(`data: {"type":"delta","text":"stale"}\n\ndata: ${JSON.stringify(terminal)}\n\n`));
  stream.close();
  await settle();
  expect(store.get("key")).toBe(replacement);
  expect(store.fallbackServed()).toBe(false);
  expect(store.totals().promptTokens).toBe(2);
});
