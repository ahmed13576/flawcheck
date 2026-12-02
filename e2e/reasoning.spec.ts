import { test, expect, button, upload, metadata, evaluate } from "./fixtures";

const model = "synthetic-offline-test-model";
const usage = { promptTokens: 20, completionTokens: 12, latencyMs: 5, model };
const pack = { componentContext: { serviceDescription: "Synthetic fixture only" }, notableFacts: [], ptmtNotesSummary: null, cautions: [] };
const sse = (...frames: unknown[]) => frames.map(frame => `data: ${typeof frame === "string" ? frame : JSON.stringify(frame)}\n\n`).join("");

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
