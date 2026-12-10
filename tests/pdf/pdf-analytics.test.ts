/**
 * Phase 09 PDF-01/PDF-02/PDF-03 — vector analytics in the certified report.
 *
 * Pins the vector element hierarchy of the PDF document tree: the fan plot
 * renders <Svg> with <Path>/<Line>/<Circle> primitives and the severity
 * matrix renders its <Rect> grid — zero raster images anywhere. The fan
 * mounts through the shared limiting-series adapter (buildLimitingSeries —
 * pinned in tests/analytics/fan-series.test.ts), and page 3 falls back to the
 * no-positive-rate message when no limiting CML has a validated positive
 * governing rate. The pure heatmap seam (toHeatmapItems) stays pinned here.
 */
import { describe, it, expect } from "vitest";
import { Document, Page, Text, renderToBuffer } from "@react-pdf/renderer";
import { cloneElement, createElement } from "react";
import {
  buildClauseReferenceLines,
  buildPdfDocument,
  toHeatmapItems,
  getTop10Worst,
} from "@/components/report/pdf-document";
import type { ReportSnapshot } from "@/lib/report/session-snapshot";
import type { ReadingResult } from "@/lib/ingest/session";
import { PdfHeatmap } from "@/components/report/pdf-heatmap";
import { PdfFanPlot } from "@/components/report/pdf-fan-plot";
import { calcFanPlotGeometry } from "@/lib/analytics/geometry";

function reading(overrides: Partial<ReadingResult> = {}): ReadingResult {
  return {
    readingId: "r-1",
    location: "North header",
    cml: "CML-01",
    date: "2025-01-15T00:00:00Z",
    tActualMm: 6.5,
    tPressureMm: 4.2,
    tStructuralMm: 6.35,
    tRequiredMm: 6.35,
    crLtMmYr: 0.3,
    crStMmYr: null,
    rawCrLtMmYr: 0.3,
    rawCrStMmYr: null,
    crGoverningMmYr: 0.3,
    rlYears: 12.4,
    nextInspection: null,
    flags: [],
    verdict: "accept",
    citations: ["api574_10_5_1_4"],
    ...overrides,
  };
}

const METADATA = {
  od: 219.1,
  tNominal: 10.31,
  fca: 1,
  tStructural: 6.35,
  designCode: "ASME B31.3 — 2024 Edition" as const,
  pipeClass: 2 as const,
  gaugeUncertainty: 0.1,
  pressureUnit: "MPa" as const,
  designPressure: 3.5,
  allowableStress: 138,
  e: 1,
  w: 1,
  y: 0.4,
  formula: "asme_b31_3_straight_pipe" as const,
};

function snapshot(readings: ReadingResult[]): ReportSnapshot {
  return {
    evaluatedAt: "2026-10-05T00:00:00Z",
    sourceName: "sample.csv",
    units: { csvThickness: "mm", metadata: "mm" },
    metadata: METADATA,
    summary: {
      total: readings.length,
      locations: readings.length,
      accept: readings.filter((r) => r.verdict === "accept").length,
      reCheck: readings.filter((r) => r.verdict === "re_check").length,
      fail: readings.filter((r) => r.verdict === "reject").length,
    },
    readings,
    indications: [],
    notes: "Test snapshot.",
    signOff: null,
  };
}

/**
 * Normalize a React element type to a comparable name. React-pdf primitives
 * are elements whose `type` is a string ("svg", "path", ... — compared
 * case-insensitively); react function components carry a function type.
 */
function typeName(type: unknown): string | null {
  if (typeof type === "string") return type.toLowerCase();
  if (typeof type === "function") return type.name;
  return "?";
}

/** Walks the element tree, invoking function components so they render. */
function walkElement(node: unknown, visit: (type: string) => void): void {
  // Adjacent JSX .map() expressions produce NESTED children arrays
  // ([[rect, rect], [g, g]]) — descend them, or the whole Svg subtree
  // (and any multi-expression block) is silently dropped.
  if (Array.isArray(node)) {
    for (const c of node) walkElement(c, visit);
    return;
  }
  if (typeof node !== "object" || node === null) return;
  const el = node as { type?: unknown; props?: { children?: unknown } };
  if (el.type === undefined) return;
  visit(typeName(el.type) ?? "?");
  if (typeof el.type === "function") {
    // Invoke pure function components (no hooks in these components) so the
    // walker can descend into their rendered output.
    const rendered = (el.type as (p: unknown) => unknown)(el.props);
    walkElement(rendered, visit);
    return;
  }
  const children = el.props?.children;
  if (Array.isArray(children)) for (const c of children) walkElement(c, visit);
  else if (children) walkElement(children, visit);
}

