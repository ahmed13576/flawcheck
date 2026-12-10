import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import type { Page, TestInfo } from "@playwright/test";
import { test, expect, button, field, upload, metadata, evaluate, sample, sign, header } from "./fixtures";

// This renderer uses standard fonts and hex text in Flate streams. Check the
// actual artifact, including continuation pages, rather than its React tree.
function pdfText(bytes: Buffer): string {
  const streams = [...bytes.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)]
    .flatMap(match => { try { return [inflateSync(Buffer.from(match[1], "latin1")).toString("latin1")]; } catch { return []; } });
  return streams.flatMap(stream => [...stream.matchAll(/<([0-9a-f]+)>/gi)]
    .map(match => Buffer.from(match[1], "hex").toString("latin1"))).join("");
}
const compact = (text: string) => text.replace(/[^a-z0-9]/gi, "").toLowerCase();

async function download(page: Page, info: TestInfo, label: string, name: string) {
  // The report client allows 30 seconds for its full-register export. The
  // ordinary 12-second action budget must not truncate that product contract.
  const started = performance.now();
  const pending = page.waitForEvent("download", { timeout: 35_000 });
  await button(page, label).click();
  const result = await pending;
  const path = info.outputPath(name);
  await result.saveAs(path);
  await info.attach(name, { path, contentType: name.endsWith("pdf") ? "application/pdf" : "text/csv" });
  await info.attach(`${name}-duration`, { body: Buffer.from(JSON.stringify({ milliseconds: Math.round(performance.now() - started) })), contentType: "application/json" });
  return readFile(path);
}

async function artifacts(page: Page, info: TestInfo, count: number) {
  const csv = await download(page, info, "Download CSV", "canonical.csv");
  const pendingPayload = page.waitForRequest(request => request.url().endsWith("/api/report/pdf") && request.method() === "POST");
  const pdf = await download(page, info, "Download PDF", "report.pdf");
  const request = await pendingPayload;
  await writeFile(info.outputPath("report-input.json"), JSON.stringify(request.postDataJSON(), null, 2));
  const rows = csv.toString("utf8").trim().split("\n").slice(1);
  expect(rows).toHaveLength(count);
  const text = compact(pdfText(pdf));
  for (const row of rows) expect(text, `PDF covers CML ${row.split(",")[0]}`).toContain(compact(row.split(",")[0]));
  expect(text).toContain(compact("Report limits"));
  expect(text).toContain(compact("identity or credentials"));
  expect(text).toContain(compact("Clause and threshold reference"));
  const digest = createHash("sha256").update(csv).digest("hex");
  expect(text).toContain(digest);
  await info.attach("coverage-and-digest", { body: Buffer.from(JSON.stringify({ cmlCount: count, digest, pdfBytes: pdf.length }, null, 2)), contentType: "application/json" });
  return { text, csv, digest };
}

