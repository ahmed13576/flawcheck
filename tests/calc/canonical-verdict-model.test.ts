import { expect, it } from "vitest";
import { verdictBand } from "@/lib/calc/verdicts";

it("matches the integer band model around canonical boundaries", () => {
  const names = ["reject", "re_check", "accept"];
  for (const required of [0, 1, 123456, 12345678, 1000000000]) {
    for (const uncertainty of [0, 1, 100000]) {
      const upper = required + uncertainty;
      for (const actual of [required - 1, required, required + 1, upper - 1, upper, upper + 1]) {
        const expected = actual < required ? 0 : actual <= upper ? 1 : 2;
        expect(verdictBand(actual / 1e6, required / 1e6, uncertainty / 1e6)).toBe(names[expected]);
      }
    }
  }
});