/** Pure element-tree walker — finds nodes by element type name. */
function flatten(node: unknown, acc: string[] = []): string[] {
  walkElement(node, (t) => acc.push(t));
  return acc;
}

/** Collects text instances from the document tree. */
function collectText(node: unknown, acc: string[] = []): string[] {
  if (Array.isArray(node)) {
    for (const c of node) collectText(c, acc);
    return acc;
  }
  if (typeof node === "string") acc.push(node);
  if (typeof node !== "object" || node === null) return acc;
  const el = node as { type?: unknown; props?: { children?: unknown } };
  if (typeof el.type === "function") {
    const rendered = (el.type as (p: unknown) => unknown)(el.props);
    collectText(rendered, acc);
    return acc;
  }
  const children = el.props?.children;
  if (Array.isArray(children)) for (const c of children) collectText(c, acc);
  else if (children) collectText(children, acc);
  return acc;
}

interface PdfNode {
  type?: unknown;
  props?: Record<string, unknown> & { children?: unknown };
}

interface RenderedNode {
  type?: string;
  box?: { top: number; height: number };
  lines?: Array<{
    string: string;
    box: { x: number; y: number; width: number; height: number };
    runs: Array<{ positions: Array<{ xAdvance: number }> }>;
  }>;
  children?: RenderedNode[];
}

async function renderedPages(document: ReturnType<typeof buildPdfDocument>): Promise<RenderedNode[]> {
  let layout: RenderedNode | undefined;
  await renderToBuffer(cloneElement(document, { onRender: (result: unknown) => {
    // The installed renderer exposes its paginated layout through onRender;
    // inspect line boxes as well as PDF bytes, which can contain off-page text.
    layout = (result as { _INTERNAL__LAYOUT__DATA_: RenderedNode })._INTERNAL__LAYOUT__DATA_;
  } }));
  expect(layout).toBeDefined();
  return layout!.children!;
}

function pageLines(page: RenderedNode) {
  const lines: Array<{ text: string; top: number; bottom: number; right: number; availableWidth: number }> = [];
  function visit(node: RenderedNode, parentTop: number): void {
    const top = parentTop + (node.box?.top ?? 0);
    // Textkit retains original line offsets in continuation fragments; the
    // PDF renderer translates each fragment's first line back to its box top.
    const originY = node.lines?.[0]?.box.y ?? 0;
    for (const line of node.lines ?? []) {
      const lineTop = top + line.box.y - originY;
      // The box width is the allotted space. Sum the glyph advances to measure the content.
      const advance = line.runs.flatMap(run => run.positions).reduce((width, position) => width + position.xAdvance, 0);
      lines.push({ text: line.string, top: lineTop, bottom: lineTop + line.box.height, right: line.box.x + advance, availableWidth: line.box.width });
    }
    for (const child of node.children ?? []) visit(child, top);
  }
  for (const child of page.children ?? []) visit(child, 0);
  return lines;
}

function nodes(node: unknown): PdfNode[] {
  if (Array.isArray(node)) return node.flatMap(nodes);
  if (!node || typeof node !== "object") return [];
  const element = node as PdfNode;
  if (typeof element.type === "function") return nodes(element.type(element.props));
  return [element, ...nodes(element.props?.children)];
}

