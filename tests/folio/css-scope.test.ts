import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const folioCss = readFileSync(resolve(__dirname, "../../app/folio.css"), "utf8");
const layout = readFileSync(resolve(__dirname, "../../app/layout.tsx"), "utf8");

describe("Folio stylesheet scope", () => {
  it("does not import Tailwind again or redefine its theme bridge", () => {
    expect(folioCss).not.toMatch(/@import\s+"tailwindcss"/);
    expect(folioCss).not.toMatch(/@theme\s+inline/);
    expect(folioCss).not.toMatch(/@custom-variant/);
  });

  it("keeps every design-token/anatomy selector inside .folio-root", () => {
    expect(folioCss).not.toMatch(/^:root/m);
    expect(folioCss).not.toMatch(/^html\b/m);
    expect(folioCss).not.toMatch(/^body\b/m);
    expect(folioCss).not.toMatch(/^\[data-appearance="light"\]/m);
    expect(folioCss).toMatch(/\.folio-root \{/);
    expect(folioCss).toMatch(/\.folio-root\[data-theme="night-edition"\]/);
    expect(folioCss).toMatch(/\.folio-root \*/);
  });

  it("is loaded by the root layout so the shell has its styles", () => {
    expect(layout).toMatch(/import\s+"\.\/folio\.css"/);
  });
});
