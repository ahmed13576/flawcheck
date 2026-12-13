import { test, expect, button, field, upload, metadata, evaluate } from "./fixtures";

const model = "synthetic-offline-test-model";
const usage = { promptTokens: 20, completionTokens: 12, latencyMs: 5, model };
const pack = { componentContext: { serviceDescription: "Synthetic fixture only" }, notableFacts: [], ptmtNotesSummary: null, cautions: [] };
const sse = (...frames: unknown[]) => frames.map(frame => `data: ${typeof frame === "string" ? frame : JSON.stringify(frame)}\n\n`).join("");

test("computed counts distinguish readings from points and stay out of extraction", async ({ page }, info) => {
  const extraction = page.waitForRequest(r => r.url().endsWith("/api/reasoning/extract"));
  await page.route("**/api/reasoning/extract", route => route.fulfill({ json: { extraction: pack, usage } }));
  await page.goto("/");
  await upload(page);
  await metadata(page);
  await evaluate(page);
  expect(Object.keys((await extraction).postDataJSON()).sort()).toEqual(["indications", "metadata", "notes"]);
  const summary = page.getByRole("region", { name: "Computed inspection totals" });
  await expect(summary).toContainText("1 component");
  const readings = summary.getByRole("group", { name: "4 readings" });
  const points = summary.getByRole("group", { name: "2 inspection points (CMLs)" });
  await expect(readings).toContainText("3 ACCEPT");
  await expect(readings).toContainText("1 FAIL");
  await expect(points).toContainText("1 ACCEPT");
  await expect(points).toContainText("1 FAIL");
  await field(page, "Search CML or location").fill("B1");
  await expect(page.getByRole("table", { name: /Showing 1–1 of 1/ })).toBeVisible();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(readings).toContainText("3 ACCEPT");
    await expect(points).toContainText("1 FAIL");
    await summary.evaluate(el => el.scrollIntoView({ block: "center" }));
    expect(await summary.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await info.attach(`computed-totals-${width}`, { body: await summary.screenshot(), contentType: "image/png" });
  }
});