describe("readable PDF chart and table coverage", () => {
  it("continues full multiline fan legend identities without placing their final lines off-page", async () => {
    const geometry = calcFanPlotGeometry(Array.from({ length: 5 }, (_, index) => ({
      cmlId: `FAN-${index}\n${"\n".repeat(80)}LEGEND-END-${index}`,
      points: [{ date: "2020-01-01", thicknessMm: 10 }, { date: "2024-01-01", thicknessMm: 9 }],
      tRequiredMm: 6.35, governingRateMmYr: 0.25,
    })), 700, 185, 0.1);
    expect(geometry.series.every(series => series.cmlId.length <= 100)).toBe(true);
    const document = createElement(Document, {}, createElement(Page, {
      size: "A4", orientation: "landscape", style: { padding: 24, paddingBottom: 38 },
    }, createElement(PdfFanPlot, { geometry }), createElement(Text, {
      fixed: true, style: { position: "absolute", bottom: 12, fontSize: 7 },
    }, "Synthetic report footer")));
    const pages = await renderedPages(document);
    const endingLines = pages.flatMap(page => pageLines(page)
      .filter(line => line.text.startsWith("LEGEND-END-"))
      .map(line => ({ ...line, pageHeight: page.box!.height })));
    expect(endingLines.map(line => line.text)).toEqual(Array.from({ length: 5 }, (_, index) => `LEGEND-END-${index}`));
    for (const line of endingLines) expect(line.bottom).toBeLessThanOrEqual(line.pageHeight - 38 + 0.1);
  }, 30_000);

  it("repeats Top 10 column meanings and keeps multiline identities above every footer", async () => {
    const readings = Array.from({ length: 10 }, (_, index) => reading({
      readingId: `multiline-${index}`,
      cml: index === 0 ? `POINT-0\n${"\n".repeat(86)}TAIL-0` : `POINT-${index}\n${"L\n".repeat(35)}TAIL-${index}`,
    }));
    expect(readings.every(row => row.cml!.length <= 100)).toBe(true);
    const pages = await renderedPages(buildPdfDocument(snapshot(readings), null));
    const topPages = pages.filter(page => {
      const lines = pageLines(page);
      return lines.some(line => line.text.startsWith("POINT-") || line.text.startsWith("TAIL-")) &&
        !lines.some(line => line.text === "Master CML Register");
    });
    expect(topPages.length).toBeGreaterThan(1);
    const topText = topPages.flatMap(pageLines).map(line => line.text).join(" ");
    for (let index = 0; index < 10; index++) expect(topText).toContain(`TAIL-${index}`);
    for (const page of topPages) {
      const lines = pageLines(page);
      const text = lines.map(line => line.text).join(" ");
      expect(text).toContain("Top 10 unique CMLs");
      expect(text).toContain("Hist min/latest");
      expect(text).toContain("FlawCheck NDT Examination Report");
      const headerBottom = Math.max(...lines.filter(line => line.text === "Disposition").map(line => line.bottom));
      for (const line of lines.filter(line => line.text.startsWith("POINT-") || line.text.startsWith("TAIL-"))) {
        expect(line.top).toBeGreaterThanOrEqual(headerBottom);
        expect(line.bottom).toBeLessThanOrEqual(page.box!.height - 38 + 0.1);
      }
    }
    const registerPages = pages.filter(page => pageLines(page).some(line => line.text === "Master CML Register"));
    const registerText = registerPages.flatMap(pageLines).map(line => line.text).join(" ");
    for (let index = 0; index < 10; index++) expect(registerText).toContain(`TAIL-${index}`);
    for (const page of registerPages) {
      const lines = pageLines(page);
      const headerBottom = Math.max(...lines.filter(line => line.text === "Disp").map(line => line.bottom));
      for (const line of lines.filter(line => line.text.startsWith("POINT-") || line.text.startsWith("TAIL-"))) {
        expect(line.top).toBeGreaterThanOrEqual(headerBottom);
        expect(line.bottom).toBeLessThanOrEqual(page.box!.height - 38 + 0.1);
      }
    }
  }, 30_000);

  it.each([
    { layout: "one unbroken word", identity: "W".repeat(96) + "XYZY" },
    { layout: "nonbreaking spaces", identity: "WWWW\u00a0".repeat(19) + "WXYZY" },
  ])("keeps a 100-character identity with $layout inside both CML table columns", async ({ identity }) => {
    const pages = await renderedPages(buildPdfDocument(snapshot([reading({ cml: identity })]), null));
    for (const [heading, columnLabel] of [["Top 10 unique CMLs", "Disposition"], ["Master CML Register", "Disp"]]) {
      const tablePages = pages.map(pageLines).filter(lines => lines.some(line => line.text.startsWith(heading)));
      expect(tablePages.length).toBeGreaterThan(0);
      const identityLines = tablePages.flatMap(lines => {
        const columnHeading = lines.find(line => line.text === columnLabel);
        expect(columnHeading).toBeDefined();
        return lines.filter(line => /^[WXYZ\u00a0\u00ad-]+$/.test(line.text)).map(line => {
          expect(line.top).toBeGreaterThanOrEqual(columnHeading!.bottom);
          expect(line.right).toBeLessThanOrEqual(line.availableWidth + 0.1);
          return line.text;
        });
      });
      expect(identityLines.join("")).toBe(identity);
    }
  }, 30_000);

  it("preserves the final signature line when entered sign-off spans physical pages", async () => {
    const candidate = snapshot(multiPointReadings());
    const signature = "S\n".repeat(90) + "SIGNATURE-END";
    candidate.signOff = {
      name: "Synthetic Test Reviewer", certification: "TEST ONLY", date: "2026-12-08", signature,
    };
    expect(signature.length).toBeLessThanOrEqual(200);
    const pages = await renderedPages(buildPdfDocument(candidate, null));
    const signatureLines = pages.flatMap(page => pageLines(page)
      .filter(line => line.text === "S" || line.text === "SIGNATURE-END")
      .map(line => ({ ...line, pageHeight: page.box!.height })));
    expect(signatureLines).toHaveLength(91);
    expect(signatureLines.some(line => line.text === "SIGNATURE-END")).toBe(true);
    for (const line of signatureLines) {
      expect(line.top).toBeGreaterThanOrEqual(24);
      expect(line.bottom).toBeLessThanOrEqual(line.pageHeight - 38 + 0.1);
    }
    for (const page of pages) {
      const lines = pageLines(page);
      const firstValue = lines.find(line => line.text === "S" || line.text === "SIGNATURE-END");
      if (!firstValue) continue;
      expect(lines.some(line => /^Signature(?: \(continued\))?$/.test(line.text) && line.bottom <= firstValue.top)).toBe(true);
    }
    expect(pages.flatMap(pageLines).some(line => line.text === "Signature (continued)")).toBe(true);
    expect(pages.flatMap(pageLines).map(line => line.text).join(" ")).toContain("Report limits");
  }, 30_000);

  it("keeps each long sign-off field label with its complete value", async () => {
    const candidate = snapshot(multiPointReadings());
    candidate.signOff = {
      name: "Synthetic reviewer " + "long name ".repeat(16),
      certification: "TEST ONLY " + "qualification ".repeat(12),
      date: "2026-12-10", signature: "Synthetic signature " + "entered text ".repeat(12),
    };
    const pages = await renderedPages(buildPdfDocument(candidate, null));
    for (const [label, value] of [["Name", candidate.signOff.name], ["Certification", candidate.signOff.certification], ["Date", candidate.signOff.date], ["Signature", candidate.signOff.signature]]) {
      const relevant = pages.filter(page => pageLines(page).some(line => line.text === label));
      expect(relevant).toHaveLength(1);
      const lines = pageLines(relevant[0]);
      const text = lines.map(line => line.text).join(" ").replace(/\s+/g, " ");
      expect(text).toContain(value.trim().replace(/\s+/g, " "));
      expect(lines.find(line => line.text === label)!.bottom).toBeLessThan(lines.find(line => line.text.startsWith(value.split(" ")[0]))!.bottom);
    }
  }, 30_000);

  it.each([80, 200])("keeps an unbroken %i-character signature under its label and in the page", async length => {
    const candidate = snapshot(multiPointReadings());
    const signature = "W".repeat(length - 4) + "XYZY";
    candidate.signOff = { name: "Synthetic Reviewer", certification: "TEST ONLY", date: "2026-12-10", signature };
    const pages = await renderedPages(buildPdfDocument(candidate, null));
    const signatureLines = pages.flatMap(page => {
      const lines = pageLines(page);
      const fragments = lines.filter(line => /^[WXYZ\u00ad-]+$/.test(line.text.trim()));
      if (!fragments.length) return [];
      for (const line of fragments) {
        expect(lines.some(label => /^Signature(?: \(continued\))?$/.test(label.text) && label.bottom <= line.top)).toBe(true);
        expect(line.right).toBeLessThanOrEqual(line.availableWidth + 0.1);
        expect(line.bottom).toBeLessThanOrEqual(page.box!.height - 38 + 0.1);
      }
      return fragments.map(line => line.text.trim());
    });
    expect(signatureLines.join("")).toBe(signature);
  }, 30_000);

  it("does not let a valid multiline name push executive content behind blank pages", async () => {
    const candidate = snapshot(multiPointReadings());
    candidate.signOff = { name: "START" + "\n".repeat(185) + "NAME-END", certification: "TEST ONLY", date: "2026-12-10", signature: "Synthetic signature" };
    expect(candidate.signOff.name.length).toBeLessThanOrEqual(200);
    const pages = await renderedPages(buildPdfDocument(candidate, null));
    const firstText = pageLines(pages[0]).map(line => line.text).join(" ");
    expect(firstText).toContain("Inspector sign-off entered");
    expect(firstText).toContain("Population reconciliation");
    expect(firstText).not.toContain("NAME-END");
    const endingPage = pages.find(page => pageLines(page).some(line => line.text === "NAME-END"));
    expect(endingPage).toBeDefined();
    expect(pageLines(endingPage!).some(line => line.text === "Name (continued)")).toBe(true);
  }, 30_000);

  it("keeps triage column meanings on every page of a maximum-size crack review", async () => {
    const candidate = snapshot(multiPointReadings());
    candidate.indications = Array.from({ length: 50 }, (_, index) => ({
      id: `synthetic-${index}`, method: "MT", morphology: "linear", lengthMm: 2, widthMm: 0.2,
      count: 1, edgeSeparationMm: null, crackSuspect: true, verdict: "reject",
      citationId: "asme_b31_3_344_3_2", detail: "Synthetic inspector review.",
    }));
    const pages = await renderedPages(buildPdfDocument(candidate, null));
    const triagePages = pages.filter(page => pageLines(page).some(line => line.text === "MT"));
    expect(triagePages.length).toBeGreaterThan(1);
    expect(triagePages.flatMap(pageLines).filter(line => line.text === "MT")).toHaveLength(50);
    for (const page of triagePages) {
      const lines = pageLines(page);
      for (const label of ["Method", "Dimensions", "Verdict", "Clause reference"]) expect(lines.some(line => line.text === label)).toBe(true);
      for (const line of lines) expect(line.bottom).toBeLessThanOrEqual(page.box!.height - 12);
    }
  }, 30_000);

  it("retains colliding CML tails as distinct full fan identities and labels chart units", () => {
    const identities = ["Synthetic tank north / A1", "Synthetic tank south / A1"];
    const geometry = calcFanPlotGeometry(identities.map(cmlId => ({
      cmlId,
      points: [{ date: "2020-01-01", thicknessMm: 10 }, { date: "2024-01-01", thicknessMm: 9 }],
      tRequiredMm: 6.35,
      governingRateMmYr: 0.25,
    })), 700, 185, 0.1);
    const text = collectText(PdfFanPlot({ geometry })).join(" ");
    for (const identity of identities) expect(text).toContain(identity);
    expect(text).toContain("Thickness (mm)");
    expect(text).toContain("inspection / projection year");
  });

  it("renders all 480 matrix locations inside its frame at a useful cell size without changing input", () => {
    const readings = Array.from({ length: 480 }, (_, index) => reading({ readingId: `r-${index}`, cml: `TEST-${index}` }));
    const items = toHeatmapItems(readings);
    const original = structuredClone(items);
    const matrix = PdfHeatmap({ cmls: items, width: 360, height: 150 });
    const cells = nodes(matrix).filter(node => typeof node.props?.width === "number" && node.props?.opacity === 0.3);
    expect(cells).toHaveLength(480);
    for (const cell of cells) {
      const { x, y, width, height } = cell.props as { x: number; y: number; width: number; height: number };
      expect(width).toBeGreaterThanOrEqual(8);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + width).toBeLessThanOrEqual(360.01);
      expect(y + height).toBeLessThanOrEqual(150.01);
    }
    expect(items).toEqual(original);
    expect(collectText(matrix).join(" ")).toContain("480 locations");
    expect(collectText(matrix).join(" ")).toContain("Register-order");
  });

  it.each([5_000, 50_000])("fits every cell of a %i-point register in the printed viewBox", (count) => {
    const seed = toHeatmapItems([reading()])[0];
    const items = Array.from({ length: count }, (_, index) =>
      Object.freeze({ ...seed, cmlId: `POINT-${index}`, x: 17, y: 29 }));
    Object.freeze(items);
    const matrix = PdfHeatmap({ cmls: items, width: 360, height: 150 });
    const svg = (matrix.props.children as PdfNode[]).find(node => typeName(node.type) === "svg");
    expect(svg?.props).toMatchObject({ width: 360, height: 150 });
    const [left, top, viewWidth, viewHeight] = String(svg!.props!.viewBox).split(" ").map(Number);
    const cells = nodes(svg).filter(node => node.props?.opacity === 0.3);
    expect(cells).toHaveLength(count);
    const outside = cells.find(cell => {
      const { x, y, width, height } = cell.props as { x: number; y: number; width: number; height: number };
      return width <= 0 || height <= 0 || x < left - 0.01 || y < top - 0.01 ||
        x + width > left + viewWidth + 0.01 || y + height > top + viewHeight + 0.01;
    });
    expect(outside).toBeUndefined();
  });

  it("fits the Top 10 header and rows into the same complete printable width", () => {
    const doc = buildPdfDocument(snapshot(multiPointReadings()), null);
    const header = nodes(doc).find(node => collectText(node.props?.children).join(" ") === "Rank CML Hist min/latest Req P/S/G Valid ST/LT Gov/raw RL Flags Disposition");
    expect(header).toBeDefined();
    const widths = (header!.props!.children as PdfNode[]).map(cell => {
      const style = cell.props!.style as Array<{ width?: string }>;
      return Number.parseFloat(style.find(part => part.width)?.width ?? "0");
    });
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(100);
    expect(widths).toHaveLength(9);
  });

  it("keeps long source/point identities and every grouped register record", () => {
    const identities = Array.from({ length: 65 }, (_, index) => `Synthetic location ${index} / ${"long-identifier-".repeat(8)}${index}`);
    const candidate = snapshot(identities.map((cml, index) => reading({ readingId: `long-${index}`, cml })));
    candidate.sourceName = `synthetic-${"long-source-".repeat(12)}.csv`;
    const doc = buildPdfDocument(candidate, null);
    const register = (doc.props.children as PdfNode[]).find(page => collectText(page).includes("Master CML Register"));
    // These fixtures have no input line breaks. Remove the PDF's layout breaks when comparing the identities.
    const joinedText = (node: unknown) => collectText(node).map(text => text.replaceAll("\n", "")).join(" ");
    const text = joinedText(register);
    for (const identity of identities) expect(text).toContain(identity);
    expect(joinedText(doc)).toContain(candidate.sourceName);
  });
});

