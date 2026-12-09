// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { ReportPreview } from "@/components/report/report-preview";
import { PDF_UNSUPPORTED_CHARACTERS_CODE, PDF_UNSUPPORTED_CHARACTERS_MESSAGE } from "@/lib/report/pdf-export-error";
import type { ReportSnapshot } from "@/lib/report/session-snapshot";

afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

it.each([true, false])("shows the fixed PDF glyph message only for its known 422 code (known=%s)", async known => {
  const snapshot: ReportSnapshot = {
    evaluatedAt: "2026-12-09", sourceName: "synthetic.csv", units: { csvThickness: "mm", metadata: "mm" },
    metadata: { od: 219.1, tNominal: 10.31, fca: 1, tStructural: 6.35, designCode: "ASME B31.3 — 2024 Edition", pipeClass: 2,
      gaugeUncertainty: 0.1, pressureUnit: "MPa", designPressure: 3.5, allowableStress: 138, e: 1, w: 1, y: 0.4, formula: "asme_b31_3_straight_pipe" },
    summary: { total: 0, locations: 0, accept: 0, reCheck: 0, fail: 0 }, readings: [], indications: [], notes: "",
    signOff: { name: "Synthetic Reviewer", certification: "TEST ONLY", date: "2026-12-09", signature: "Synthetic" },
  };
  vi.stubGlobal("fetch", vi.fn(async url => String(url).includes("/api/report/pdf")
    ? new Response(JSON.stringify({ code: known ? PDF_UNSUPPORTED_CHARACTERS_CODE : "unknown", error: "Private arbitrary server text" }), { status: 422 })
    : new Response(JSON.stringify({ results: [] }))));
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(<ReportPreview snapshot={snapshot} exportEnabled onBack={() => {}} />));
    const download = [...container.querySelectorAll("button")].find(button => button.textContent === "Download PDF")!;
    expect(download.disabled).toBe(false);
    await act(async () => download.click());
    expect(container.textContent).toContain(known ? PDF_UNSUPPORTED_CHARACTERS_MESSAGE : "Could not download the PDF. Please retry.");
    expect(container.textContent).not.toContain("Private arbitrary server text");
  } finally {
    await act(async () => root.unmount());
    delete (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT;
  }
});