test("the full summary stays below both desktop header layouts when the register scrolls", async ({ page }, info) => {
  await page.goto("/");
  await button(page, "Explore a sample inspection").click();
  await evaluate(page);
  const summary = page.getByRole("region", { name: "Computed inspection totals" });
  const register = page.getByRole("table", { name: /Showing 1–50 of 420/ });
  for (const width of [1440, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    await register.evaluate(el => el.scrollIntoView({ block: "start", behavior: "instant" }));
    const headerBottom = await page.locator(".band").evaluate(el => el.getBoundingClientRect().bottom);
    await info.attach(`scrolled-register-${width}`, { body: await page.screenshot(), contentType: "image/png" });
    await expect.poll(() => summary.evaluate(el => el.getBoundingClientRect().top), { timeout: 2500 }).toBeCloseTo(headerBottom, 0);
    expect(await summary.evaluate(el => {
      const { left, top, width, height } = el.getBoundingClientRect();
      return [0.1, 0.5, 0.9].every(y => el.contains(document.elementFromPoint(left + width / 2, top + y * height)));
    })).toBe(true);
  }
});

test("reading IDs without a Tank column are not reported as components", async ({ page }, info) => {
  await page.goto("/");
  await upload(page, "Reading_ID,Measured_Thickness_mm,Measurement_Date\nA1,12,2024-01-01\n__ALL__,1,2024-01-01\n");
  await metadata(page);
  await evaluate(page);
  await expect(page.getByRole("region", { name: "Computed inspection totals" })).toContainText("Component count unavailable");
  await page.locator("#spread-01").getByRole("button", { name: "ID", exact: true }).click({ timeout: 3000 });
  await expect(page.locator("#spread-02")).toContainText("2 ID groups");
  await page.locator("#spread-04").getByRole("button", { name: "A1", exact: true }).click();
  await expect(page.locator("#spread-04")).toContainText("Active scope: A1");
  await page.locator("#spread-04").getByRole("button", { name: "__ALL__", exact: true }).click();
  await expect(page.locator("#spread-04")).toContainText("Active scope: __ALL__");
  await page.locator("#spread-04").getByRole("button", { name: "All", exact: true }).click();
  await expect(page.locator("#spread-04")).toContainText("Active scope: All IDs");
  await expect(page.locator("#spread-04")).not.toContainText(/component scope|all components/i);
  await info.attach("unmapped-groups", { body: await page.locator("#spread-02").screenshot(), contentType: "image/png" });
});

test("disabled generation returns computed fallback without provider credentials", async ({ page }) => {
  await page.goto("/");
  const capabilities = await page.request.get("/api/capabilities");
  expect(await capabilities.json()).toEqual({ llmMode: "fallback", reasoningModel: "Not configured", extractionModel: "Not configured", tavilyEnabled: false });
  await upload(page);
  await metadata(page);
  await evaluate(page);
  await button(page, /^View reasoning/).nth(2).click();
  await expect(page.getByText("Explanation from computed facts.", { exact: true })).toBeVisible();
  await expect(page.getByText("Deterministic fallback", { exact: true }).first()).toBeVisible();
});

test("controlled extraction pack and narration HTTP/stream failure retry recover once and cache across report", async ({ page }) => {
  let extracts = 0;
  let narratives = 0;
  await page.route("**/api/reasoning/extract", route => {
    extracts++;
    return route.fulfill({ json: { extraction: pack, usage } });
  });
  await page.route("**/api/reasoning/narrative", route => {
    narratives++;
    expect(route.request().postDataJSON().extraction).toEqual(pack);
    if (narratives === 1) return route.fulfill({ status: 503, body: "synthetic unavailable" });
    if (narratives === 2) return route.fulfill({ contentType: "text/event-stream", body: sse("{invalid json}") });
    return route.fulfill({ contentType: "text/event-stream", body: sse({ type: "delta", text: "Synthetic recovery draft. The recorded wall exceeds the computed requirement.\nVerdict: ACCEPT." }, { ...usage, type: "usage" }, "[DONE]") });
  });
  await page.goto("/");
  await upload(page);
  await metadata(page);
  await evaluate(page);
  await expect(page.getByText(model, { exact: true }).first()).toBeVisible();
  await button(page, /^View reasoning/).nth(2).click();
  const retry = button(page, "Retry narrative");
  await expect(retry).toBeVisible();
  await expect(page.getByRole("alert").filter({ hasText: "Narrative unavailable" })).toBeVisible();
  await retry.click();
  await expect.poll(() => narratives).toBe(2);
  await expect(retry).toBeEnabled();
  await retry.click();
  await expect(page.getByText(/Synthetic recovery draft/)).toBeVisible();
  expect({ extracts, narratives }).toEqual({ extracts: 1, narratives: 3 });
  await button(page, /^04\s*Report$/).click();
  await button(page, /^03\s*Results$/).click();
  await button(page, /^View reasoning/).nth(2).click();
  await expect(page.getByText(/Synthetic recovery draft/)).toBeVisible();
  expect({ extracts, narratives }).toEqual({ extracts: 1, narratives: 3 });
});

test("failed extraction blocks narrative request and explains retry gate", async ({ page }) => {
  let narratives = 0;
  await page.route("**/api/reasoning/extract", route => route.fulfill({ status: 503, json: { error: "Synthetic extraction outage" } }));
  await page.route("**/api/reasoning/narrative", route => { narratives++; return route.abort(); });
  await page.goto("/");
  await upload(page);
  await metadata(page);
  await evaluate(page);
  await expect(page.getByText("failed", { exact: true }).first()).toBeVisible();
  await button(page, /^View reasoning/).nth(2).click();
  await expect(page.getByText("Retry is unavailable because extraction failed.", { exact: false }).first()).toBeVisible();
  await expect(button(page, "Retry narrative")).toBeDisabled();
  expect(narratives).toBe(0);
});