/**
 * Two readings per CML so at least one limiting series carries a positive
 * validated governing rate and a 2-point history — the fan-mount guard's
 * minimum fixture (the single-reading fixtures below exercise the fallback).
 */
function multiPointReadings(): ReadingResult[] {
  return [
    reading({ readingId: "r-a1", cml: "CML-01", date: "2024-06-01T00:00:00Z", tActualMm: 6.8 }),
    reading({ readingId: "r-a2", cml: "CML-01", date: "2025-06-01T00:00:00Z", tActualMm: 6.5 }),
    reading({
      readingId: "r-b1",
      cml: "CML-02",
      date: "2024-06-01T00:00:00Z",
      tActualMm: 5.9,
      verdict: "reject",
      rlYears: 0,
    }),
    reading({
      readingId: "r-b2",
      cml: "CML-02",
      date: "2025-06-01T00:00:00Z",
      tActualMm: 5.7,
      verdict: "reject",
      rlYears: 0,
    }),
  ];
}

describe("heatmap adapter (pure)", () => {
  it("lays readings on a dense row-major grid with verbatim values", () => {
    const readings = [
      reading({ readingId: "r-a", cml: "CML-01" }),
      reading({ readingId: "r-b", cml: "CML-02", verdict: "reject" }),
    ];
    const items = toHeatmapItems(readings);
    expect(items).toHaveLength(2);
    // cols = ceil(sqrt(2)) = 2 → item 0 at (1,1), item 1 at (2,1)
    expect(items[0]).toMatchObject({ cmlId: "CML-01", x: 1, y: 1, tActualMm: 6.5, verdict: "accept" });
    expect(items[1]).toMatchObject({ cmlId: "CML-02", x: 2, y: 1, verdict: "accept" });
  });

  it("deduplicates readings sharing a CML identity, keeping latest (prevents duplicate React keys in PDF)", () => {
    const readings = [
      reading({ readingId: "r-a1", cml: "CML-01", date: "2015-01-01", tActualMm: 6.8 }),
      reading({ readingId: "r-a2", cml: "CML-01", date: "2016-01-01", tActualMm: 6.5 }),
    ];
    const items = toHeatmapItems(readings);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ cmlId: "CML-01", tActualMm: 6.5 });
  });
});

