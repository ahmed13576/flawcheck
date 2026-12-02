import { test as base, expect, type Page, type TestInfo } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export { expect };
let clientNumber = 0;
export const test = base.extend<{ diagnostics: void }>({
  diagnostics: [async ({ page, context, baseURL }, use, testInfo) => {
    // Documentation-range synthetic addresses isolate the real per-client limiter.
    // They confer no bypass; the normal global limit remains active.
    await context.setExtraHTTPHeaders({ "x-test-client": `192.0.2.${++clientNumber}` });
    const log: string[] = [];
    const errors: string[] = [];
    const external: string[] = [];
    page.on("console", msg => log.push(`${msg.type()}: ${msg.text()}`));
    page.on("pageerror", error => errors.push(error.message));
    // Browser-side provider traffic is forbidden too; server generation is disabled.
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.protocol === "http:" || url.protocol === "https:") {
        if (url.origin !== new URL(baseURL!).origin) {
          external.push(url.origin + url.pathname);
          return route.abort();
        }
      }
      return route.continue();
    });
    await use();
    await testInfo.attach("browser-log", { body: Buffer.from([...log, ...errors, ...external].join("\n")), contentType: "text/plain" });
    expect(errors, "uncaught browser errors").toEqual([]);
    expect(external, "unexpected external browser requests").toEqual([]);
  }, { auto: true }],
});

// Authored expressly for automated verification. No real inspection or sign-off.
export const header = "Reading_ID,Tank,Grid_Position,Measured_Thickness_mm,Measurement_Date\n";
export const syntheticCsv = header + [
  "TEST-A-2020,Synthetic pipe,A1,12,2020-01-01",
  "TEST-A-2022,Synthetic pipe,A1,11,2022-01-01",
  "TEST-A-2024,Synthetic pipe,A1,10,2024-01-01",
  "TEST-B-2024,Synthetic pipe,B1,1,2024-01-01",
].join("\n") + "\n";
export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name, exact: true });
export const field = (page: Page, name: string) => page.getByRole("textbox", { name, exact: true });
export async function upload(page: Page, text = syntheticCsv, name = "synthetic-test-only.csv") {
  await page.locator("input[type=file]").setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(text) });
}
export async function metadata(page: Page) {
  for (const [name, value] of [["Outer diameter (OD)", "219.1"], ["Nominal thickness (t-nom)", "25"], ["Structural min thickness", "2"], ["Gauge uncertainty (± mm)", "0.2"], ["Design pressure (P, MPa)", "0.05"], ["Allowable stress (S, MPa)", "138"]]) await field(page, name).fill(value);
  await page.getByRole("combobox", { name: "Piping Class", exact: true }).selectOption({ label: "Class 2" });
}
export async function evaluate(page: Page) {
  await button(page, "Run evaluation").click();
  await expect(page.getByRole("heading", { name: "Searchable CML register & AI reasoning.", exact: true })).toBeVisible();
}
export async function sample(page: Page) {
  await page.goto("/");
  await button(page, "Explore a sample inspection").click();
  await evaluate(page);
}
export async function sign(page: Page) {
  for (const [name, value] of [["Name required", "Synthetic Test Reviewer"], ["Certification required", "TEST ONLY"], ["Date required", "2026-11-23"], ["Signature required", "Synthetic signature"]]) await field(page, name).fill(value);
}
export async function accessibility(page: Page, info: TestInfo, label: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  await info.attach(`${label}-axe`, { body: Buffer.from(JSON.stringify(results, null, 2)), contentType: "application/json" });
  await info.attach(`${label}-screenshot`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  expect(results.violations).toEqual([]);
}
