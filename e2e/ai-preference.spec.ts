import { test, expect, button, upload, metadata, evaluate, accessibility } from "./fixtures";
import { AI_PREFERENCE_STORAGE_KEY } from "../hooks/use-ai-preference";

const preference = (page: import("@playwright/test").Page) =>
  page.getByRole("checkbox", { name: "Use AI extraction and narration", exact: true });
const usage = { promptTokens: 12, completionTokens: 8, latencyMs: 1, model: "synthetic-preference-model" };
const extraction = { componentContext: { serviceDescription: "Synthetic preference test" }, notableFacts: [], cautions: [], ptmtNotesSummary: null };

async function openResults(page: import("@playwright/test").Page) {
  await upload(page);
  await metadata(page);
  await evaluate(page);
}

test("remembered off blocks generation through hydration, reasoning and reload", async ({ page }, info) => {
  await page.addInitScript(key => localStorage.setItem(key, "off"), AI_PREFERENCE_STORAGE_KEY);
  let generationRequests = 0;
  page.on("request", request => { if (request.url().includes("/api/reasoning/")) generationRequests++; });
  await page.goto("/");
  await expect(preference(page)).not.toBeChecked();
  await openResults(page);
  await button(page, /^View reasoning/).nth(2).click();
  await expect(page.getByText("Computed engineering facts", { exact: true })).toBeVisible();
  await expect(page.getByText(/AI generation is off/).first()).toBeVisible();
  expect(generationRequests).toBe(0);
  await page.reload();
  await expect(preference(page)).not.toBeChecked();
  await expect(page.getByRole("heading", { name: "Searchable CML register & AI reasoning.", exact: true })).toBeVisible();
  expect(generationRequests).toBe(0);
  await page.setViewportSize({ width: 320, height: 844 });
  await accessibility(page, info, "ai-off-results-320");
});

test("fresh automatic setting can be turned off and remembered without blocking evaluation", async ({ page }) => {
  await page.goto("/");
  await expect(preference(page)).toBeChecked();
  await preference(page).uncheck();
  await page.reload();
  await expect(preference(page)).not.toBeChecked();
  await openResults(page);
  await expect(preference(page)).not.toBeChecked();
  await expect(page.locator("#spread-10").getByText("AI is off in this browser. Calculations remain available.", { exact: true })).toBeVisible();
  await button(page, /^04\s*Report$/).click();
  await expect(page.getByRole("heading", { name: "FlawCheck Inspection Report", exact: true })).toBeVisible();
});

test("storage failure retains an explicit off choice for this visit", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get() { throw new DOMException("Synthetic blocked storage", "SecurityError"); } });
  });
  let generationRequests = 0;
  page.on("request", request => { if (request.url().includes("/api/reasoning/")) generationRequests++; });
  await page.goto("/");
  await expect(preference(page)).toBeChecked();
  await preference(page).uncheck();
  await expect(page.getByText(/Browser storage is unavailable/).first()).toBeVisible();
  await openResults(page);
  await expect(preference(page)).not.toBeChecked();
  expect(generationRequests).toBe(0);
});

test("a second tab receives the remembered off choice", async ({ page, context }) => {
  await page.goto("/");
  const other = await context.newPage();
  try {
    await other.goto("/");
    await expect(preference(other)).toBeChecked();
    await preference(page).uncheck();
    await expect(preference(other)).not.toBeChecked();
    await preference(other).check();
    await expect(preference(page)).toBeChecked();
  } finally { await other.close(); }
});

test("returning from an unmounted workspace honors another tab's off choice before evaluation", async ({ page, context }, info) => {
  let generations = 0;
  page.on("request", request => { if (request.url().includes("/api/reasoning/")) generations++; });
  await page.goto("/spike");
  await page.getByRole("link", { name: "Open inspection workspace", exact: true }).click();
  await expect(preference(page)).toBeChecked();
  await page.goBack();
  await expect(page.getByRole("link", { name: "Open inspection workspace", exact: true })).toBeVisible();
  const other = await context.newPage();
  try {
    await other.goto("/");
    await preference(other).uncheck();
    await page.goForward();
    await expect(preference(page)).not.toBeChecked();
    await openResults(page);
    expect(generations).toBe(0);
    await preference(page).scrollIntoViewIfNeeded();
    await info.attach("off-after-return", { body: await page.screenshot(), contentType: "image/png" });
  } finally { await other.close(); }
});