describe("PDF vector tree (PDF-01/PDF-02/PDF-03)", () => {
  it("renders Svg/Path/Line/Circle/Rect vector primitives with zero Image nodes", () => {
    const doc = buildPdfDocument(
      snapshot(multiPointReadings()),
      {
        evaluatedAt: "2026-10-05T00:00:00Z",
        inputHash: "a".repeat(64),
        steps: [
          {
            step: "extraction" as const,
            model: null,
            promptTokens: null,
            completionTokens: null,
            latencyMs: null,
          },
          {
            step: "narrative" as const,
            model: null,
            promptTokens: null,
            completionTokens: null,
            latencyMs: null,
          },
        ],
      },
    );
    const names = flatten(doc);
    expect(names).toContain("document");
    expect(names).toContain("page");
    expect(names).toContain("text");
    // The fan plot actually MOUNTS on this fixture (CML-02 has a positive
    // validated governing rate and a 2-point history), so the vector
    // primitives are really present — not just absent-Image.
    expect(names).toContain("PdfFanPlot");
    expect(names).toContain("svg");
    expect(names).toContain("path");
    expect(names).toContain("line");
    expect(names).toContain("circle");
    expect(names).toContain("rect");
    expect(names).not.toContain("image");
  }, 30_000);

  it("labels the fan plot with the limiting CML identities and its caption", () => {
    const doc = buildPdfDocument(snapshot(multiPointReadings()), null);
    const texts = collectText(doc).join(" ");
    expect(texts).toContain("Degradation fan — limiting CMLs on one scale");
    expect(texts).toContain("Limiting CML degradation fan");
    // Legend identities — both limiting CMLs, worst (CML-02) included.
    expect(texts).toContain("CML-01");
    expect(texts).toContain("CML-02");
    expect(texts).toContain("2 limiting CMLs by historical minimum");
    expect(texts).toContain("Master CML Register");
    expect(texts).toContain("Population reconciliation");
  }, 30_000);

  it("falls back to the no-positive-rate message instead of a chart when no limiting CML has a validated rate", () => {
    // Single reading per CML — no 2-point history, so the fan-mount guard
    // fails exactly like the old single-series trend guard did.
    const doc = buildPdfDocument(
      snapshot([
        reading({ readingId: "r-a", cml: "CML-01" }),
        reading({
          readingId: "r-b",
          cml: "CML-02",
          tActualMm: 5.9,
          verdict: "reject",
          rlYears: 0,
        }),
      ]),
      null,
    );
    const texts = collectText(doc).join(" ");
    expect(texts).toContain(
      "No positive validated corrosion rate is available for any limiting CML",
    );
    expect(texts).toContain("would imply a guarantee the measurements do not support");
    // The fan never mounts — the page-1 heatmap's Svg is still present, so
    // assert on the fan component itself, which appears only when mounted.
    expect(flatten(doc)).not.toContain("PdfFanPlot");
  }, 30_000);

  it("produces real %PDF bytes with the analytics mounted", async () => {
    const buf = await renderToBuffer(
      buildPdfDocument(snapshot(multiPointReadings()), null),
    );
    expect(buf.subarray(0, 4).toString("latin1")).toBe("%PDF");
  }, 60_000);

  it("keeps getTop10Worst intact (existing phase-06 contract)", () => {
    const readings = [
      reading({ readingId: "r-a", cml: "CML-01", rlYears: 20 }),
      reading({ readingId: "r-b", cml: "CML-02", verdict: "reject", rlYears: 0 }),
    ];
    const top10 = getTop10Worst(readings);
    expect(top10).toHaveLength(2);
    expect(top10[0].readingId).toBe("r-b");
  });
});

