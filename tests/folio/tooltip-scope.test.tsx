// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "@/app/page";
import { FolioControlPanel } from "@/components/folio/FolioControlPanel";

describe("Folio chart tooltip", () => {
  it("renders inside .folio-root so it receives the active theme tokens", () => {
    const host = document.createElement("div");
    host.innerHTML = renderToStaticMarkup(createElement(Home));
    const tooltip = host.querySelector("#tt");
    expect(tooltip).not.toBeNull();
    expect(tooltip!.closest(".folio-root")).not.toBeNull();
    expect(tooltip!.getAttribute("role")).toBe("tooltip");
  });
});

describe("Control panel colour editions copy", () => {
  it("names the editions without claiming measured contrast", () => {
    const html = renderToStaticMarkup(
      createElement(FolioControlPanel, {
        open: true,
        theme: "lavender-press",
        showGrid: false,
        onClose: () => {},
        onSelectTheme: () => {},
        onToggleGrid: () => {},
      }),
    );
    expect(html).toContain("Colour editions");
    expect(html).toContain("Seven editorial palettes");
    expect(html).not.toMatch(/contrast-checked|calibrated for contrast/i);
  });
});
