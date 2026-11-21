// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FolioCsvExport } from "@/components/folio/FolioCsvExport";
import { createInitialState, wizardReducer } from "@/lib/wizard/reducer";
import { buildReportSnapshot } from "@/lib/report/session-snapshot";

const evaluatedAt = "2026-11-19T00:00:00.000Z";
const state = wizardReducer(wizardReducer(createInitialState(), { type: "load-demo" }), { type: "run-evaluation" });
const snapshot = buildReportSnapshot(state, evaluatedAt)!;
let host: HTMLDivElement;
let root: Root;
let createUrl: ReturnType<typeof vi.fn>;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  createUrl = vi.fn(() => "blob:synthetic-csv");
  vi.stubGlobal("URL", { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});
async function render() { await act(async () => root.render(<FolioCsvExport getSnapshot={() => snapshot} evaluatedAt={evaluatedAt} />)); }
async function click() { await act(async () => host.querySelector<HTMLButtonElement>("button")!.click()); }

describe("Results canonical CSV feedback", () => {
  it.each(["non-ok", "rejected", "blob-rejected"])("shows a recoverable error for %s and preserves the payload on retry", async (mode) => {
    const fetcher = vi.fn();
    if (mode === "rejected") fetcher.mockRejectedValueOnce(new TypeError("Synthetic network failure"));
    else if (mode === "blob-rejected") fetcher.mockResolvedValueOnce({ ok: true, blob: () => Promise.reject(new Error("Synthetic interrupted body")) });
    else fetcher.mockResolvedValueOnce(new Response("synthetic", { status: 503 }));
    fetcher.mockResolvedValueOnce(new Response("synthetic,canonical\n"));
    vi.stubGlobal("fetch", fetcher);
    await render(); await click();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Could not export CSV");
    expect(host.textContent).toContain("Retry CSV export");
    await click();
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(host.textContent).toContain("Download Canonical CSV");
    expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ snapshot });
    expect(createUrl).toHaveBeenCalledTimes(1);
  });

  it("prevents overlapping requests, bounds a hang and ignores its late result after retry", async () => {
    let resolveOld!: (response: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce(new Response("synthetic,canonical\n"));
    vi.stubGlobal("fetch", fetcher);
    await render();
    await act(async () => { const button = host.querySelector<HTMLButtonElement>("button")!; button.click(); button.click(); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("Exporting CSV…");
    await act(async () => { await vi.advanceTimersByTimeAsync(30001); });
    expect(host.textContent).toContain("Retry CSV export");
    expect(fetcher.mock.calls[0][1].signal.aborted).toBe(true);
    await click();
    await act(async () => resolveOld(new Response("stale,data\n")));
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it("cancels a pending operation on departure without a late download", async () => {
    let resolveOld!: (response: Response) => void;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(() => new Promise<Response>(resolve => { resolveOld = resolve; }));
    vi.stubGlobal("fetch", fetcher);
    await render(); await click();
    await act(async () => root.render(null));
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => resolveOld(new Response("stale,data\n")));
    expect(createUrl).not.toHaveBeenCalled();
  });
});