describe("clause/threshold reference block (Phase 09, pure)", () => {
  it("states each governing rule ONCE with a citation composed from citations.json", () => {
    const lines = buildClauseReferenceLines(METADATA.tStructural, METADATA.gaugeUncertainty);
    expect(lines.map((l) => l.rule)).toEqual([
      "Required thickness",
      "Verdict bands",
      "Corrosion rate",
      "Remaining life",
    ]);
    // Cite-don't-quote: every citation is composed by citationRef from
    // citations.json — none is a typed clause string.
    expect(lines[0]).toMatchObject({
      text: expect.stringContaining("t_required = max(t_pressure, t_structural)"),
      citation: "API 574 §10.5.1.4",
    });
    expect(lines[1].citation).toBe("API 570 §7.6");
    expect(lines[2].citation).toBe("API 570 §7.1.2");
    expect(lines[3].citation).toBe("API 570 §7.2");
  });

  it("derives verdict-band boundaries from the evaluation's OWN metadata, never a demo literal", () => {
    // This fixture's tStructural is 6.35 (not the WBT-S6 demo 19.85), so the
    // block must print 6.35/6.45 — a hardcoded demo literal would be wrong here.
    const bands = buildClauseReferenceLines(METADATA.tStructural, METADATA.gaugeUncertainty)[1].text;
    expect(bands).toContain("FAIL below 6.35 mm");
    expect(bands).toContain("RE-CHECK 6.35 through 6.45 mm inclusive");
    expect(bands).toContain("ACCEPT only above 6.45 mm with no active anomaly. An active anomaly moves an otherwise acceptable reading to RE-CHECK.");
    expect(bands).not.toContain("19.85");
    expect(bands).not.toContain("19.95");
  });

  it("preserves boundary precision used by the engine", () => {
    const bands = buildClauseReferenceLines(6.350001, 0.1)[1].text;
    expect(bands).toContain("FAIL below 6.350001 mm; RE-CHECK 6.350001 through 6.450001 mm");
  });

  it("carries the criteria thresholds and the remaining-life clamp, not JSX literals", () => {
    const lines = buildClauseReferenceLines(METADATA.tStructural, METADATA.gaugeUncertainty);
    // ut-criteria.json corrosion_rate_validation: minimum_short_term_interval_
    // years 0.25 and gauge_deadband_mm 0.1 — pinned as literals per the
    // Phase-8 anti-self-reference rule.
    expect(lines[2].text).toContain("0.25 yr");
    expect(lines[2].text).toContain("0.1 mm gauge deadband");
    expect(lines[3].text).toContain("RL = (t_actual - t_required) / CR_governing");
    expect(lines[3].text).toContain("clamped to 0.0 yr");
    expect(lines[3].text).toContain("N/A");
  });

  it("uses computed pressure-governing thickness and canonical uncertainty on both PDF pages", () => {
    const candidate = snapshot([reading({ tPressureMm: 7.5, tStructuralMm: 6.35, tRequiredMm: 7.5, tActualMm: 7.55 })]);
    candidate.units.metadata = "in";
    candidate.metadata = {
      ...METADATA, od: METADATA.od / 25.4, tNominal: METADATA.tNominal / 25.4,
      tStructural: METADATA.tStructural / 25.4, gaugeUncertainty: 0.1 / 25.4,
    };
    const text = collectText(buildPdfDocument(candidate, null)).join(" ");
    expect(text.match(/FAIL below 7\.50 mm; RE-CHECK 7\.50 through 7\.60 mm/g)).toHaveLength(2);
    expect(text).toContain(METADATA.od.toFixed(1));
  });
});
