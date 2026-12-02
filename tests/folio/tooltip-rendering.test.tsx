// @vitest-environment jsdom
import { act, createElement, memo } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { FolioTooltipProvider, useFolioTooltip } from "@/components/folio/FolioTooltip";

it("keeps chart consumers isolated from parent scroll-progress updates", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const renders = vi.fn();
  const Chart = memo(function Chart() {
    useFolioTooltip();
    renders();
    return createElement("div", null, "chart");
  });
  const child = createElement(Chart);
  const container = document.createElement("div");
  const root = createRoot(container);
  try {
    await act(async () => root.render(createElement(FolioTooltipProvider, null, child)));
    const initial = renders.mock.calls.length;
    await act(async () => root.render(createElement(FolioTooltipProvider, null, child)));
    expect(renders).toHaveBeenCalledTimes(initial);
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
