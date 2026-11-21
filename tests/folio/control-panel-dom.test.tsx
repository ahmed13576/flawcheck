// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { FolioControlPanel } from "@/components/folio/FolioControlPanel";

let host: HTMLDivElement;
let root: Root;
const ready = { llmMode: "fallback", reasoningModel: "Synthetic reasoning", extractionModel: "Synthetic extraction", tavilyEnabled: false };
async function render(open: boolean) {
  await act(async () => root.render(<FolioControlPanel open={open} theme="lavender-press" showGrid={false}
    onClose={() => {}} onSelectTheme={() => {}} onToggleGrid={() => {}} />));
}
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks();
});

describe("Control Panel request lifecycle", () => {
  it("bounds a never-resolving request even if fetch ignores abort, then allows retry", async () => {
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise(() => {}))
      .mockResolvedValueOnce(new Response(JSON.stringify(ready)));
    vi.stubGlobal("fetch", fetcher);
    await render(true);
    expect(host.textContent).toContain("Checking…");
    await act(async () => { await vi.advanceTimersByTimeAsync(5001); });
    expect(host.textContent).toContain("Status unavailable; evaluation still works");
    const retry = host.querySelector<HTMLButtonElement>('button[aria-label="Check status again"]');
    expect(retry).not.toBeNull();
    await act(async () => retry!.click());
    expect(host.textContent).toContain("Deterministic fallback");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it.each(["non-ok", "rejected", "malformed"])("shows unavailable for %s and checks freshly on reopen", async (mode) => {
    const fetcher = vi.fn();
    if (mode === "rejected") fetcher.mockRejectedValueOnce(new TypeError("Synthetic network failure"));
    else fetcher.mockResolvedValueOnce(mode === "non-ok" ? new Response("synthetic", { status: 503 }) : new Response('{"llmMode":"unexpected"}'));
    fetcher.mockResolvedValueOnce(new Response(JSON.stringify(ready)));
    vi.stubGlobal("fetch", fetcher);
    await render(true);
    expect(host.textContent).toContain("Status unavailable; evaluation still works");
    await render(false); await render(true);
    expect(host.textContent).toContain("Deterministic fallback");
    expect(host.textContent).not.toContain("Status unavailable");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("aborts on close and ignores a late response from the previous opening", async () => {
    let resolveOld!: (value: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { resolveOld = resolve; }))
      .mockResolvedValueOnce(new Response(JSON.stringify(ready)));
    vi.stubGlobal("fetch", fetcher);
    await render(true);
    const firstSignal = fetcher.mock.calls[0][1].signal as AbortSignal | undefined;
    await render(false);
    expect(firstSignal?.aborted).toBe(true);
    await render(true);
    await act(async () => resolveOld(new Response(JSON.stringify({ ...ready, reasoningModel: "STALE" }))));
    expect(host.textContent).toContain("Synthetic reasoning");
    expect(host.textContent).not.toContain("STALE");
  });
});