test("re-enable reuses completed extraction and keeps unopened reasoning idle", async ({ page }) => {
  let extracts = 0;
  let narratives = 0;
  await page.route("**/api/reasoning/extract", route => {
    extracts++;
    return route.fulfill({ json: { extraction, usage } });
  });
  await page.route("**/api/reasoning/narrative", route => { narratives++; return route.abort(); });
  await page.goto("/");
  await openResults(page);
  await expect(page.getByText(usage.model, { exact: true }).first()).toBeVisible();
  await preference(page).uncheck();
  await preference(page).check();
  await expect(page.getByText(usage.model, { exact: true }).first()).toBeVisible();
  expect({ extracts, narratives }).toEqual({ extracts: 1, narratives: 0 });
  await button(page, /^04\s*Report$/).click();
  await button(page, /^03\s*Results$/).click();
  expect({ extracts, narratives }).toEqual({ extracts: 1, narratives: 0 });
});

test("off interrupts pending extraction and re-enable starts one replacement", async ({ page }) => {
  let extracts = 0;
  let releaseFirst!: () => void;
  const firstRequest = new Promise<void>(resolve => { releaseFirst = resolve; });
  await page.route("**/api/reasoning/extract", async route => {
    extracts++;
    if (extracts === 1) await firstRequest;
    await route.fulfill({ json: { extraction, usage } }).catch(() => {});
  });
  await page.goto("/");
  await openResults(page);
  await expect.poll(() => extracts).toBe(1);
  await preference(page).uncheck();
  releaseFirst();
  await expect(page.getByText("AI off", { exact: true }).first()).toBeVisible();
  await preference(page).check();
  await expect(page.getByText(usage.model, { exact: true }).first()).toBeVisible();
  expect(extracts).toBe(2);
});

test("off cancels requested narration and re-enable recovers only that pane", async ({ page }, info) => {
  let narratives = 0;
  let releaseFirst!: () => void;
  const firstRequest = new Promise<void>(resolve => { releaseFirst = resolve; });
  await page.route("**/api/reasoning/extract", route => route.fulfill({ json: { extraction, usage } }));
  await page.route("**/api/reasoning/narrative", async route => {
    const requestNumber = ++narratives;
    if (requestNumber === 1) await firstRequest;
    const text = requestNumber === 1 ? "Obsolete synthetic draft." : "Current synthetic replacement draft.";
    const body = [{ type: "delta", text }, { ...usage, type: "usage" }, "[DONE]"]
      .map(frame => `data: ${typeof frame === "string" ? frame : JSON.stringify(frame)}\n\n`).join("");
    await route.fulfill({ contentType: "text/event-stream", body }).catch(() => {});
  });
  await page.goto("/");
  await openResults(page);
  await expect(page.getByText(usage.model, { exact: true }).first()).toBeVisible();
  await button(page, /^View reasoning/).nth(2).click();
  await expect.poll(() => narratives).toBe(1);
  await preference(page).uncheck();
  releaseFirst();
  await expect(page.getByText(/AI generation is off/).first()).toBeVisible();
  await expect(page.getByText("Obsolete synthetic draft.", { exact: true })).toHaveCount(0);
  await expect(button(page, "Retry narrative")).toBeDisabled();
  await preference(page).check();
  await expect(page.getByText("Current synthetic replacement draft.", { exact: true })).toBeVisible();
  expect(narratives).toBe(2);
  await expect(page.getByText("Obsolete synthetic draft.", { exact: true })).toHaveCount(0);
  await info.attach("ai-on-recovered-pane", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});
