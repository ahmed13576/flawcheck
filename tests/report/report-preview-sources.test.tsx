// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { ReportPreview } from "@/components/report/report-preview";
import { DEMO_METADATA } from "@/lib/demo/demo-scenario";
import type { ReportSnapshot } from "@/lib/report/session-snapshot";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("clears prior links, ignores late responses and keeps read-only snapshots offline", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const url = "https://www.asme.org/codes-standards/find-codes-standards/process-piping";
  const success = () => Response.json({ results: [{ title: "Process piping", url }] });
  let finish!: (response: Response) => void;
  const fetchSpy = vi.fn()
    .mockResolvedValueOnce(success())
    .mockImplementationOnce(() => new Promise<Response>(resolve => { finish = resolve; }))
    .mockRejectedValueOnce(new Error("offline"))
    .mockImplementationOnce(() => new Promise<Response>(() => {}));
  vi.stubGlobal("fetch", fetchSpy);
  const container = document.createElement("div");
  const root = createRoot(container);
  const show = (evaluatedAt: string, exportEnabled = true) => {
    const snapshot: ReportSnapshot = {
      evaluatedAt, sourceName: "synthetic.csv", units: { csvThickness: "mm", metadata: "mm" },
      metadata: DEMO_METADATA, summary: { total: 0, locations: 0, accept: 0, reCheck: 0, fail: 0 },
      readings: [], indications: [], notes: "",
    };
    return act(async () => root.render(<ReportPreview snapshot={snapshot} exportEnabled={exportEnabled} onBack={() => {}} />));
  };
  try {
    await show("2026-12-01");
    expect(container.querySelector("a")?.href).toBe(url);
    await show("2026-12-02");
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("Checking for publisher links");
    await show("2026-12-03");
    await act(async () => finish(success()));
    expect(container.querySelector("a")).toBeNull();
    expect(container.textContent).toContain("Official publisher links unavailable");
    await show("2026-12-04");
    await act(async () => vi.advanceTimersByTimeAsync(6000));
    expect(container.textContent).toContain("Official publisher links unavailable");
    await show("2026-12-05", false);
    expect(fetchSpy).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    await act(async () => root.unmount());
  }
});
