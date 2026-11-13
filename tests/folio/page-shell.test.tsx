import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Home from "@/app/page";

describe("Folio route shell", () => {
  it("renders stage 1 inside the Folio workspace, not the legacy shell", () => {
    const html = renderToStaticMarkup(createElement(Home));
    expect(html).toContain("Start with your inspection data.");
    expect(html).toContain("Control panel");
    expect(html).toContain("folio-root");
    expect(html).toContain("data-screen-heading");
    expect(html).not.toContain("Step 1 of 4");
  });
});
