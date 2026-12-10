const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** Layout delimiters only: keep every entered character and existing whitespace.
 * The PDF renderer can otherwise place an unbroken token beyond its column,
 * and automatic hyphenation can insert punctuation into an identifier. */
export function wrapPdfText(text: string, tokenWidth: number): string {
  // Textkit breaks on ASCII spaces, not every Unicode whitespace character.
  return text.replace(/[^ \r\n]+/gu, token => {
    const units = Array.from(graphemes.segment(token), part => part.segment);
    const lines: string[] = [];
    for (let index = 0; index < units.length; index += tokenWidth) lines.push(units.slice(index, index + tokenWidth).join(""));
    return lines.join("\n");
  });
}

export const noPdfHyphenation = (word: string): string[] => [word];
