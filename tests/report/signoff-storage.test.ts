import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  REPORT_SIGN_OFF_KEY,
  readReportSignOff,
  writeReportSignOff,
  type ReportSignOff,
} from "@/lib/report/session-snapshot";

const SIGN_OFF: ReportSignOff = {
  name: "A. Inspector",
  certification: "ASME 510",
  date: "2026-11-13",
  signature: "A. Inspector",
};

let backing: Map<string, string>;

beforeEach(() => {
  backing = new Map();
  (globalThis as { sessionStorage?: unknown }).sessionStorage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
    clear: () => {
      backing.clear();
    },
  };
});

afterEach(() => {
  delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
});

describe("shared sign-off storage", () => {
  it("round-trips all four fields under the one report key", () => {
    writeReportSignOff(SIGN_OFF);
    expect(backing.get(REPORT_SIGN_OFF_KEY)).toBe(JSON.stringify(SIGN_OFF));
    expect(readReportSignOff()).toEqual(SIGN_OFF);
  });

  it("degrades corrupt payloads to null", () => {
    backing.set(REPORT_SIGN_OFF_KEY, "{not json");
    expect(readReportSignOff()).toBeNull();
    backing.set(REPORT_SIGN_OFF_KEY, JSON.stringify({ name: "only" }));
    expect(readReportSignOff()).toBeNull();
  });
});
