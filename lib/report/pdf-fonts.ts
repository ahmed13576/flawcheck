import { Font } from "@react-pdf/renderer";
import path from "node:path";
import type { ReportSnapshot } from "@/lib/report/session-snapshot";
import type { ReportAudit } from "@/lib/report/audit";
import { PDF_UNSUPPORTED_CHARACTERS_MESSAGE } from "@/lib/report/pdf-export-error";
import glyphAliases from "@/assets/report-fonts/glyph-aliases.json";

const UNICODE_FAMILY = "FlawCheckUnicode";
export const PDF_BODY_FONTS = ["Helvetica", UNICODE_FAMILY];
export const PDF_MONO_FONTS = ["Courier", UNICODE_FAMILY];
export const PDF_BOLD_FONTS = ["Helvetica-Bold", UNICODE_FAMILY];

// A licensed, static application asset. No system fonts or remote font fetches.
Font.register({
  family: UNICODE_FAMILY,
  src: path.join(process.cwd(), "assets/report-fonts/FlawCheckUnicode-Regular.ttf"),
});

export class UnsupportedPdfCharactersError extends Error {
  constructor() {
    super(PDF_UNSUPPORTED_CHARACTERS_MESSAGE);
    this.name = "UnsupportedPdfCharactersError";
  }
}

/** Check only text actually rendered by this aggregate PDF, without changing
 * source data, canonical CSV, or browser-print output. Check unique code points
 * once per request; Font.load retains its parsed, bundled font between calls. */
export async function assertReportPdfGlyphCoverage(snapshot: ReportSnapshot, audit: ReportAudit | null | undefined): Promise<void> {
  const descriptors = PDF_BODY_FONTS.map(fontFamily => ({ fontFamily }));
  await Promise.all(descriptors.map(descriptor => Font.load(descriptor)));
  const fonts = descriptors.map(descriptor => Font.getFont(descriptor).data);
  // Pick one stable encoding per shared fallback glyph before touching fontkit's
  // glyph cache. A rejected compatibility alias must not affect later reports.
  const disallowedAliases = new Set<number>();
  for (const group of glyphAliases) {
    const fallbackOnly = group.filter(codePoint => !fonts[0]?.hasGlyphForCodePoint(codePoint));
    const canonical = fallbackOnly.find(codePoint => {
      const character = String.fromCodePoint(codePoint);
      return character.normalize("NFKC") === character;
    }) ?? fallbackOnly[0];
    for (const codePoint of fallbackOnly) if (codePoint !== canonical) disallowedAliases.add(codePoint);
  }
  const strings = [
    snapshot.sourceName,
    snapshot.evaluatedAt.slice(0, 10),
    ...snapshot.readings.flatMap(reading => [reading.cml ?? reading.location, reading.date]),
    ...Object.values(snapshot.signOff ?? {}),
    ...(audit?.steps.map(step => step.model ?? "") ?? []),
  ];
  const checked = new Set<number>();
  const fallbackGlyphs = new Map<number, number>();
  for (const text of strings) {
    // The renderer drops tabs, bare CR and soft hyphens, joining distinct names.
    // LF and CRLF retain a visible line break. Reject without rewriting data.
    if (/\t|\r(?!\n)|\u00ad/u.test(text)) throw new UnsupportedPdfCharactersError();
    for (const character of text) {
      const codePoint = character.codePointAt(0)!;
      if (checked.has(codePoint) || character === "\n" || character === "\r") continue;
      checked.add(codePoint);
      const selectedFont = fonts.find(font => font?.hasGlyphForCodePoint(codePoint));
      if (!selectedFont) throw new UnsupportedPdfCharactersError();
      if (selectedFont !== fonts[0]) {
        if (disallowedAliases.has(codePoint)) throw new UnsupportedPdfCharactersError();
        const glyph = selectedFont.glyphForCodePoint(codePoint);
        const previous = fallbackGlyphs.get(glyph.id);
        // PDFKit's ToUnicode table is keyed by subset glyph ID. Fontkit also
        // caches the first code point on shared glyphs across report requests.
        if ((previous !== undefined && previous !== codePoint) ||
            glyph.codePoints.length !== 1 || glyph.codePoints[0] !== codePoint) {
          throw new UnsupportedPdfCharactersError();
        }
        fallbackGlyphs.set(glyph.id, codePoint);
      }
    }
  }
}