async function printArtifact(page: Page, info: TestInfo, name: string) {
  await page.emulateMedia({ media: "print" });
  const report = page.getByRole("article", { name: "Printable inspection report", exact: true });
  await expect(page.locator("html")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
  await expect(report).toHaveCSS("page", "folio-report");
  await expect(report.locator("thead").first()).toHaveCSS("display", "table-header-group");
  await expect(report.locator("table").first()).toHaveCSS("min-width", "0px");
  await expect(report.getByLabel("Verdict glossary", { exact: true })).toHaveCSS("break-inside", "avoid");
  const path = info.outputPath(name);
  await page.pdf({ path, preferCSSPageSize: true, printBackground: true });
  await info.attach(name, { path, contentType: "application/pdf" });
  await page.emulateMedia({ media: "screen" });
}

test("ordinary long-label report preserves unknown history, quality flags and entered sign-off", async ({ page }, info) => {
  // Stay within the supported 100-character point identity contract.
  const longName = "Synthetic long component " + "segment ".repeat(8);
  const csv = header + [
    `L-2020,${longName},A1,12,2020-01-01`,
    `L-2024,${longName},A1,10,2024-01-01`,
    "U-2024,Synthetic unknown history,B1,10,2024-01-01",
    "Q-2020,Synthetic quality warning,C1,10,2020-01-01",
    "Q-2024,Synthetic quality warning,C1,11,2024-01-01",
  ].join("\n") + "\n";
  await page.goto("/");
  await upload(page, csv, "synthetic-long-source-" + "detail-".repeat(18) + ".csv");
  await metadata(page);
  await evaluate(page);
  await button(page, /^04\s*Report$/).click();
  await expect(button(page, "Download PDF")).toBeDisabled();
  await printArtifact(page, info, "draft-print.pdf");
  await sign(page);
  const name = "Synthetic reviewer " + "long name ".repeat(16);
  const certification = "TEST ONLY " + "qualification ".repeat(12);
  const signature = "Synthetic signature " + "entered text ".repeat(12);
  await field(page, "Name required").fill(name);
  await field(page, "Certification required").fill(certification);
  await field(page, "Signature required").fill(signature);
  const { text, csv: canonical } = await artifacts(page, info, 3);
  for (const value of [name, certification, signature, longName, "No validated rate", "NOHIST", "INC"])
    expect(text).toContain(compact(value));
  expect(canonical.toString()).toContain("measurement_inconsistency");
  await printArtifact(page, info, "entered-signoff-print.pdf");
  await info.attach("long-label-report", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("subset report retains canonical digest and every CML with readable continuation pages", async ({ page }, info) => {
  await sample(page);
  await button(page, /^04\s*Report$/).click();
  await sign(page);
  const { digest, text } = await artifacts(page, info, 40);
  expect(digest).toBe("fd783345837ca88affaef25674d2cc541c4ee9bfe6e203d6c921edb8aa86f47e");
  expect(text).toContain(compact("420 readings across 40 inspection points"));
  await button(page, "Next").click();
  await expect(page.getByText("Showing 51–100 of 420", { exact: true })).toBeVisible();
  await printArtifact(page, info, "selected-measurement-page-print.pdf");
  await expect(page.getByText(/The browser prints this page of measurements/)).toBeVisible();
  await page.goto("/report");
  await expect(page.getByRole("heading", { name: "FlawCheck Inspection Report", exact: true })).toBeVisible();
  await printArtifact(page, info, "direct-report-print.pdf");
});

test("full benchmark PDF retains all 480 CMLs, canonical bytes and its warning", async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.goto("/");
  await button(page, "Load full register (scale demo)").click();
  await evaluate(page);
  const canonical = await download(page, info, "Download Canonical CSV", "results.csv");
  await button(page, /^04\s*Report$/).click();
  await sign(page);
  const { csv, text } = await artifacts(page, info, 480);
  expect(csv.equals(canonical)).toBe(true);
  expect(text).toContain(compact("4912 readings across 480 inspection points"));
  expect(text).toContain(compact("nine groups"));
  expect(text).toContain(compact("Register-order CML severity matrix"));
});

test("multilingual report downloads preserve input and unsupported glyphs offer browser printing", async ({ page }, info) => {
  const csv = header + [
    "J-2020,配管A,A1,12,2020-01-01",
    "J-2024,配管A,A1,11,2024-01-01",
    "R-2024,Труба,B1,10,2024-01-01",
  ].join("\n") + "\n";
  await page.goto("/");
  await upload(page, csv, "検査記録.csv");
  await metadata(page);
  await evaluate(page);
  await button(page, /^04\s*Report$/).click();
  await sign(page);
  await field(page, "Name required").fill("田中 明");
  await field(page, "Certification required").fill("試験専用");
  await field(page, "Signature required").fill("Ирина");
  const pendingPayload = page.waitForRequest(request => request.url().endsWith("/api/report/pdf") && request.method() === "POST");
  const pdf = await download(page, info, "Download PDF", "unicode-report.pdf");
  await writeFile(info.outputPath("unicode-input.json"), JSON.stringify((await pendingPayload).postDataJSON(), null, 2));
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
  await expect(field(page, "Name required")).toHaveValue("田中 明");
  await expect(field(page, "Signature required")).toHaveValue("Ирина");
  const canonical = (await download(page, info, "Download CSV", "unicode-canonical.csv")).toString("utf8");
  expect(canonical).toContain("配管A / A1");
  expect(canonical).toContain("Труба / B1");

  await field(page, "Signature required").fill("😀");
  const response = page.waitForResponse(result => result.url().endsWith("/api/report/pdf") && result.request().method() === "POST");
  await button(page, "Download PDF").click();
  expect((await response).status()).toBe(422);
  await expect(page.getByRole("alert").filter({ hasText: /Use Print report to save a PDF/ })).toBeVisible();
  await expect(button(page, "Print report")).toBeEnabled();
  await expect(button(page, "Retry PDF download")).toBeEnabled();
  await field(page, "Signature required").fill("Ирина");
  await download(page, info, "Retry PDF download", "unicode-recovered.pdf");
  await expect(page.getByRole("alert").filter({ hasText: /cannot be preserved in the downloaded PDF/ })).toHaveCount(0);
});

for (const [label, separator] of [["tab", "\t"], ["soft hyphen", "\u00ad"]]) {
test(`lossy ${label} cannot collapse distinct identities in a downloaded report`, async ({ page }, info) => {
  const identity = `Pump${separator}A`;
  const csv = header + ["ONE,PumpA,A1,12,2024-01-01", `TWO,${identity},A1,11,2024-01-01`].join("\n") + "\n";
  await page.goto("/");
  await upload(page, csv, "synthetic-tab-identity.csv");
  await metadata(page);
  await evaluate(page);
  await button(page, /^04\s*Report$/).click();
  await sign(page);
  const canonical = await download(page, info, "Download CSV", "control-identities.csv");
  expect(canonical.toString()).toContain(`${identity} / A1`);
  expect(canonical.toString()).toContain("PumpA / A1");
  const pending = page.waitForResponse(response => response.url().endsWith("/api/report/pdf"));
  await button(page, "Download PDF").click();
  expect((await pending).status()).toBe(422);
  await expect(page.getByRole("alert").filter({ hasText: /Use Print report to save a PDF/ })).toBeVisible();
  await expect(button(page, "Print report")).toBeEnabled();
  await expect(button(page, "Retry PDF download")).toBeEnabled();
  await info.attach("control-character-guidance", { body: await page.screenshot(), contentType: "image/png" });
});
}
