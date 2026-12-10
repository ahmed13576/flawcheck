import { describe, expect, it } from "vitest";
import { cloneElement, createElement } from "react";
import { Document, Font, Page, Text, renderToBuffer } from "@react-pdf/renderer";
import { inflateSync } from "node:zlib";
import path from "node:path";
import { buildPdfDocument } from "@/components/report/pdf-document";
import { assertReportPdfGlyphCoverage, UnsupportedPdfCharactersError } from "@/lib/report/pdf-fonts";
import type { ReportSnapshot } from "@/lib/report/session-snapshot";
import type { ReportAudit } from "@/lib/report/audit";
import { ReportPdfRequestSchema } from "@/lib/report/snapshot-schema";
import { snapshotToCanonicalCsv } from "@/lib/report/canonical-csv";

function unicodeMaps(bytes: Buffer): string {
  return [...bytes.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .flatMap(match => {
      try { return [inflateSync(Buffer.from(match[1], "latin1")).toString("latin1")]; }
      catch { return []; }
    }).filter(stream => stream.includes("begincmap")).join("\n").toLowerCase();
}

function snapshot(): ReportSnapshot {
  return {
    evaluatedAt: "2026-12-09T00:00:00Z", sourceName: "测试-Ирина.csv", units: { csvThickness: "mm", metadata: "mm" },
    metadata: { od: 219.1, tNominal: 10.31, fca: 1, tStructural: 6.35, designCode: "ASME B31.3 — 2024 Edition", pipeClass: 2,
      gaugeUncertainty: 0.1, pressureUnit: "MPa", designPressure: 3.5, allowableStress: 138, e: 1, w: 1, y: 0.4, formula: "asme_b31_3_straight_pipe" },
    summary: { total: 2, locations: 1, accept: 2, reCheck: 0, fail: 0 },
    readings: ["2020-01-01", "2024-01-01"].map((date, index) => ({
      readingId: `synthetic-${index}`, location: "管道", cml: "管道 / 田中明", date, tActualMm: 10 - index,
      tPressureMm: 4.2, tStructuralMm: 6.35, tRequiredMm: 6.35, crLtMmYr: 0.25, crStMmYr: null,
      rawCrLtMmYr: 0.25, rawCrStMmYr: null, crGoverningMmYr: 0.25, rlYears: 10.6,
      nextInspection: null, flags: [], verdict: "accept", citations: ["api574_10_5_1_4"],
    })),
    indications: [], notes: "Not rendered in aggregate PDF", signOff: {
      name: "田中明", certification: "TEST ONLY", date: "2026-12-09", signature: "Ирина",
    },
  };
}

const audit: ReportAudit = { evaluatedAt: "2026-12-09T00:00:00Z", inputHash: "a".repeat(64), steps: [
  { step: "extraction", model: "测试", promptTokens: 1, completionTokens: 1, latencyMs: 1 },
  { step: "narrative", model: null, promptTokens: null, completionTokens: null, latencyMs: null },
] };

describe("bundled report Unicode font coverage", () => {
  it.each(["\t", "\r", "\u00ad"])("rejects a disappearing character %j without changing input or CSV identities", async separator => {
    const candidate = snapshot();
    candidate.readings[0].cml = "PumpA";
    candidate.readings[1].cml = `Pump${separator}A`;
    candidate.signOff!.signature = `First${separator}Second`;
    const original = structuredClone(candidate);
    const csv = snapshotToCanonicalCsv(candidate);
    expect(ReportPdfRequestSchema.safeParse({ snapshot: candidate, audit }).success).toBe(true);
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).rejects.toBeInstanceOf(UnsupportedPdfCharactersError);
    expect(candidate).toEqual(original);
    expect(snapshotToCanonicalCsv(candidate)).toBe(csv);
    expect(csv).toContain(`Pump${separator}A`);
  });

  it.each(["\n", "\r\n"])("preserves supported line endings %j as separate rendered signature lines", async separator => {
    const candidate = snapshot();
    candidate.signOff!.signature = `First${separator}Second`;
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).resolves.toBeUndefined();
    type LayoutNode = { lines?: Array<{ string: string }>; children?: LayoutNode[] };
    let layout: LayoutNode | undefined;
    await renderToBuffer(cloneElement(buildPdfDocument(candidate, audit), { onRender: (data: unknown) => {
      layout = (data as { _INTERNAL__LAYOUT__DATA_: LayoutNode })._INTERNAL__LAYOUT__DATA_;
    } }));
    const lines: string[] = [];
    function visit(node: LayoutNode) {
      lines.push(...(node.lines?.map(line => line.string) ?? []));
      node.children?.forEach(visit);
    }
    expect(layout).toBeDefined();
    visit(layout!);
    // Textkit may retain the CR control at the end of a CRLF line; the
    // following word must still be a separate rendered line, not concatenated.
    expect(lines.some(line => /^First\r?$/.test(line))).toBe(true);
    expect(lines).toContain("Second");
    expect(lines).not.toContain("FirstSecond");
    expect(candidate.signOff!.signature).toBe(`First${separator}Second`);
  }, 30_000);

  it("rejects a compatibility alias before it can change a later report's ordinary character mapping", async () => {
    const alias = snapshot();
    alias.sourceName = "synthetic.csv";
    alias.readings.forEach(reading => { reading.cml = "CML"; });
    alias.signOff!.name = "Synthetic";
    alias.signOff!.signature = "⽥";
    await expect(assertReportPdfGlyphCoverage(alias, null)).rejects.toBeInstanceOf(UnsupportedPdfCharactersError);
    await expect(assertReportPdfGlyphCoverage(snapshot(), audit)).resolves.toBeUndefined();
  });

  it("renders CJK and Cyrillic into an actual PDF with Unicode character mappings", async () => {
    const candidate = snapshot();
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).resolves.toBeUndefined();
    const bytes = await renderToBuffer(buildPdfDocument(candidate, audit));
    expect(bytes.subarray(0, 4).toString("latin1")).toBe("%PDF");
    const maps = unicodeMaps(bytes);
    for (const character of new Set("测试管道田中明Ирина")) {
      expect(maps, `ToUnicode mapping for ${character}`).toContain(`<${character.codePointAt(0)!.toString(16).padStart(4, "0")}>`);
    }
  }, 30_000);

  it("rejects covered aliases whose shared glyph cannot preserve both Unicode values", async () => {
    const fontPath = path.join(process.cwd(), "assets/report-fonts/FlawCheckUnicode-Regular.ttf");
    const renderAlias = async (family: string, text: string) => {
      Font.register({ family, src: fontPath });
      return unicodeMaps(await renderToBuffer(createElement(Document, null,
        createElement(Page, null, createElement(Text, { style: { fontFamily: ["Helvetica", family] } }, text)))));
    };
    // A fresh single alias is representable; the pair loses one code point in
    // the actual renderer because its ToUnicode table is indexed by glyph ID.
    expect(await renderAlias("AliasEvidenceSingle", "⽥")).toContain("<2f65>");
    const combined = await renderAlias("AliasEvidenceCombined", "田 ⽥");
    expect(combined).toContain("<7530>");
    expect(combined).not.toContain("<2f65>");
    const candidate = snapshot();
    candidate.signOff!.signature = "田 ⽥";
    expect(ReportPdfRequestSchema.safeParse({ snapshot: candidate, audit }).success).toBe(true);
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).rejects.toBeInstanceOf(UnsupportedPdfCharactersError);
  }, 30_000);

  it("rejects conflicting glyph aliases across separately rendered fields", async () => {
    const candidate = snapshot();
    candidate.sourceName = "田.csv";
    candidate.signOff!.signature = "⽥";
    expect(ReportPdfRequestSchema.safeParse({ snapshot: candidate, audit }).success).toBe(true);
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).rejects.toBeInstanceOf(UnsupportedPdfCharactersError);
  });

  it("rejects an alias alone when the cached glyph already carries another Unicode value", async () => {
    await renderToBuffer(buildPdfDocument(snapshot(), audit)); // caches 田
    const candidate = snapshot();
    candidate.readings.forEach(reading => { reading.cml = "CML"; });
    candidate.signOff!.name = "Synthetic";
    candidate.signOff!.signature = "⽥";
    expect(ReportPdfRequestSchema.safeParse({ snapshot: candidate, audit }).success).toBe(true);
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).rejects.toBeInstanceOf(UnsupportedPdfCharactersError);
  }, 30_000);

  it.each(["source", "identity", "location fallback", "name", "certification", "signature", "model"])(
    "rejects an unsupported character in rendered %s without disclosing entered text", async field => {
      const candidate = snapshot();
      const invalid = "Synthetic \u{1f9ea}";
      const candidateAudit = structuredClone(audit);
      if (field === "source") candidate.sourceName = invalid;
      if (field === "identity") candidate.readings[0].cml = invalid;
      if (field === "location fallback") { candidate.readings[0].cml = undefined; candidate.readings[0].location = invalid; }
      if (field === "name" || field === "certification" || field === "signature") candidate.signOff![field] = invalid;
      if (field === "model") candidateAudit.steps[0].model = invalid;
      await expect(assertReportPdfGlyphCoverage(candidate, candidateAudit)).rejects.toBeInstanceOf(UnsupportedPdfCharactersError);
      await expect(assertReportPdfGlyphCoverage(candidate, candidateAudit)).rejects.not.toThrow(invalid);
    },
  );

  it("does not reject unsupported characters in fields absent from the aggregate PDF", async () => {
    const candidate = snapshot();
    candidate.notes = "Unused \u{1f9ea}";
    candidate.readings[0].readingId = "Unused \u{1f9ea}";
    candidate.readings[0].location = "Unused \u{1f9ea}"; // cml supplies the displayed identity
    await expect(assertReportPdfGlyphCoverage(candidate, audit)).resolves.toBeUndefined();
  });
});
